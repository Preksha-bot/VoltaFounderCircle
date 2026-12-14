/**
 * Every read of Founder OS data, in one file (connections C1, C2, C7 and C11; spec 08 V9).
 *
 * This is the ONLY file in the app that names the connection views of
 * `supabase/migrations/0002_os_connections.sql`: `network.current_person`,
 * `network.company_profiles`, `network.company_people`, `network.staff_people` and
 * `network.directory_consents`. Features call
 * the functions below and get small typed objects back. At hand-over the OS's maintainer
 * redefines the views over the real tables (spec 08 V11); this file does not change.
 *
 * Each function takes the open transaction (`sql`), so what it can see is decided by who that
 * transaction runs as: `asPerson` applies the OS's own row rules, `asService` is for the jobs.
 * No function here returns another person's email address: no connection view carries one.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import type { PersonRole } from '../types';

/** The signed-in person, as the OS and our access check describe them. */
export interface OsCurrentPerson {
  /** The sign-in id: what `auth.uid()` returns for them. */
  readonly personId: string;
  readonly fullName: string;
  /** Their own address. The only email address this file ever returns. */
  readonly email: string;
  /** Their company. Null for Volta staff and coaches. */
  readonly companyId: string | null;
  /** Their company's name. Null exactly when `companyId` is. */
  readonly companyName: string | null;
  readonly role: PersonRole;
  /**
   * I3: may they use the Founders Circle. True for staff and coaches, and for a founder on the
   * pilot list. From `network.has_network_access()`, the same check every row rule makes.
   */
  readonly hasNetworkAccess: boolean;
}

/** A company's name and what it does (C2). */
export interface CompanyProfile {
  readonly companyId: string;
  readonly name: string;
  /**
   * What the company does, in one line. Empty when the OS holds none, as for a launch company
   * known by name only.
   */
  readonly description: string;
}

/** One person of a company, by name (C2). */
export interface CompanyPerson {
  /** Their sign-in id. Null for a team member who has no login. */
  readonly personId: string | null;
  readonly companyId: string;
  readonly fullName: string;
}

/** A founder who can sign in, by name (C2). */
export interface FounderName {
  readonly personId: string;
  readonly companyId: string;
  readonly fullName: string;
}

/** A member of Volta staff, by name (C7). */
export interface StaffPerson {
  readonly personId: string;
  readonly fullName: string;
}

/** STAND-IN ONLY. One made-up person on the prototype's sign-in page. */
export interface SignInChoice {
  readonly personId: string;
  readonly fullName: string;
  readonly role: PersonRole;
  /** Null for staff and coaches. */
  readonly companyName: string | null;
  /** I3: true for staff and coaches, and for a founder on the pilot list. */
  readonly hasNetwork: boolean;
}

interface CurrentPersonRow {
  person_id: string;
  full_name: string;
  email: string;
  company_id: string | null;
  company_name: string | null;
  role: string;
  has_network_access: boolean;
}

function toPersonRole(role: string): PersonRole {
  if (role === 'founder' || role === 'coach' || role === 'staff') return role;
  // The view promises one of three words. Anything else is a broken connection, not a person.
  throw new Error('network.current_person returned a role that is not founder, coach or staff.');
}

/**
 * C1. Reads who the transaction runs as, with their company's name and whether they have the
 * network.
 *
 * @param sql a transaction opened as the person (`runAs` with their id).
 * @returns null when the OS knows no such person, or when `sql` runs as nobody.
 */
export async function readCurrentPerson(sql: SqlExecutor): Promise<OsCurrentPerson | null> {
  const rows = await sql.query<CurrentPersonRow>(
    `select p.person_id, p.full_name, p.email, p.company_id, p.role,
            c.name as company_name,
            (select network.has_network_access()) as has_network_access
     from network.current_person p
     left join network.company_profiles c on c.company_id = p.company_id`,
  );
  const [row] = rows;
  if (row === undefined) return null;
  return {
    personId: row.person_id,
    fullName: row.full_name,
    email: row.email,
    companyId: row.company_id,
    companyName: row.company_name,
    role: toPersonRole(row.role),
    hasNetworkAccess: row.has_network_access,
  };
}

