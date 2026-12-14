/**
 * SQL for Volta's side: the dashboard's facts, one blocker's facts, the review of the topics that
 * wait off the main list, what the flag check has to tell staff, and the pilot list (F14; spec 01
 * L-1, L-5; spec 07 A4.7, A4.8; ASSUMPTIONS I1 to I3, D4 to D6; Laura 20 Nov, L2, L5; Laura's
 * main list, 30 Nov).
 *
 * This feature is the only writer of `network.flags_sent` and `network.pilot_list`, and the only
 * caller of the database's three functions that add a topic to the main list, rename it or merge
 * it.
 *
 * PRIVACY RULE 4 (spec 08 P3, P6; Laura 20 Nov, L2). The words of a reply and of a call offer are
 * readable by the two founders and Volta staff only. The dashboard, which coaches open too, never
 * has them; a blocker's own page, for the staff role, does, and gets them from the help feature.
 * So "who reads the words" has one answer in the code, and it is not here: this file reads the
 * FACTS of a reply and of a call offer (`network.replies`, `network.call_offers`) and never the
 * two tables that hold what was written. Neither is named anywhere in this file, in SQL or in a
 * comment, and a test reads this file to keep it so. Of a blocker's text it reads the headline
 * alone (CONTRACTS, position 19).
 *
 * Every function takes the open transaction. The dashboard, a blocker's page, the topics review
 * and the pilot list run as the signed-in person, so the row rules decide what comes back; the
 * flag check runs as the service. Every business date is passed in from the caller's clock.
 *
 * The weekly summary for Volta (11 Dec; ASSUMPTIONS I7) also runs as the service. It reads the
 * same facts the dashboard is built from and counts of the last 7 days, and keeps its one row a
 * week in `network.flags_sent` beside the flag check's rows (kind `weekly_summary`).
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';
import type { BlockerStatus, ClosedBy, FinalStatus, SharingChoice } from '@/features/blockers';
import type { TopicRef } from '@/features/board';
import type { DidTalkAnswer } from '@/features/help';

import type {
  BlockerFact,
  BlockerHistory,
  CallOfferFact,
  DashboardFacts,
  OutcomeFact,
  ReplyFact,
} from './dashboard-view';
import type { PilotListEntry } from './pilot-list';
import type { AddedTopicMerged, FlagKind, StaffAddedTopic, TopicNames } from './types';
import type { LastDaysActivity } from './weekly-summary-email';

// ---------------------------------------------------------------------------------------------
// The words of the database, checked as they are read
// ---------------------------------------------------------------------------------------------

function isFinalStatus(status: string): status is FinalStatus {
  return status === 'solved' || status === 'solved_with_help' || status === 'no_longer_priority';
}

function toFinalStatus(status: string): FinalStatus {
  if (isFinalStatus(status)) return status;
  // A check constraint allows only these three, so anything else is a schema that has moved on.
  throw new Error('network.outcomes holds a final status this code does not know.');
}

function toBlockerStatus(status: string): BlockerStatus {
  if (status === 'open' || isFinalStatus(status)) return status;
  throw new Error('network.blockers holds a status this code does not know.');
}

function toClosedBy(role: string): ClosedBy {
  if (role === 'founder' || role === 'staff') return role;
  throw new Error('network.outcomes holds a closing role this code does not know.');
}

function toSharingChoice(choice: string): SharingChoice {
  if (choice === 'with_name' || choice === 'without_name' || choice === 'volta_only') return choice;
  throw new Error('network.blockers holds a sharing choice this code does not know.');
}

function toDidTalkAnswer(answer: string | null): DidTalkAnswer | null {
  if (answer === null) return null;
  if (
    answer === 'yes_it_helped' ||
    answer === 'yes' ||
    answer === 'not_yet' ||
    answer === 'did_not_happen'
  ) {
    return answer;
  }
  throw new Error('network.call_offers holds a "Did you talk?" answer this code does not know.');
}

function toFlagKind(kind: string): FlagKind {
  if (
    kind === 'blocker_open_too_long' ||
    kind === 'new_topic' ||
    kind === 'digest_missed' ||
    kind === 'weekly_summary'
  ) {
    return kind;
  }
  throw new Error('network.flags_sent holds a kind this code does not know.');
}

/**
 * Builds a topic's reference from a row that carries its two names. The id is passed beside the
 * row because the rows name it differently: `id` when the row IS a topic, `topic_id` when it is a
 * blocker under one.
 */
