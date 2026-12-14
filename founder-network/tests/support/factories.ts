/**
 * Made-up companies, people, topics and blockers for tests, each in one line.
 *
 * Two kinds of helper, kept apart on purpose:
 * - What the Founder OS and a seed script own (companies, people, the pilot list, Volta's consent
 *   list, the starting topics, been-there history, asks) is inserted directly, as the service.
 * - What a founder does (post a blocker, close it, tap "I've been through this", reply, offer a
 *   call), and what Volta staff do to a topic (rename it, merge it), goes THROUGH THE DATABASE'S
 *   OWN FUNCTIONS, as that person, with the row rules and triggers applied (`docs/database.md`,
 *   section 12). So a test starts from the state the app itself would have produced, shared rows
 *   and log rows included.
 *
 * Every business date comes from `ctx.clock.now()` unless a helper is given `at`. Everything is
 * made up: names from a short fixed list, email addresses on `.example` (privacy rule 8).
 */

import { randomUUID } from 'node:crypto';

import type { AppContext } from '@/app-context/types';
import type { PersonRole } from '@/connections/types';
import { runAs } from '@/db/actor';
import type { SqlExecutor } from '@/db/types';

// ---------------------------------------------------------------------------------------------
// Made-up names
// ---------------------------------------------------------------------------------------------

const PERSON_NAMES = [
  'Mei Tanaka',
  'Sam Oduya',
  'Priya Raman',
  'Lucas Brandt',
  'Noor Haddad',
  'Elena Petrova',
  'Jonah Whitfield',
  'Aiko Mori',
  'Tomas Ruiz',
  'Farah Qureshi',
  'Callum Reid',
  'Ingrid Solberg',
] as const;

const COMPANY_NAMES = [
  'Brightwater AI',
  'Tidewrack Labs',
  'Kelpline Systems',
  'Fogbank Analytics',
  'Gannet Freight Tools',
  'Lichen Ledger',
] as const;

let peopleMade = 0;
let companiesMade = 0;

/** The next name of a fixed list; a number is added once the list has been used up. */
function nextName(names: readonly string[], alreadyMade: number): string {
  const name = names[alreadyMade % names.length] ?? 'Made-up Name';
  const round = Math.floor(alreadyMade / names.length);
  return round === 0 ? name : `${name} ${round + 1}`;
}

function emailFor(fullName: string, serial: number): string {
  const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.');
  return `${slug}.${serial}@founders.example`;
}

function asThePerson<T>(
  ctx: AppContext,
  personId: string,
  work: (sql: SqlExecutor) => Promise<T>,
): Promise<T> {
  return runAs(ctx.db, { kind: 'person', personId }, work);
}

function asTheService<T>(ctx: AppContext, work: (sql: SqlExecutor) => Promise<T>): Promise<T> {
  return runAs(ctx.db, { kind: 'service' }, work);
}

function firstRow<Row>(rows: readonly Row[]): Row {
  const [row] = rows;
  if (row === undefined) throw new Error('Expected the statement to return a row.');
  return row;
}

// ---------------------------------------------------------------------------------------------
// Companies and people (the made-up Founder OS)
// ---------------------------------------------------------------------------------------------

