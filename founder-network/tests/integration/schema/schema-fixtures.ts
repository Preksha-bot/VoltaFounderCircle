/**
 * Helpers for the schema tests: made-up companies, people and topics, the payloads the save
 * functions take, and a way to read the reason a database rule gave for refusing a write.
 *
 * Set-up rows are inserted with the database's own superuser connection (no role is set), so a
 * test's arrangement never depends on the row rules it is about to check. Everything a test
 * asserts on is then done through `asPersonInTest` or `asServiceInTest`.
 *
 * Every helper makes fresh ids and names, so tests in one file can share a database without
 * sharing state.
 */

import { randomUUID } from 'node:crypto';

import type { Database, SqlExecutor } from '@/db/types';
import { databaseRuleBroken } from '@/lib/errors';

import { asPersonInTest } from '../../support/database';

/** The fixed "now" the tests pass to the save functions. A Friday in ISO week 2026-W47. */
export const NOW = '2026-11-20T15:00:00.000Z';

/**
 * The day `NOW` falls on in Atlantic time (11 am in Halifax): what the shared tables keep
 * instead of the instant (`network.atlantic_day`).
 */
export const TODAY = '2026-11-20';

/** The monthly update the tests submit. */
export const UPDATE_MONTH = '2026-11';

/** The words of every test reply, stored as plain text (Laura 20 Nov, L2). */
export const REPLY_TEXT = 'We sent procurement a one-page summary. It moved in a week.';

/** The optional line of every test call offer, stored as plain text (L2). */
export const CALL_OFFER_NOTE = 'Happy to walk through how we did it.';

let uniqueCounter = 0;

/** A short suffix that differs on every call, for names that must be unique. */
function nextSuffix(): string {
  uniqueCounter += 1;
  return `${uniqueCounter}-${randomUUID().slice(0, 8)}`;
}

export type Role = 'founder' | 'coach' | 'staff';

export type SharingChoice = 'with_name' | 'without_name' | 'volta_only';

export type BlockerStatus = 'still_stuck' | 'solved' | 'solved_with_help' | 'no_longer_priority';

/** A made-up company with its founders. */
export interface TestCompany {
  readonly id: string;
  readonly name: string;
}

/** A made-up person who can sign in. */
export interface TestPerson {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly companyId: string | null;
}

/** Inserts a made-up company into the stand-in OS. */
export async function insertCompany(db: Database): Promise<TestCompany> {
  const company = { id: randomUUID(), name: `Company ${nextSuffix()}` };
  await db.query(
    `insert into os.companies (id, name, description, stage, team_size, location)
     values ($1, $2, 'Makes a made-up product', 'Pre-revenue', 3, 'Halifax')`,
    [company.id, company.name],
  );
  return company;
}

/**
 * Inserts a made-up person into the stand-in OS.
 *
 * @param options.onPilotList whether a founder is switched on for the network (default: yes).
 */
export async function insertPerson(
  db: Database,
  role: Role,
  company: TestCompany | null = null,
  options: { readonly onPilotList?: boolean } = {},
): Promise<TestPerson> {
  const suffix = nextSuffix();
  const person: TestPerson = {
    id: randomUUID(),
    fullName: `Person ${suffix}`,
    email: `person.${suffix}@founders.example`,
    companyId: company?.id ?? null,
  };
  await db.query(
    `insert into os.people (id, full_name, email, company_id, role) values ($1, $2, $3, $4, $5)`,
    [person.id, person.fullName, person.email, person.companyId, role],
  );
  if (role === 'founder' && options.onPilotList !== false) {
    await db.query(`insert into network.pilot_list (person_id, added_at) values ($1, $2)`, [
      person.id,
      NOW,
    ]);
  }
  return person;
}

/** A company with one founder who has the network. The usual starting point of a test. */
export async function insertCompanyWithFounder(
  db: Database,
): Promise<{ readonly company: TestCompany; readonly founder: TestPerson }> {
  const company = await insertCompany(db);
  const founder = await insertPerson(db, 'founder', company);
  return { company, founder };
}

/**
 * Inserts a topic and returns its id.
 *
 * @param options.origin `starting_list` (the default) or `added`, as if a founder's blocker had
 *   added it earlier.
 */
export async function insertTopic(
  db: Database,
  options: {
    readonly broadName?: string;
    readonly specificName?: string;
    readonly origin?: 'starting_list' | 'added';
  } = {},
): Promise<string> {
  const suffix = nextSuffix();
  const id = `topic-${suffix}`;
  await db.query(
    `insert into network.topics (id, broad_name, specific_name, example, origin, sort_order, added_on)
     values ($1, $2, $3, 'A plain example', $4,
             (select coalesce(max(sort_order), 0) + 1 from network.topics), $5)`,
    [
      id,
      options.broadName ?? 'Sales',
      options.specificName ?? `Specific topic ${suffix}`,
      options.origin ?? 'starting_list',
      TODAY,
    ],
  );
  return id;
}