function toTopicRef(
  topicId: string,
  row: { readonly broad_name: string; readonly specific_name: string },
): TopicRef {
  return { id: topicId, broadName: row.broad_name, specificName: row.specific_name };
}

// ---------------------------------------------------------------------------------------------
// The dashboard (I1) and one blocker's facts (L2), as the signed-in person
// ---------------------------------------------------------------------------------------------

interface BlockerFactRow {
  id: string;
  company_id: string;
  founder_id: string;
  topic_id: string;
  broad_name: string;
  specific_name: string;
  headline: string;
  sharing_choice: string;
  status: string;
  posted_at: Date;
  closed_at: Date | null;
  asks_sent_count: number;
}

/**
 * Every blocker the caller may read, or the one named: open ones first, then newest first. The
 * id breaks a tie.
 *
 * @param blockerId null for every blocker (the dashboard), or one blocker's id (its own page).
 */
async function selectBlockerFacts(
  sql: SqlExecutor,
  blockerId: string | null,
): Promise<BlockerFact[]> {
  const rows = await sql.query<BlockerFactRow>(
    `select b.id, b.company_id, b.founder_id, b.topic_id, t.broad_name, t.specific_name,
            b.headline, b.sharing_choice, b.status, b.posted_at, b.closed_at, b.asks_sent_count
     from network.blockers b
     join network.topics t on t.id = b.topic_id
     where $1::uuid is null or b.id = $1::uuid
     order by (b.status = 'open') desc, b.posted_at desc, b.id`,
    [blockerId],
  );
  return rows.map((row) => ({
    blockerId: row.id,
    companyId: row.company_id,
    founderId: row.founder_id,
    topic: toTopicRef(row.topic_id, row),
    headline: row.headline,
    sharingChoice: toSharingChoice(row.sharing_choice),
    status: toBlockerStatus(row.status),
    postedAt: row.posted_at,
    closedAt: row.closed_at,
    asksSentCount: row.asks_sent_count,
  }));
}

interface OutcomeFactRow {
  blocker_id: string;
  final_status: string;
  closed_at: Date;
  helped_by_person_id: string | null;
  what_helped: string | null;
  is_shared: boolean;
  closed_by_role: string;
}

/** How each closed blocker ended: the status, who was named as helping, the "What helped?" line. */
async function selectOutcomeFacts(
  sql: SqlExecutor,
  blockerId: string | null,
): Promise<OutcomeFact[]> {
  const rows = await sql.query<OutcomeFactRow>(
    `select o.blocker_id, o.final_status, o.closed_at, o.helped_by_person_id, o.what_helped,
            o.is_shared, o.closed_by_role
     from network.outcomes o
     where $1::uuid is null or o.blocker_id = $1::uuid`,
    [blockerId],
  );
  return rows.map((row) => ({
    blockerId: row.blocker_id,
    finalStatus: toFinalStatus(row.final_status),
    closedAt: row.closed_at,
    helpedByPersonId: row.helped_by_person_id,
    whatHelped: row.what_helped,
    isWhatHelpedShared: row.is_shared,
    closedBy: toClosedBy(row.closed_by_role),
  }));
}

interface ReplyFactRow {
  blocker_id: string;
  helper_id: string;
  sent_at: Date;
  helped_at: Date | null;
  talk_more_at: Date | null;
}

/** The fact of every reply: who, on which blocker, when, and the asker's two taps. */
async function selectReplyFacts(sql: SqlExecutor, blockerId: string | null): Promise<ReplyFact[]> {
  const rows = await sql.query<ReplyFactRow>(
    `select r.blocker_id, r.helper_id, r.sent_at, r.helped_at, r.talk_more_at
     from network.replies r
     where $1::uuid is null or r.blocker_id = $1::uuid
     order by r.sent_at, r.id`,
    [blockerId],
  );
  return rows.map((row) => ({
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    sentAt: row.sent_at,
    helpedAt: row.helped_at,
    talkMoreAt: row.talk_more_at,
  }));
}

interface CallOfferFactRow {
  blocker_id: string;
  helper_id: string;
  sent_at: Date;
  booking_tapped_at: Date | null;
  did_talk_answer: string | null;
}