interface CompanyProfileRow {
  company_id: string;
  name: string;
  /** The stand-in OS always has one; a real company record may not. */
  description: string | null;
}

function toCompanyProfile(row: CompanyProfileRow): CompanyProfile {
  return { companyId: row.company_id, name: row.name, description: row.description ?? '' };
}

/** C2. Reads one company's name and what it does, or null when the caller cannot see it. */
export async function readCompanyProfile(
  sql: SqlExecutor,
  companyId: string,
): Promise<CompanyProfile | null> {
  const [profile] = await readCompanyProfiles(sql, [companyId]);
  return profile ?? null;
}

/** C2. Reads several companies' names in one statement, ordered by name. Unknown ids are left out. */
export async function readCompanyProfiles(
  sql: SqlExecutor,
  companyIds: readonly string[],
): Promise<CompanyProfile[]> {
  if (companyIds.length === 0) return [];
  const rows = await sql.query<CompanyProfileRow>(
    `select c.company_id, c.name, c.description
     from network.company_profiles c
     where c.company_id = any($1::uuid[])
     order by c.name, c.company_id`,
    [companyIds],
  );
  return rows.map(toCompanyProfile);
}

/**
 * C2. Reads the companies stored under one of several names, compared without regard to case
 * or to extra spaces. For the launch list, which knows its companies by name only.
 *
 * The key of a stored name is built here in three steps, in this order: every run of whitespace
 * made one space (`regexp_replace` with `\s+`), then the outer spaces dropped (`btrim`, which
 * removes spaces only, so it must come AFTER the runs are collapsed: a name stored with a tab in
 * front would otherwise keep a leading space), then lower case.
 *
 * THIS MIRRORS TYPESCRIPT, AND THE TWO MUST CHANGE TOGETHER: `companyNameKey` in
 * `src/features/staff/launch-companies.ts` builds the same key from a launch name, and from each
 * company this function returns, to file it under its launch name.
 *
 * @param nameKeys names in their compared form, as `companyNameKey` gives them.
 * @returns the matching companies, ordered by name. Two companies may share a name.
 */
export async function readCompaniesNamed(
  sql: SqlExecutor,
  nameKeys: readonly string[],
): Promise<CompanyProfile[]> {
  if (nameKeys.length === 0) return [];
  const rows = await sql.query<CompanyProfileRow>(
    `select c.company_id, c.name, c.description
     from network.company_profiles c
     where lower(btrim(regexp_replace(c.name, '\\s+', ' ', 'g'))) = any($1::text[])
     order by c.name, c.company_id`,
    [nameKeys],
  );
  return rows.map(toCompanyProfile);
}

interface CompanyPersonRow {
  person_id: string | null;
  company_id: string;
  full_name: string;
}

/**
 * C2. Reads the people of one company by name: its founders, and its team members who have no
 * login. These are the names the tidy step replaces before anything is sent to the AI seam
 * (privacy rule 7).
 */
export async function readCompanyPeople(
  sql: SqlExecutor,
  companyId: string,
): Promise<CompanyPerson[]> {
  const rows = await sql.query<CompanyPersonRow>(
    `select p.person_id, p.company_id, p.full_name
     from network.company_people p
     where p.company_id = $1
     order by p.full_name, p.person_id`,
    [companyId],
  );
  return rows.map((row) => ({
    personId: row.person_id,
    companyId: row.company_id,
    fullName: row.full_name,
  }));
}

interface FounderNameRow {
  person_id: string;
  company_id: string;
  full_name: string;
}

function toFounderName(row: FounderNameRow): FounderName {
  return { personId: row.person_id, companyId: row.company_id, fullName: row.full_name };
}