/**
 * Records a founder's answer on Volta's consent form in the stand-in OS (connection C11): yes
 * puts them on the consent list the directory starts from.
 */
export async function insertDirectoryConsent(
  db: Database,
  person: TestPerson,
  saidYes: boolean,
): Promise<void> {
  await db.query(`insert into os.directory_consents (person_id, said_yes) values ($1, $2)`, [
    person.id,
    saidYes,
  ]);
}

/** Creates the person's settings row the way the app does before they help someone. */
export async function ensureSettings(db: Database, person: TestPerson): Promise<void> {
  await asPersonInTest(db, person.id, (sql) =>
    sql.query(`select person_id from network.ensure_my_settings()`),
  );
}

/** The fields of a new blocker's payload a test may want to set. */
export interface NewBlockerOverrides {
  readonly id?: string;
  readonly original_text?: string;
  readonly headline?: string;
  readonly wording?: string;
  readonly removed_items?: readonly string[];
  readonly would_help?: string | null;
  readonly topic_id?: string;
  readonly new_topic?: {
    readonly broad_name: string;
    readonly specific_name: string;
    readonly example?: string | null;
  };
  readonly topic_set_by?: string;
  readonly topic_certainty?: string;
  readonly anonymity?: string;
  readonly is_personal?: boolean;
  readonly sharing_choice?: string;
}

/** The payload of one new blocker, as the save functions take it. */
export type NewBlockerPayload = NewBlockerOverrides & { readonly id: string };

/** The original text every test blocker is typed with, unless a test sets its own. */
export const ORIGINAL_TEXT = 'Acme Robotics has had our bid for five months. How do we close it?';

/**
 * Builds a new blocker's payload. `topic` is either a listed topic's id or a new topic to add.
 */
export function newBlockerPayload(
  topic: string | NonNullable<NewBlockerOverrides['new_topic']>,
  sharingChoice: SharingChoice,
  overrides: NewBlockerOverrides = {},
): NewBlockerPayload {
  return {
    id: randomUUID(),
    original_text: ORIGINAL_TEXT,
    headline: 'Enterprise buyer has gone quiet',
    wording: 'A large customer has had our bid for five months. How do we close it?',
    removed_items: ["a customer's name"],
    would_help: 'how others got procurement moving again',
    ...(typeof topic === 'string' ? { topic_id: topic } : { new_topic: topic }),
    topic_set_by: 'ai',
    topic_certainty: 'placed',
    anonymity: 'yes',
    is_personal: false,
    sharing_choice: sharingChoice,
    ...overrides,
  };
}

/** The payload of one status tap, as the save functions take it. */
export interface StatusTapPayload {
  readonly blocker_id: string;
  readonly status: BlockerStatus;
  readonly tap_id?: string;
  readonly outcome?: {
    readonly helped_by_person_id?: string | null;
    readonly what_helped?: string | null;
    readonly share_what_helped?: boolean;
  };
}

/** What `network.save_new_blocker` reports for one blocker. */
export interface SavedBlocker {
  readonly blocker_id: string;
  readonly was_inserted: boolean;
  readonly topic_id: string;
  readonly topic_was_added: boolean;
}

/** Calls `network.post_blocker` as `founder`. */
export async function postBlocker(
  db: Database,
  founder: TestPerson,
  payload: NewBlockerPayload,
  now: string = NOW,
): Promise<SavedBlocker> {
  const rows = await asPersonInTest(db, founder.id, (sql) =>
    sql.query<{ saved: SavedBlocker }>(
      `select network.post_blocker($1::jsonb, $2::timestamptz) as saved`,
      [JSON.stringify(payload), now],
    ),
  );
  return firstRow(rows).saved;
}

/** Calls `network.set_blocker_status` as `founder`. Returns whether it changed anything. */
export async function setBlockerStatus(
  db: Database,
  founder: TestPerson,
  tap: StatusTapPayload,
  now: string = NOW,
): Promise<boolean> {
  const rows = await asPersonInTest(db, founder.id, (sql) =>
    sql.query<{ changed: boolean }>(
      `select network.set_blocker_status($1::jsonb, $2::timestamptz) as changed`,
      [JSON.stringify(tap), now],
    ),
  );
  return firstRow(rows).changed;
}

/** What `network.submit_update_with_blockers` reports. */
export interface SubmitResult {
  readonly new_blockers: readonly SavedBlocker[];
  readonly status_taps_applied: number;
  readonly update_was_recorded: boolean;
}