/** The fact of every call offer: who, on which blocker, when, the booking tap, "Did you talk?". */
async function selectCallOfferFacts(
  sql: SqlExecutor,
  blockerId: string | null,
): Promise<CallOfferFact[]> {
  const rows = await sql.query<CallOfferFactRow>(
    `select c.blocker_id, c.helper_id, c.sent_at, c.booking_tapped_at, c.did_talk_answer
     from network.call_offers c
     where $1::uuid is null or c.blocker_id = $1::uuid
     order by c.sent_at, c.id`,
    [blockerId],
  );
  return rows.map((row) => ({
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    sentAt: row.sent_at,
    bookingTappedAt: row.booking_tapped_at,
    didTalkAnswer: toDidTalkAnswer(row.did_talk_answer),
  }));
}

/** How many "What helped?" lines founders chose to share: the searchable answers (spec 01 K-1). */
async function selectSharedAnswerCount(sql: SqlExecutor): Promise<number> {
  // The table is granted column by column, so the count names a column (database.md, section 2).
  const rows = await sql.query<{ shared_answer_count: number }>(
    `select count(a.outcome_id)::int as shared_answer_count from network.shared_answers a`,
  );
  return rows[0]?.shared_answer_count ?? 0;
}

interface AddedTopicRow {
  id: string;
  broad_name: string;
  specific_name: string;
  added_on: string;
}

/**
 * Which rows of `network.topics` wait off Laura's main list (30 Nov; migration 0015): added by a
 * person, still active (a merged topic is inactive: L5), and not listed. One fragment, so the
 * coach's list and the staff review cannot disagree. A constant of this file, never input.
 */
const WAITING_TOPIC = `t.origin = 'added' and t.is_active and not t.is_listed`;

/** Oldest first: the day it was added, then the order it was added in, then the id. */
const WAITING_TOPIC_ORDER = `t.added_on, t.sort_order, t.id`;

/**
 * The topics and subtopics waiting off the main list, oldest first: what a coach's dashboard
 * lists. A day, never an instant (D4).
 */
async function selectAddedTopics(sql: SqlExecutor): Promise<StaffAddedTopic[]> {
  const rows = await sql.query<AddedTopicRow>(
    `select t.id, t.broad_name, t.specific_name, t.added_on::text as added_on
     from network.topics t
     where ${WAITING_TOPIC}
     order by ${WAITING_TOPIC_ORDER}`,
  );
  return rows.map((row) => ({
    topic: toTopicRef(row.id, row),
    addedOn: row.added_on,
  }));
}

/**
 * Reads what happened to every blocker, or to one, in four statements and no loop.
 *
 * @param blockerId null for the whole programme, or one blocker's id.
 */
async function selectHistory(sql: SqlExecutor, blockerId: string | null): Promise<BlockerHistory> {
  return {
    blockers: await selectBlockerFacts(sql, blockerId),
    outcomes: await selectOutcomeFacts(sql, blockerId),
    replies: await selectReplyFacts(sql, blockerId),
    callOffers: await selectCallOfferFacts(sql, blockerId),
  };
}

/**
 * Reads everything the dashboard shows, in six statements and no loop (I1; spec 01 L-1).
 *
 * @param sql a transaction opened as the signed-in person: for Volta staff and coaches the row
 *   rules return the whole programme.
 */
export async function selectDashboardFacts(sql: SqlExecutor): Promise<DashboardFacts> {
  return {
    ...(await selectHistory(sql, null)),
    sharedAnswerCount: await selectSharedAnswerCount(sql),
    addedTopics: await selectAddedTopics(sql),
  };
}

/**
 * Reads what happened to ONE blocker: the facts its dashboard row is built from, for the
 * blocker's own page (Laura 20 Nov, L2). Never the words of a reply or a call offer: the help
 * feature hands those to the staff role.
 *
 * @param sql a transaction opened as the signed-in person.
 * @returns null when the caller can read no blocker with that id.
 */
export async function selectBlockerHistory(
  sql: SqlExecutor,
  blockerId: string,
): Promise<BlockerHistory | null> {
  const history = await selectHistory(sql, blockerId);
  return history.blockers.length === 0 ? null : history;
}

// ---------------------------------------------------------------------------------------------
// Topics waiting off the main list: add to the list, rename or merge (D5, D6; L5; 30 Nov), as
// the signed-in person
// ---------------------------------------------------------------------------------------------

/** The earliest blocker posted under a topic, as the database holds it. */
export interface TopicSourceBlockerFact {
  readonly blockerId: string;
  readonly headline: string;
  readonly founderId: string;
  readonly companyId: string;
  readonly sharingChoice: SharingChoice;
  readonly postedAt: Date;
}