/** A made-up company in the stand-in OS. */
export interface TestCompany {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

/** A made-up person who can sign in. */
export interface TestPerson {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: PersonRole;
  /** Null for staff and coaches. */
  readonly companyId: string | null;
}

/** Inserts a made-up company. */
export async function insertCompany(
  ctx: AppContext,
  overrides: { readonly name?: string; readonly description?: string } = {},
): Promise<TestCompany> {
  const company: TestCompany = {
    id: randomUUID(),
    name: overrides.name ?? nextName(COMPANY_NAMES, companiesMade),
    description: overrides.description ?? 'Makes a made-up product for made-up customers',
  };
  companiesMade += 1;
  await asTheService(ctx, (sql) =>
    sql.query(
      `insert into os.companies (id, name, description, stage, team_size, location)
       values ($1, $2, $3, 'Early revenue', 3, 'Halifax')`,
      [company.id, company.name, company.description],
    ),
  );
  return company;
}

async function insertPerson(
  ctx: AppContext,
  role: PersonRole,
  company: TestCompany | null,
  fullName: string | undefined,
): Promise<TestPerson> {
  const name = fullName ?? nextName(PERSON_NAMES, peopleMade);
  peopleMade += 1;
  const person: TestPerson = {
    id: randomUUID(),
    fullName: name,
    email: emailFor(name, peopleMade),
    role,
    companyId: company?.id ?? null,
  };
  await asTheService(ctx, (sql) =>
    sql.query(
      `insert into os.people (id, full_name, email, company_id, role) values ($1, $2, $3, $4, $5)`,
      [person.id, person.fullName, person.email, person.companyId, person.role],
    ),
  );
  return person;
}

/** What a test may choose about a founder it inserts. */
export interface InsertFounderOptions {
  /**
   * I3: whether the Founders Circle is switched on for them. Default true. Pass false for a
   * founder who must be refused everywhere.
   */
  readonly onPilotList?: boolean;
  /**
   * C11, F6 (Laura 20 Nov, L4): their answer on Volta's consent form. True puts them on the
   * consent list, so the directory shows them until they switch themselves off; false records
   * a "no". Default: no answer at all, which also means "not on the list", so a founder is
   * hidden from the directory unless the test says otherwise.
   */
  readonly saidYesToDirectory?: boolean;
  readonly fullName?: string;
}

/** Inserts a founder of `company`. */
export async function insertFounder(
  ctx: AppContext,
  company: TestCompany,
  options: InsertFounderOptions = {},
): Promise<TestPerson> {
  const founder = await insertPerson(ctx, 'founder', company, options.fullName);
  if (options.onPilotList !== false) {
    await asTheService(ctx, (sql) =>
      sql.query(`insert into network.pilot_list (person_id, added_at) values ($1, $2)`, [
        founder.id,
        ctx.clock.now().toISOString(),
      ]),
    );
  }
  if (options.saidYesToDirectory !== undefined) {
    await setDirectoryConsent(ctx, founder, options.saidYesToDirectory);
  }
  return founder;
}

/**
 * Records (or changes) a founder's answer on Volta's consent form in the made-up OS: the list
 * the Founder directory starts from (connection C11).
 */
export async function setDirectoryConsent(
  ctx: AppContext,
  founder: TestPerson,
  saidYes: boolean,
): Promise<void> {
  await asTheService(ctx, (sql) =>
    sql.query(
      `insert into os.directory_consents (person_id, said_yes) values ($1, $2)
       on conflict (person_id) do update set said_yes = excluded.said_yes`,
      [founder.id, saidYes],
    ),
  );
}

/** Inserts a company and one founder who has the network: the usual start of a test. */
export async function insertCompanyWithFounder(
  ctx: AppContext,
  options: Omit<InsertFounderOptions, 'fullName'> = {},
): Promise<{ readonly company: TestCompany; readonly founder: TestPerson }> {
  const company = await insertCompany(ctx);
  const founder = await insertFounder(ctx, company, options);
  return { company, founder };
}

/** Inserts a coach. Coaches have no company and always have the network. */
export function insertCoach(ctx: AppContext, fullName?: string): Promise<TestPerson> {
  return insertPerson(ctx, 'coach', null, fullName);
}

/** Inserts a member of Volta staff. Staff have no company and always have the network. */
export function insertStaff(ctx: AppContext, fullName?: string): Promise<TestPerson> {
  return insertPerson(ctx, 'staff', null, fullName);
}

/** Inserts a team member of `company` who has no login: a name the tidy step must replace. */
export async function insertTeamMember(
  ctx: AppContext,
  company: TestCompany,
  fullName?: string,
): Promise<string> {
  const name = fullName ?? nextName(PERSON_NAMES, peopleMade);
  peopleMade += 1;
  await asTheService(ctx, (sql) =>
    sql.query(`insert into os.team_members (company_id, full_name) values ($1, $2)`, [
      company.id,
      name,
    ]),
  );
  return name;
}

// ---------------------------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------------------------

/** One topic of the small fixed list the tests start from. */
export interface TestTopic {
  readonly id: string;
  readonly broadName: string;
  readonly specificName: string;
  readonly example: string;
  readonly isCatchAll: boolean;
}

/**
 * A small fixed topic list: five starting topics under three of Laura's broad topics, and
 * "Something else" (D1, D7). Ids and names are the dataset's own (`Phase2/test-topics.csv`).
 */
export const TEST_TOPICS = {
  firstCustomer: {
    id: 'first-customer',
    broadName: 'Sales',
    specificName: 'First paying customer',
    example: 'Getting someone to pay you for the first time',
    isCatchAll: false,
  },
  b2bEnterprise: {
    id: 'b2b-enterprise',
    broadName: 'Sales',
    specificName: 'B2B and enterprise sales',
    example: 'Procurement, security reviews and long sales cycles',
    isCatchAll: false,
  },
  hiring: {
    id: 'hiring',
    broadName: 'Talent and team',
    specificName: 'Hiring',
    example: 'Your first hires, and how to pay them',
    isCatchAll: false,
  },
  grants: {
    id: 'grants',
    broadName: 'Funding and fundraising',
    specificName: 'Grants and non-dilutive funding',
    example: 'Finding, writing and waiting on grants',
    isCatchAll: false,
  },
  cashflow: {
    id: 'cashflow',
    broadName: 'Funding and fundraising',
    specificName: 'Cash flow and runway',
    example: 'Months of runway, late payments, making payroll',
    isCatchAll: false,
  },
  somethingElse: {
    id: 'other',
    broadName: 'Something else',
    specificName: 'Something else',
    example: 'Fits none of the topics above',
    isCatchAll: true,
  },
} as const satisfies Readonly<Record<string, TestTopic>>;

/** The day the starting topics joined the list, well before any test's "now". */
const STARTING_TOPICS_ADDED_ON = '2026-09-01';

/**
 * Inserts the small fixed topic list, in the order of `TEST_TOPICS`, as a seed script would.
 * Call it once per database.
 */
export async function insertStartingTopics(ctx: AppContext): Promise<typeof TEST_TOPICS> {
  const topics: readonly TestTopic[] = Object.values(TEST_TOPICS);
  await asTheService(ctx, (sql) =>
    sql.query(
      `insert into network.topics
         (id, broad_name, specific_name, example, is_catch_all, origin, sort_order, added_on)
       select t.id, t.broad_name, t.specific_name, t.example, t.is_catch_all, 'starting_list',
              t.sort_order, $2::date
       from jsonb_to_recordset($1::jsonb) as t (
         id text, broad_name text, specific_name text, example text, is_catch_all boolean,
         sort_order integer
       )`,
      [
        JSON.stringify(
          topics.map((topic, index) => ({
            id: topic.id,
            broad_name: topic.broadName,
            specific_name: topic.specificName,
            example: topic.example,
            is_catch_all: topic.isCatchAll,
            sort_order: (index + 1) * 10,
          })),
        ),
        STARTING_TOPICS_ADDED_ON,
      ],
    ),
  );
  return TEST_TOPICS;
}

/**
 * Inserts one more topic directly, as the service: an inactive one, or one "added" earlier.
 * It is placed last in the list. Returns its id.
 */
export async function insertTopic(
  ctx: AppContext,
  topic: {
    readonly id: string;
    readonly broadName: string;
    readonly specificName: string;
    readonly example?: string | null;
    readonly origin?: 'starting_list' | 'added';
    readonly isActive?: boolean;
  },
): Promise<string> {
  await asTheService(ctx, (sql) =>
    sql.query(
      `insert into network.topics
         (id, broad_name, specific_name, example, is_active, origin, sort_order, added_on)
       values ($1, $2, $3, $4, $5, $6,
               (select coalesce(max(t.sort_order), 0) + 10 from network.topics t),
               network.atlantic_day($7::timestamptz))`,
      [
        topic.id,
        topic.broadName,
        topic.specificName,
        topic.example ?? null,
        topic.isActive ?? true,
        topic.origin ?? 'added',
        ctx.clock.now().toISOString(),
      ],
    ),
  );
  return topic.id;
}

/**
 * Inserts a topic or subtopic that a founder added and that waits off Laura's main list (30 Nov;
 * migration 0015): origin `added`, active, `is_listed` false, with no blocker under it. Inserted
 * directly as the service, as the seed script would; a founder's own save makes the same row
 * through `postBlocker` with `newTopic`. It is placed last in the list. Returns its id.
 */
export async function insertWaitingTopic(
  ctx: AppContext,
  topic: { readonly id: string; readonly broadName: string; readonly specificName: string },
): Promise<string> {
  await asTheService(ctx, (sql) =>
    sql.query(
      `insert into network.topics
         (id, broad_name, specific_name, is_listed, origin, sort_order, added_on)
       values ($1, $2, $3, false, 'added',
               (select coalesce(max(t.sort_order), 0) + 10 from network.topics t),
               network.atlantic_day($4::timestamptz))`,
      [topic.id, topic.broadName, topic.specificName, ctx.clock.now().toISOString()],
    ),
  );
  return topic.id;
}

/**
 * Renames an added topic as a member of Volta staff, through `network.rename_topic` (D6; Laura
 * 20 Nov, L5). The topic keeps its id.
 *
 * @returns true when something changed, false for a repeat.
 */
export async function renameTopic(
  ctx: AppContext,
  staff: TestPerson,
  topicId: string,
  names: { readonly broadName: string; readonly specificName: string },
): Promise<boolean> {
  const rows = await asThePerson(ctx, staff.id, (sql) =>
    sql.query<{ changed: boolean }>(
      `select network.rename_topic($1, $2, $3, $4::timestamptz) as changed`,
      [topicId, names.broadName, names.specificName, ctx.clock.now().toISOString()],
    ),
  );
  return firstRow(rows).changed;
}

/** What the database reported for a merge (`docs/database.md`, section 7). */
export interface MergedTopic {
  /** False when this merge had already been made: nothing moved. */
  readonly wasMerged: boolean;
  readonly blockersMoved: number;
  readonly sharedAnswersMoved: number;
  readonly beenThereMoved: number;
  /** Been-there records dropped because the founder had one under both topics. */
  readonly beenThereDropped: number;
}

interface MergedTopicRow {
  counts: {
    was_merged: boolean;
    blockers_moved: number;
    shared_answers_moved: number;
    been_there_moved: number;
    been_there_dropped: number;
  };
}

/**
 * Merges an added topic into another active topic as a member of Volta staff, through
 * `network.merge_topic` (D5, D6; Laura 20 Nov, L5): its blockers, shared answers and been-there
 * records move, and the merged topic becomes inactive.
 */
export async function mergeTopic(
  ctx: AppContext,
  staff: TestPerson,
  topicId: string,
  intoTopicId: string,
): Promise<MergedTopic> {
  const rows = await asThePerson(ctx, staff.id, (sql) =>
    sql.query<MergedTopicRow>(`select network.merge_topic($1, $2, $3::timestamptz) as counts`, [
      topicId,
      intoTopicId,
      ctx.clock.now().toISOString(),
    ]),
  );
  const { counts } = firstRow(rows);
  return {
    wasMerged: counts.was_merged,
    blockersMoved: counts.blockers_moved,
    sharedAnswersMoved: counts.shared_answers_moved,
    beenThereMoved: counts.been_there_moved,
    beenThereDropped: counts.been_there_dropped,
  };
}

// ---------------------------------------------------------------------------------------------
// Blockers, through the database's own save functions
// ---------------------------------------------------------------------------------------------

/** The three sharing choices (`docs/database.md`, section 3). */
export type TestSharingChoice = 'with_name' | 'without_name' | 'volta_only';

/** The three final statuses a blocker can be closed with. */
export type TestFinalStatus = 'solved' | 'solved_with_help' | 'no_longer_priority';

/** What a test may set on a blocker it posts. Everything has a made-up default. */
export interface PostBlockerOptions {
  /** A fixed id. Must not be a time-ordered uuid; `randomUUID()` by default. */
  readonly id?: string;
  /** A listed topic. Default `first-customer`. Ignored when `newTopic` is given. */
  readonly topicId?: string;
  /** A new topic to add with the blocker (D2), instead of a listed one. */
  readonly newTopic?: {
    readonly broadName: string;
    readonly specificName: string;
    readonly example?: string | null;
  };
  /** Default `without_name`. */
  readonly sharingChoice?: TestSharingChoice;
  readonly originalText?: string;
  readonly headline?: string;
  readonly wording?: string;
  readonly wouldHelp?: string | null;
  readonly removedItems?: readonly string[];
  readonly topicSetBy?: 'ai' | 'rules' | 'founder';
  readonly topicCertainty?: 'placed' | 'not_sure' | 'picked';
  readonly anonymity?: 'yes' | 'partly' | 'no' | 'not_checked';
  readonly isPersonal?: boolean;
  /** When it was posted. Default `ctx.clock.now()`. */
  readonly at?: Date;
}

/** What the database reported for a posted blocker. */
export interface PostedBlocker {
  readonly blockerId: string;
  readonly topicId: string;
  readonly topicWasAdded: boolean;
}

interface SavedBlockerRow {
  saved: { blocker_id: string; was_inserted: boolean; topic_id: string; topic_was_added: boolean };
}

/**
 * Posts a blocker as `founder`, through `network.post_blocker`. The shared row and the sharing
 * log are written by the database exactly as in the app.
 *
 * Needs the topic to exist: call `insertStartingTopics` first, or pass `newTopic`.
 */
export async function postBlocker(
  ctx: AppContext,
  founder: TestPerson,
  options: PostBlockerOptions = {},
): Promise<PostedBlocker> {
  const topic =
    options.newTopic === undefined
      ? { topic_id: options.topicId ?? TEST_TOPICS.firstCustomer.id }
      : {
          new_topic: {
            broad_name: options.newTopic.broadName,
            specific_name: options.newTopic.specificName,
            example: options.newTopic.example ?? null,
          },
        };
  const payload = {
    id: options.id ?? randomUUID(),
    original_text:
      options.originalText ?? 'Acme Robotics has had our bid for five months. How do we close it?',
    headline: options.headline ?? 'Enterprise buyer has gone quiet',
    wording:
      options.wording ?? 'A large customer has had our bid for five months. How do we close it?',
    removed_items: options.removedItems ?? ["a customer's name"],
    would_help:
      options.wouldHelp === undefined
        ? 'how others got procurement moving again'
        : options.wouldHelp,
    ...topic,
    topic_set_by: options.topicSetBy ?? 'ai',
    topic_certainty: options.topicCertainty ?? 'placed',
    anonymity: options.anonymity ?? 'yes',
    is_personal: options.isPersonal ?? false,
    sharing_choice: options.sharingChoice ?? 'without_name',
  };
  const rows = await asThePerson(ctx, founder.id, (sql) =>
    sql.query<SavedBlockerRow>(`select network.post_blocker($1::jsonb, $2::timestamptz) as saved`, [
      JSON.stringify(payload),
      (options.at ?? ctx.clock.now()).toISOString(),
    ]),
  );
  const { saved } = firstRow(rows);
  return {
    blockerId: saved.blocker_id,
    topicId: saved.topic_id,
    topicWasAdded: saved.topic_was_added,
  };
}

/** What a test may set when it closes a blocker. */
export interface CloseBlockerOptions {
  /** Default `solved`. */
  readonly status?: TestFinalStatus;
  /** The optional "What helped?" line. Only with the two solved statuses. */
  readonly whatHelped?: string | null;
  /** Whether the line is shared with other founders. Needs a line. Default false. */
  readonly shareWhatHelped?: boolean;
  /** Who helped: a founder who replied or offered a call. Only with `solved_with_help`. */
  readonly helpedByPersonId?: string | null;
  /** When it was closed. Default `ctx.clock.now()`. Must not be before the post. */
  readonly at?: Date;
}

/**
 * Closes a blocker as `founder` (a founder of its company), through
 * `network.set_blocker_status`. The outcome, the shared answer and the "been there" record
 * follow from it in the database.
 *
 * @returns true when it changed something, false for a repeat.
 */
export async function closeBlocker(
  ctx: AppContext,
  founder: TestPerson,
  blockerId: string,
  options: CloseBlockerOptions = {},
): Promise<boolean> {
  const tap = {
    blocker_id: blockerId,
    status: options.status ?? 'solved',
    outcome: {
      helped_by_person_id: options.helpedByPersonId ?? null,
      what_helped: options.whatHelped ?? null,
      share_what_helped: options.shareWhatHelped ?? false,
    },
  };
  const rows = await asThePerson(ctx, founder.id, (sql) =>
    sql.query<{ changed: boolean }>(
      `select network.set_blocker_status($1::jsonb, $2::timestamptz) as changed`,
      [JSON.stringify(tap), (options.at ?? ctx.clock.now()).toISOString()],
    ),
  );
  return firstRow(rows).changed;
}

/** Taps "Still stuck" on an open blocker as `founder`, during the month. */
export async function markStillStuck(
  ctx: AppContext,
  founder: TestPerson,
  blockerId: string,
  at?: Date,
): Promise<boolean> {
  const tap = { blocker_id: blockerId, status: 'still_stuck', tap_id: randomUUID() };
  const rows = await asThePerson(ctx, founder.id, (sql) =>
    sql.query<{ changed: boolean }>(
      `select network.set_blocker_status($1::jsonb, $2::timestamptz) as changed`,
      [JSON.stringify(tap), (at ?? ctx.clock.now()).toISOString()],
    ),
  );
  return firstRow(rows).changed;
}

// ---------------------------------------------------------------------------------------------
// "Been there", asks, replies and call offers
// ---------------------------------------------------------------------------------------------

/**
 * Taps "I've been through this" on a board card, as `person`, with the statement the app uses
 * (`docs/database.md`, section 7). The blocker must be a shared, open one they can see.
 *
 * @returns true when a record was written, false when they had already tapped for that topic.
 */
export async function tapBeenThere(
  ctx: AppContext,
  person: TestPerson,
  blockerId: string,
  at?: Date,
): Promise<boolean> {
  const rows = await asThePerson(ctx, person.id, (sql) =>
    sql.query<{ id: string }>(
      `insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
       select $1, s.topic_id, 'tapped', s.blocker_id, $3
       from network.shared_blockers s
       where s.blocker_id = $2
       on conflict on constraint been_there_one_per_person_topic_and_source do nothing
       returning id`,
      [person.id, blockerId, (at ?? ctx.clock.now()).toISOString()],
    ),
  );
  return rows.length > 0;
}

/**
 * Inserts a "been there" record as seeded history: no blocker behind it (J4). For a record that
 * comes from something a founder did, use `closeBlocker`, `sendReply` or `tapBeenThere`.
 */
export async function insertBeenThereHistory(
  ctx: AppContext,
  person: TestPerson,
  topicId: string,
  options: { readonly source?: 'solved' | 'replied' | 'tapped'; readonly at?: Date } = {},
): Promise<void> {
  await asTheService(ctx, (sql) =>
    sql.query(
      `insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
       values ($1, $2, $3, null, $4)
       on conflict on constraint been_there_one_per_person_topic_and_source do nothing`,
      [
        person.id,
        topicId,
        options.source ?? 'solved',
        (options.at ?? ctx.clock.now()).toISOString(),
      ],
    ),
  );
}

/**
 * Inserts an ask, as the weekly digest job does: `helper` is asked about `blockerId` in the ISO
 * week (UTC) of the given time. Returns the ask's id.
 */
export async function insertAsk(
  ctx: AppContext,
  blockerId: string,
  helper: TestPerson,
  at?: Date,
): Promise<string> {
  const rows = await asTheService(ctx, (sql) =>
    sql.query<{ id: string }>(
      `insert into network.asks (blocker_id, helper_id, week, asked_at)
       values ($1, $2, to_char($3::timestamptz at time zone 'UTC', 'IYYY-"W"IW'), $3)
       returning id`,
      [blockerId, helper.id, (at ?? ctx.clock.now()).toISOString()],
    ),
  );
  return firstRow(rows).id;
}

/**
 * Sends a reply from `helper` on a shared, open blocker of another company: the settings row,
 * the reply and its text in one transaction, as the app does it. The text is stored as plain
 * text (Laura 20 Nov, L2). Returns the reply's id.
 */
export async function sendReply(
  ctx: AppContext,
  helper: TestPerson,
  blockerId: string,
  text = 'We sent procurement a one-page summary. It moved in a week.',
): Promise<string> {
  const replyId = randomUUID();
  await asThePerson(ctx, helper.id, async (sql) => {
    await sql.query(`select person_id from network.ensure_my_settings()`);
    await sql.query(
      `insert into network.replies (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
      [replyId, blockerId, helper.id, ctx.clock.now().toISOString()],
    );
    await sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
      replyId,
      text,
    ]);
  });
  return replyId;
}

/** What a test may set on a call offer. With no booking link, two typed times are sent. */
export interface OfferCallOptions {
  readonly bookingUrl?: string;
  readonly typedTimes?: readonly string[];
  readonly videoUrl?: string | null;
  /** The optional line, stored as plain text like a reply (G7; Laura 20 Nov, L2). */
  readonly note?: string | null;
}

/**
 * Sends a call offer from `helper` on a shared, open blocker of another company: the settings
 * row, the offer and its details in one transaction. Returns the offer's id.
 */
export async function offerCall(
  ctx: AppContext,
  helper: TestPerson,
  blockerId: string,
  options: OfferCallOptions = {},
): Promise<string> {
  const callOfferId = randomUUID();
  const typedTimes =
    options.typedTimes ?? (options.bookingUrl === undefined ? ['Tue 2 pm', 'Wed 10 am'] : []);
  await asThePerson(ctx, helper.id, async (sql) => {
    await sql.query(`select person_id from network.ensure_my_settings()`);
    await sql.query(
      `insert into network.call_offers (id, blocker_id, helper_id, sent_at)
       values ($1, $2, $3, $4)`,
      [callOfferId, blockerId, helper.id, ctx.clock.now().toISOString()],
    );
    await sql.query(
      `insert into network.call_offer_details
         (call_offer_id, booking_url, typed_times, video_url, note)
       values ($1, $2, $3, $4, $5)`,
      [
        callOfferId,
        options.bookingUrl ?? null,
        typedTimes,
        options.videoUrl === undefined ? 'https://video.example/room' : options.videoUrl,
        options.note ?? null,
      ],
    );
  });
  return callOfferId;
}