/**
 * C2. Reads the names and companies of several founders in one statement (who replied, who is
 * asked, who a digest is for). Ids the OS does not know as a founder are left out.
 */
export async function readFounderNames(
  sql: SqlExecutor,
  personIds: readonly string[],
): Promise<FounderName[]> {
  if (personIds.length === 0) return [];
  const rows = await sql.query<FounderNameRow>(
    `select p.person_id, p.company_id, p.full_name
     from network.company_people p
     where p.person_id = any($1::uuid[])
     order by p.full_name, p.person_id`,
    [personIds],
  );
  return rows.map(toFounderName);
}

/**
 * C2. Reads every founder of several companies in one statement: the people of each company who
 * can sign in. Team members without a login are left out.
 */
export async function readFoundersOfCompanies(
  sql: SqlExecutor,
  companyIds: readonly string[],
): Promise<FounderName[]> {
  if (companyIds.length === 0) return [];
  const rows = await sql.query<FounderNameRow>(
    `select p.person_id, p.company_id, p.full_name
     from network.company_people p
     where p.company_id = any($1::uuid[])
       and p.person_id is not null
     order by p.full_name, p.person_id`,
    [companyIds],
  );
  return rows.map(toFounderName);
}

interface StaffPersonRow {
  person_id: string;
  full_name: string;
}

/** C7. Reads who has the staff role: the people a flag email goes to (I2). */
export async function readStaffPeople(sql: SqlExecutor): Promise<StaffPerson[]> {
  const rows = await sql.query<StaffPersonRow>(
    `select s.person_id, s.full_name
     from network.staff_people s
     order by s.full_name, s.person_id`,
  );
  return rows.map((row) => ({ personId: row.person_id, fullName: row.full_name }));
}

/**
 * C11 (Laura 20 Nov, L4). Reads whether the person the transaction runs as said yes on Volta's
 * consent form about sharing their details: the list the Founder directory starts from (F6).
 *
 * A person can read only their own answer, so this is for Settings ("am I shown unless I say
 * otherwise?"). Who is listed, for everyone else, is `network.directory_entries`.
 *
 * @param sql a transaction opened as the person.
 * @returns true when they are on the consent list; false when they said no, never answered,
 *   or `sql` runs as nobody.
 */
export async function readOwnDirectoryConsent(sql: SqlExecutor): Promise<boolean> {
  const rows = await sql.query<{ person_id: string }>(
    `select c.person_id
     from network.directory_consents c
     where c.person_id = (select auth.uid())`,
  );
  return rows.length > 0;
}

interface SignInChoiceRow {
  person_id: string;
  full_name: string;
  role: string;
  company_name: string | null;
  has_network: boolean;
}

/**
 * STAND-IN ONLY (J1). Lists every made-up person, for the prototype's "pick a person" sign-in
 * page. Delete it with that page.
 *
 * It is the one function here that reads the stand-in OS's own tables (`os.people`,
 * `os.companies`) instead of a connection view: no view lists coaches, and a real OS has its own
 * sign-in and never needs this. Nobody is signed in when it runs, so call it inside `asService`.
 */
export async function listPeopleForSignIn(sql: SqlExecutor): Promise<SignInChoice[]> {
  const rows = await sql.query<SignInChoiceRow>(
    `select p.id as person_id, p.full_name, p.role, c.name as company_name,
            (p.role in ('staff', 'coach') or network.person_has_network(p.id)) as has_network
     from os.people p
     left join os.companies c on c.id = p.company_id
     order by case p.role when 'founder' then 0 when 'coach' then 1 else 2 end,
              c.name, p.full_name, p.id`,
  );
  return rows.map((row) => ({
    personId: row.person_id,
    fullName: row.full_name,
    role: toPersonRole(row.role),
    companyName: row.company_name,
    hasNetwork: row.has_network,
  }));
}