/** One topic or subtopic waiting off the main list, with what sits under it. */
export interface AddedTopicFact {
  readonly topic: TopicRef;
  /**
   * The day it was added with its blocker, as `YYYY-MM-DD`: the day in ATLANTIC time
   * (`network.atlantic_day`; migration 0005), not the UTC day. See `./stored-day.ts`.
   */
  readonly addedOn: string;
  /** Null when no blocker sits under the topic. */
  readonly cameFrom: TopicSourceBlockerFact | null;
  readonly blockerCount: number;
}

interface AddedTopicFactRow extends AddedTopicRow {
  blocker_count: number;
  source_blocker_id: string | null;
  source_headline: string | null;
  source_founder_id: string | null;
  source_company_id: string | null;
  source_sharing_choice: string | null;
  source_posted_at: Date | null;
}

/** The columns of the left join are all null together: no blocker sits under the topic. */
function toTopicSourceBlockerFact(row: AddedTopicFactRow): TopicSourceBlockerFact | null {
  if (
    row.source_blocker_id === null ||
    row.source_headline === null ||
    row.source_founder_id === null ||
    row.source_company_id === null ||
    row.source_sharing_choice === null ||
    row.source_posted_at === null
  ) {
    return null;
  }
  return {
    blockerId: row.source_blocker_id,
    headline: row.source_headline,
    founderId: row.source_founder_id,
    companyId: row.source_company_id,
    sharingChoice: toSharingChoice(row.source_sharing_choice),
    postedAt: row.source_posted_at,
  };
}

/**
 * Reads every topic and subtopic waiting off the main list, oldest first, each with the blocker
 * it came from and how many blockers sit under it, in one statement (D4, D5; L5; 30 Nov). Rows on
 * the main list are left out: whether a waiting row is a new topic or a subtopic of the pile is
 * decided by the caller, against the main list.
 *
 * "The blocker it came from" is not stored: it is the earliest blocker posted under the topic
 * (`docs/database.md`, section 8). After another topic was merged INTO this one, that may be a
 * blocker that arrived with the merge.
 *
 * Cost, with B blockers in all, W waiting topics and k blockers under those topics together:
 * O(W log B + k). Each of the two lateral joins looks up ONE waiting topic's blockers through
 * `blockers_topic_id_idx` (a count, and the first by `posted_at, id`), so the work grows with
 * what waits. Before 12 Dec the statement ran `group by` and `distinct on` over ALL of
 * `network.blockers` and then joined a handful of waiting topics to the result: O(B log B) on
 * every load of the staff dashboard, growing with the programme's whole history.
 *
 * @param sql a transaction opened as a member of Volta staff, who reads every blocker.
 */
export async function selectWaitingTopicsForReview(sql: SqlExecutor): Promise<AddedTopicFact[]> {
  const rows = await sql.query<AddedTopicFactRow>(
    `select t.id, t.broad_name, t.specific_name, t.added_on::text as added_on,
            n.blocker_count,
            f.blocker_id as source_blocker_id, f.headline as source_headline,
            f.founder_id as source_founder_id, f.company_id as source_company_id,
            f.sharing_choice as source_sharing_choice, f.posted_at as source_posted_at
     from network.topics t
     left join lateral (
       select count(b.id)::int as blocker_count
       from network.blockers b
       where b.topic_id = t.id
     ) n on true
     left join lateral (
       select b.id as blocker_id, b.headline, b.founder_id, b.company_id,
              b.sharing_choice, b.posted_at
       from network.blockers b
       where b.topic_id = t.id
       order by b.posted_at, b.id
       limit 1
     ) f on true
     where ${WAITING_TOPIC}
     order by ${WAITING_TOPIC_ORDER}`,
  );
  return rows.map((row) => ({
    topic: toTopicRef(row.id, row),
    addedOn: row.added_on,
    cameFrom: toTopicSourceBlockerFact(row),
    blockerCount: row.blocker_count,
  }));
}

/** One change already made to a topic, as `network.topic_changes` holds it. */
export type TopicChangeFact =
  | {
      readonly kind: 'renamed';
      readonly topicId: string;
      readonly from: TopicNames;
      readonly to: TopicNames;
      readonly changedByPersonId: string;
      readonly changedAt: Date;
    }
  | {
      readonly kind: 'merged';
      readonly topicId: string;
      readonly from: TopicNames;
      readonly intoTopicId: string;
      readonly into: TopicNames;
      readonly changedByPersonId: string;
      readonly changedAt: Date;
    }
  | {
      readonly kind: 'listed';
      readonly topicId: string;
      /** Its names when it was added to the list (the row's `from` and `to` are the same). */
      readonly topic: TopicNames;
      readonly changedByPersonId: string;
      readonly changedAt: Date;
    };