/** Calls `network.submit_update_with_blockers` as `founder`. */
export async function submitUpdate(
  db: Database,
  founder: TestPerson,
  input: {
    readonly statusTaps?: readonly StatusTapPayload[];
    readonly newBlockers?: readonly NewBlockerPayload[];
    readonly month?: string;
  },
  now: string = NOW,
): Promise<SubmitResult> {
  const rows = await asPersonInTest(db, founder.id, (sql) =>
    sql.query<{ result: SubmitResult }>(
      `select network.submit_update_with_blockers(
         $1, $2::jsonb, $3::jsonb, $4::jsonb, $5::timestamptz
       ) as result`,
      [
        input.month ?? UPDATE_MONTH,
        JSON.stringify({ wins: 'A made-up win', numbers: 'Made-up numbers' }),
        JSON.stringify(input.statusTaps ?? []),
        JSON.stringify(input.newBlockers ?? []),
        now,
      ],
    ),
  );
  return firstRow(rows).result;
}

/** What a reply or a call offer shares of its helper's contact details (migration 0019). */
export interface TestShares {
  readonly email: boolean;
  readonly slack: boolean;
}

/**
 * The statement that inserts the fact of a reply or a call offer. Without `shares` it names the
 * four columns of migration 0008 only, as every row sent before migration 0019 was written; the
 * two new columns then take their default.
 */
function helpFactInsert(
  table: 'network.replies' | 'network.call_offers',
  shares: TestShares | undefined,
): string {
  // `table` is one of two literals written above, never input.
  return shares === undefined
    ? `insert into ${table} (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`
    : `insert into ${table} (id, blocker_id, helper_id, sent_at, shares_email, shares_slack)
       values ($1, $2, $3, $4, $5, $6)`;
}

/** The two extra parameters of `helpFactInsert` when `shares` is given. */
function sharesParams(shares: TestShares | undefined): readonly boolean[] {
  return shares === undefined ? [] : [shares.email, shares.slack];
}

/**
 * Sends a reply from `helper` on `blockerId`, with its text, and returns its id. With `shares`
 * it says what the reply shares (migration 0019); without, it is sent as before that migration.
 */
export async function sendReply(
  db: Database,
  helper: TestPerson,
  blockerId: string,
  now: string = NOW,
  shares?: TestShares,
): Promise<string> {
  const replyId = randomUUID();
  await asPersonInTest(db, helper.id, async (sql) => {
    await sql.query(helpFactInsert('network.replies', shares), [
      replyId,
      blockerId,
      helper.id,
      now,
      ...sharesParams(shares),
    ]);
    await sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
      replyId,
      REPLY_TEXT,
    ]);
  });
  return replyId;
}

/**
 * Sends a call offer from `helper` on `blockerId`, with its details, and returns its id. `shares`
 * as in `sendReply`.
 */
export async function sendCallOffer(
  db: Database,
  helper: TestPerson,
  blockerId: string,
  now: string = NOW,
  shares?: TestShares,
): Promise<string> {
  const callOfferId = randomUUID();
  await asPersonInTest(db, helper.id, async (sql) => {
    await sql.query(helpFactInsert('network.call_offers', shares), [
      callOfferId,
      blockerId,
      helper.id,
      now,
      ...sharesParams(shares),
    ]);
    await sql.query(
      `insert into network.call_offer_details (call_offer_id, typed_times, video_url, note)
       values ($1, $2, 'https://video.example/room', $3)`,
      [callOfferId, ['Tue 2 pm', 'Wed 10 am'], CALL_OFFER_NOTE],
    );
  });
  return callOfferId;
}

/** Counts the rows of `table` that `where` matches, seen by the given executor. */
export async function countRows(
  sql: SqlExecutor,
  table: string,
  where = 'true',
  params: readonly unknown[] = [],
): Promise<number> {
  // `table` and `where` are literals written in the tests, never input.
  const rows = await sql.query<{ total: number }>(
    `select count(*)::int as total from ${table} where ${where}`,
    params,
  );
  return firstRow(rows).total;
}

/** Counts rows as the signed-in person `person`, with row rules applied. */
export function countRowsAs(
  db: Database,
  person: TestPerson,
  table: string,
  where = 'true',
  params: readonly unknown[] = [],
): Promise<number> {
  return asPersonInTest(db, person.id, (sql) => countRows(sql, table, where, params));
}

/** Returns the first row, or fails the test when there is none. */
export function firstRow<Row>(rows: readonly Row[]): Row {
  const [row] = rows;
  if (row === undefined) throw new Error('Expected at least one row, got none.');
  return row;
}

/** Postgres's own error code for "permission denied" and for a row rule refusing a new row. */
export const NOT_PERMITTED = '42501';

/**
 * Awaits work that is expected to be refused by the database and returns why: the reason token
 * of one of our rules (or the broken constraint's name), else Postgres's error code.
 *
 * Fails the test when the work is not refused at all.
 */
export async function refusalOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    const reason = databaseRuleBroken(error);
    if (reason !== undefined) return reason;
    if (typeof error === 'object' && error !== null && 'code' in error) return String(error.code);
    throw error;
  }
  throw new Error('Expected the database to refuse this, but it was accepted.');
}