interface TopicChangeRow {
  kind: string;
  topic_id: string;
  into_topic_id: string | null;
  from_broad_name: string;
  from_specific_name: string;
  to_broad_name: string;
  to_specific_name: string;
  changed_by_person_id: string;
  changed_at: Date;
}

function toTopicChangeFact(row: TopicChangeRow): TopicChangeFact {
  const from: TopicNames = { broadName: row.from_broad_name, specificName: row.from_specific_name };
  const to: TopicNames = { broadName: row.to_broad_name, specificName: row.to_specific_name };
  const who = { changedByPersonId: row.changed_by_person_id, changedAt: row.changed_at };
  if (row.kind === 'renamed') return { kind: 'renamed', topicId: row.topic_id, from, to, ...who };
  if (row.kind === 'listed') return { kind: 'listed', topicId: row.topic_id, topic: to, ...who };
  if (row.kind === 'merged' && row.into_topic_id !== null) {
    return {
      kind: 'merged',
      topicId: row.topic_id,
      from,
      intoTopicId: row.into_topic_id,
      into: to,
      ...who,
    };
  }
  // The check constraints allow only these three shapes, so anything else is a schema that moved
  // on.
  throw new Error('network.topic_changes holds a change this code does not know.');
}

/**
 * Reads every addition to the main list, rename and merge already made, newest first. The row
 * rule shows the table to Volta staff only; a merge that is still in progress is never in a saved
 * row.
 */
export async function selectTopicChanges(sql: SqlExecutor): Promise<TopicChangeFact[]> {
  const rows = await sql.query<TopicChangeRow>(
    `select c.kind, c.topic_id, c.into_topic_id, c.from_broad_name, c.from_specific_name,
            c.to_broad_name, c.to_specific_name, c.changed_by_person_id, c.changed_at
     from network.topic_changes c
     where not c.is_in_progress
     order by c.changed_at desc, c.id`,
  );
  return rows.map(toTopicChangeFact);
}

/**
 * Adds a waiting topic or subtopic to the main list through `network.list_topic`: ONE statement,
 * which sets `is_listed` and logs the change (30 Nov; migration 0015).
 *
 * @param sql a transaction opened as the signed-in person: the function refuses anyone who is
 *   not Volta staff (`staff_only`), and `service_role` cannot execute it at all.
 * @returns true when it joined the list, false when it was on the list already.
 * @throws the database's refusal, for the service to translate (`docs/database.md`, section 7).
 */
export async function listTopic(sql: SqlExecutor, topicId: string, now: Date): Promise<boolean> {
  const rows = await sql.query<{ was_listed: boolean }>(
    `select network.list_topic($1, $2::timestamptz) as was_listed`,
    [topicId, now.toISOString()],
  );
  const [row] = rows;
  if (row === undefined) throw new Error('network.list_topic returned no row.');
  return row.was_listed;
}

/** What `renameTopic` reports: the topic as it is now named, and whether anything changed. */
export interface RenamedTopic {
  readonly topic: TopicRef;
  readonly changed: boolean;
}

/**
 * Renames an added topic through `network.rename_topic`, then reads the names the database
 * settled on (it tidies them: D2). The function call is the FIRST statement of the transaction.
 *
 * @param sql a transaction opened as the signed-in person: the function refuses anyone who is
 *   not Volta staff (`staff_only`), and `service_role` cannot execute it at all.
 * @throws the database's refusal, for the service to translate (`docs/database.md`, section 7).
 */
export async function renameTopic(
  sql: SqlExecutor,
  topicId: string,
  names: TopicNames,
  now: Date,
): Promise<RenamedTopic> {
  const called = await sql.query<{ changed: boolean }>(
    `select network.rename_topic($1, $2, $3, $4::timestamptz) as changed`,
    [topicId, names.broadName, names.specificName, now.toISOString()],
  );
  const named = await sql.query<{ id: string; broad_name: string; specific_name: string }>(
    `select t.id, t.broad_name, t.specific_name from network.topics t where t.id = $1`,
    [topicId],
  );
  const [topic] = named;
  if (topic === undefined) throw new Error('A topic that was just renamed cannot be read back.');
  return {
    topic: toTopicRef(topic.id, topic),
    changed: called[0]?.changed ?? false,
  };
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
 * Merges an added topic into another through `network.merge_topic`: ONE statement, which moves
 * everything under the topic and logs the change, all or nothing (D5, D6; L5).
 *
 * @param sql a transaction opened as the signed-in person, with nothing before this call in it.
 * @throws the database's refusal, for the service to translate (`docs/database.md`, section 7).
 */
export async function mergeTopic(
  sql: SqlExecutor,
  topicId: string,
  intoTopicId: string,
  now: Date,
): Promise<AddedTopicMerged> {
  const rows = await sql.query<MergedTopicRow>(
    `select network.merge_topic($1, $2, $3::timestamptz) as counts`,
    [topicId, intoTopicId, now.toISOString()],
  );
  const counts = rows[0]?.counts;
  if (counts === undefined) throw new Error('network.merge_topic returned no counts.');
  return {
    topicId,
    intoTopicId,
    wasMerged: counts.was_merged,
    blockersMoved: counts.blockers_moved,
    sharedAnswersMoved: counts.shared_answers_moved,
    beenThereMoved: counts.been_there_moved,
    beenThereDropped: counts.been_there_dropped,
  };
}

// ---------------------------------------------------------------------------------------------
// The flag check (I2), as the service
// ---------------------------------------------------------------------------------------------

/** One thing staff are told about: a row of `network.flags_sent`, without its date. */
export interface FlagSubject {
  readonly kind: FlagKind;
  /** The blocker's id, the topic's id or the week (`2026-W47`), as text. */
  readonly subjectId: string;
}

/** An open blocker staff have not been told about yet, as the flag email lists it. */
export interface UnflaggedOpenBlocker {
  readonly blockerId: string;
  readonly headline: string;
  readonly topic: TopicRef;
  readonly postedAt: Date;
}

interface UnflaggedOpenBlockerRow {
  id: string;
  headline: string;
  topic_id: string;
  broad_name: string;
  specific_name: string;
  posted_at: Date;
}

/**
 * Reads every open blocker posted at or before `postedAtOrBefore` that has no
 * `blocker_open_too_long` flag yet, whatever its sharing choice, oldest first (I2: one flag per
 * blocker, ever).
 */
export async function selectUnflaggedBlockersOpenSince(
  sql: SqlExecutor,
  postedAtOrBefore: Date,
): Promise<UnflaggedOpenBlocker[]> {
  const rows = await sql.query<UnflaggedOpenBlockerRow>(
    `select b.id, b.headline, b.topic_id, t.broad_name, t.specific_name, b.posted_at
     from network.blockers b
     join network.topics t on t.id = b.topic_id
     where b.status = 'open'
       and b.posted_at <= $1
       and not exists (
         select 1 from network.flags_sent f
         where f.kind = 'blocker_open_too_long' and f.subject_id = b.id::text
       )
     order by b.posted_at, b.id`,
    [postedAtOrBefore.toISOString()],
  );
  return rows.map((row) => ({
    blockerId: row.id,
    headline: row.headline,
    topic: toTopicRef(row.topic_id, row),
    postedAt: row.posted_at,
  }));
}

/** The headline of the blocker a topic came from, for the flag email (L5). */
export interface TopicSourceHeadline {
  readonly topicId: string;
  readonly headline: string;
}

/**
 * Reads, for each given topic, the headline of the blocker it came from: the earliest blocker
 * posted under it (`docs/database.md`, section 8). A topic with no blocker under it has no row.
 * The headline is all that is read: not who posted it (CONTRACTS, position 20).
 */
export async function selectTopicSourceHeadlines(
  sql: SqlExecutor,
  topicIds: readonly string[],
): Promise<TopicSourceHeadline[]> {
  if (topicIds.length === 0) return [];
  const rows = await sql.query<{ topic_id: string; headline: string }>(
    `select distinct on (b.topic_id) b.topic_id, b.headline
     from network.blockers b
     where b.topic_id = any($1::text[])
     order by b.topic_id, b.posted_at, b.id`,
    [topicIds],
  );
  return rows.map((row) => ({ topicId: row.topic_id, headline: row.headline }));
}

/** Of the given subjects, returns the ids staff were already told about for `kind`. */
export async function selectFlaggedSubjectIds(
  sql: SqlExecutor,
  kind: FlagKind,
  subjectIds: readonly string[],
): Promise<string[]> {
  if (subjectIds.length === 0) return [];
  const rows = await sql.query<{ subject_id: string }>(
    `select f.subject_id
     from network.flags_sent f
     where f.kind = $1 and f.subject_id = any($2::text[])`,
    [kind, subjectIds],
  );
  return rows.map((row) => row.subject_id);
}

/**
 * True when a run of the weekly digest job that succeeded started at or after `since` (spec 07
 * A4.7). `weekly_digest` is the word the jobs feature writes in `job_runs.job_name`.
 */
export async function hasSucceededDigestRunSince(sql: SqlExecutor, since: Date): Promise<boolean> {
  const rows = await sql.query<{ has_run: boolean }>(
    `select exists (
       select 1 from network.job_runs r
       where r.job_name = 'weekly_digest' and r.status = 'succeeded' and r.started_at >= $1
     ) as has_run`,
    [since.toISOString()],
  );
  return rows[0]?.has_run ?? false;
}

interface FlagSubjectRow {
  kind: string;
  subject_id: string;
}

function toFlagSubjectPayload(flags: readonly FlagSubject[]): string {
  return JSON.stringify(flags.map((flag) => ({ kind: flag.kind, subject_id: flag.subjectId })));
}

/**
 * Claims the flags: one `flags_sent` row each, skipping a row that exists, in one statement
 * (spec 07 A4.8).
 *
 * @returns the flags whose row THIS call inserted. Only those may go in the email, so staff are
 *   never told twice, even by two runs at once.
 */
export async function insertFlags(
  sql: SqlExecutor,
  flags: readonly FlagSubject[],
  sentAt: Date,
): Promise<FlagSubject[]> {
  if (flags.length === 0) return [];
  const rows = await sql.query<FlagSubjectRow>(
    `insert into network.flags_sent (kind, subject_id, sent_at)
     select c.kind, c.subject_id, $2
     from jsonb_to_recordset($1::jsonb) as c (kind text, subject_id text)
     on conflict on constraint flags_sent_one_per_kind_and_subject do nothing
     returning kind, subject_id`,
    [toFlagSubjectPayload(flags), sentAt.toISOString()],
  );
  return rows.map((row) => ({ kind: toFlagKind(row.kind), subjectId: row.subject_id }));
}

/** Gives claimed flags back, when the email carrying them reached nobody: the next run retries. */
export async function deleteFlags(sql: SqlExecutor, flags: readonly FlagSubject[]): Promise<void> {
  if (flags.length === 0) return;
  await sql.query(
    `delete from network.flags_sent f
     using jsonb_to_recordset($1::jsonb) as c (kind text, subject_id text)
     where f.kind = c.kind and f.subject_id = c.subject_id`,
    [toFlagSubjectPayload(flags)],
  );
}

// ---------------------------------------------------------------------------------------------
// The weekly summary for Volta (I7), as the service
// ---------------------------------------------------------------------------------------------

/**
 * Reads what happened to every blocker of the programme, for the weekly summary (I7): the same
 * four statements, and so the same facts, the dashboard is built from (`selectDashboardFacts`).
 * The summary's numbers are counted from them by the dashboard's own rule, so the two agree.
 *
 * @param sql a transaction opened as the service: a job acts for nobody and reads every blocker.
 */
export async function selectProgrammeHistory(sql: SqlExecutor): Promise<BlockerHistory> {
  return selectHistory(sql, null);
}

interface LastDaysActivityRow {
  posted_and_kept: number;
  posted_and_removed: number;
  closed_solved: number;
  closed_solved_with_help: number;
  closed_no_longer_priority: number;
  taken_down: number;
  replies_sent: number;
  call_offers_sent: number;
}

/**
 * Counts what happened after `after` and at or before `until`, in one statement: "the last 7
 * days" of the weekly summary (I7). Counts only: no id, no headline and no name is read.
 *
 * - Blockers posted: the ones still in `network.blockers`, and the ones removed since, whose
 *   record (`network.blocker_removals`) keeps the day they were posted.
 * - Blockers closed, by final status: read from `network.blockers`. A blocker closed and then
 *   taken down inside the period is gone, so it counts as taken down and not as closed.
 * - Blockers taken down: `network.blocker_removals` rows with reason `taken_down` (B18). The
 *   daily clean-up's removals (B19) are not take-downs and are not counted.
 * - Replies and call offers sent: the facts in `network.replies` and `network.call_offers`,
 *   never their words. Those on a blocker removed since are gone with it.
 *
 * @param sql a transaction opened as the service.
 */
export async function selectLastDaysActivity(
  sql: SqlExecutor,
  after: Date,
  until: Date,
): Promise<LastDaysActivity> {
  const rows = await sql.query<LastDaysActivityRow>(
    `select
       (select count(b.id) from network.blockers b
        where b.posted_at > $1::timestamptz and b.posted_at <= $2::timestamptz
       )::int as posted_and_kept,
       (select count(m.id) from network.blocker_removals m
        where m.posted_at > $1::timestamptz and m.posted_at <= $2::timestamptz
       )::int as posted_and_removed,
       (select count(b.id) from network.blockers b
        where b.status = 'solved'
          and b.closed_at > $1::timestamptz and b.closed_at <= $2::timestamptz
       )::int as closed_solved,
       (select count(b.id) from network.blockers b
        where b.status = 'solved_with_help'
          and b.closed_at > $1::timestamptz and b.closed_at <= $2::timestamptz
       )::int as closed_solved_with_help,
       (select count(b.id) from network.blockers b
        where b.status = 'no_longer_priority'
          and b.closed_at > $1::timestamptz and b.closed_at <= $2::timestamptz
       )::int as closed_no_longer_priority,
       (select count(m.id) from network.blocker_removals m
        where m.reason = 'taken_down'
          and m.removed_at > $1::timestamptz and m.removed_at <= $2::timestamptz
       )::int as taken_down,
       (select count(r.id) from network.replies r
        where r.sent_at > $1::timestamptz and r.sent_at <= $2::timestamptz
       )::int as replies_sent,
       (select count(c.id) from network.call_offers c
        where c.sent_at > $1::timestamptz and c.sent_at <= $2::timestamptz
       )::int as call_offers_sent`,
    [after.toISOString(), until.toISOString()],
  );
  const [row] = rows;
  if (row === undefined) throw new Error('Counting the last days returned no row.');
  return {
    blockersPosted: row.posted_and_kept + row.posted_and_removed,
    blockersClosed: {
      solved: row.closed_solved,
      solved_with_help: row.closed_solved_with_help,
      no_longer_priority: row.closed_no_longer_priority,
    },
    blockersTakenDown: row.taken_down,
    repliesSent: row.replies_sent,
    callOffersSent: row.call_offers_sent,
  };
}

// ---------------------------------------------------------------------------------------------
// The pilot list (I3), as the signed-in person
// ---------------------------------------------------------------------------------------------

/**
 * Reads the pilot list. The row rules give Volta staff every row, a founder their own row and a
 * coach nothing.
 */
export async function selectPilotList(sql: SqlExecutor): Promise<PilotListEntry[]> {
  const rows = await sql.query<{ person_id: string; added_at: Date }>(
    `select p.person_id, p.added_at from network.pilot_list p order by p.added_at, p.person_id`,
  );
  return rows.map((row) => ({ personId: row.person_id, addedAt: row.added_at }));
}

/**
 * Puts a founder on the pilot list, skipping a row that exists.
 *
 * @returns true when a row was written, false when the founder was already on the list.
 */
export async function insertPilotMember(
  sql: SqlExecutor,
  personId: string,
  addedAt: Date,
): Promise<boolean> {
  const rows = await sql.query<{ person_id: string }>(
    `insert into network.pilot_list (person_id, added_at)
     values ($1, $2)
     on conflict (person_id) do nothing
     returning person_id`,
    [personId, addedAt.toISOString()],
  );
  return rows.length > 0;
}

/**
 * Puts several founders on the pilot list in one statement, skipping the ones already on it.
 *
 * @returns the ids a row was written for.
 */
export async function insertPilotMembers(
  sql: SqlExecutor,
  personIds: readonly string[],
  addedAt: Date,
): Promise<string[]> {
  if (personIds.length === 0) return [];
  const rows = await sql.query<{ person_id: string }>(
    `insert into network.pilot_list (person_id, added_at)
     select launch.person_id, $2::timestamptz
     from unnest($1::uuid[]) as launch (person_id)
     on conflict (person_id) do nothing
     returning person_id`,
    [personIds, addedAt.toISOString()],
  );
  return rows.map((row) => row.person_id);
}

/**
 * Takes a founder off the pilot list. Nothing they posted is touched.
 *
 * @returns true when a row was removed, false when the founder was not on the list (or the row
 *   rule hides it from the caller).
 */
export async function deletePilotMember(sql: SqlExecutor, personId: string): Promise<boolean> {
  const rows = await sql.query<{ person_id: string }>(
    `delete from network.pilot_list p where p.person_id = $1 returning p.person_id`,
    [personId],
  );
  return rows.length > 0;
}
