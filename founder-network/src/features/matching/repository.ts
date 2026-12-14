/**
 * SQL for matching, and the mapping from rows to its domain types (F7; `network.asks`,
 * `docs/database.md`, sections 5 to 7).
 *
 * This feature is the only writer of `network.asks`. Everything here but the helper's own answer
 * runs as the service (the weekly job, and the token-verified "Not this time" link), so these
 * queries read `network.blockers` itself: the rule needs the asker's company and the posting
 * time, which the shared row deliberately does not carry. Nothing read here but ids, topic ids,
 * closed-set words and dates ever leaves this feature (privacy rules 2 and 6).
 *
 * It is also the only writer of `network.staff_ask_requests` (E14; migration 0021): the founder
 * Volta staff named to be asked about a blocker. The last part of this file is the staff side of
 * it, run as the signed-in member of staff, so the row rules and the database's own checks
 * decide who may name whom.
 *
 * Every business date is a parameter from the caller's clock; no statement uses SQL `now()`.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';
import type { BeenThereSource } from '@/features/board';

import type {
  AskAnswer,
  AskPickedBy,
  MatchingBeenThere,
  MatchingBlocker,
  PastAsk,
  PlannedAsk,
  StaffAskCandidate,
  StaffAskRequest,
  StaffPickNotSentReason,
} from './types';

/** A `timestamptz` as a driver hands it over: PGlite gives a `Date`, some drivers give text. */
type TimestampValue = Date | string;

function toDate(value: TimestampValue): Date {
  return new Date(value);
}

function toAskAnswer(word: string): AskAnswer {
  if (word === 'none' || word === 'can_help' || word === 'not_this_time') return word;
  // `asks_answer_is_known` allows only these three, so anything else is a schema that moved on.
  throw new Error('network.asks holds an answer this code does not know.');
}

function toBeenThereSource(word: string): BeenThereSource {
  if (word === 'solved' || word === 'replied' || word === 'tapped') return word;
  // `been_there_source_is_known` allows only these three.
  throw new Error('network.been_there holds a source this code does not know.');
}

function toAskPickedBy(word: string): AskPickedBy {
  if (word === 'rule' || word === 'staff') return word;
  // `asks_picked_by_is_known` allows only these two.
  throw new Error('network.asks holds a picker this code does not know.');
}

/** The closed set of `staff_ask_requests.last_not_sent_reason`, as a look-up for the mapper. */
const NOT_SENT_REASONS: ReadonlySet<string> = new Set<StaffPickNotSentReason>([
  'blocker_not_asking',
  'not_a_founder',
  'same_company',
  'not_on_pilot_list',
  'already_asked',
  'asks_switched_off',
  'had_this_weeks_email',
  'monthly_cap_reached',
  'weekly_cap_reached',
]);

function toNotSentReason(word: string): StaffPickNotSentReason {
  // The set holds exactly the union's words, so a word in it is one of them: a row mapper's cast.
  if (NOT_SENT_REASONS.has(word)) return word as StaffPickNotSentReason;
  // `staff_ask_requests_not_sent_reason_is_known` allows only these nine.
  throw new Error('network.staff_ask_requests holds a reason this code does not know.');
}

// The fragment below is a constant of this file, never input: every value a caller supplies is
// passed as a parameter.

/** E9: an ask is only ever about a blocker that is open and shared, with or without a name. */
const BLOCKER_IS_OPEN_AND_SHARED = `b.status = 'open' and b.sharing_choice <> 'volta_only'`;

// ---------------------------------------------------------------------------------------------
// What the weekly run reads
// ---------------------------------------------------------------------------------------------

interface WaitingBlockerRow {
  blocker_id: string;
  company_id: string;
  topic_id: string;
  is_topic_not_sure: boolean;
  posted_at: TimestampValue;
  has_help: boolean;
}

/**
 * Reads every blocker the rule may send asks for: open, shared with or without a name (E9), and
 * posted by a founder who still has the network (I3: the job works for nobody else). Oldest
 * first.
 *
 * `hasHelp` is true once the blocker has a reply or a call offer (it has been taken up).
 */
export async function selectOpenSharedBlockers(sql: SqlExecutor): Promise<MatchingBlocker[]> {
  const rows = await sql.query<WaitingBlockerRow>(
    `select b.id as blocker_id, b.company_id, b.topic_id,
            (b.topic_certainty = 'not_sure') as is_topic_not_sure,
            b.posted_at,
            (exists (select 1 from network.replies r where r.blocker_id = b.id)
             or exists (select 1 from network.call_offers c where c.blocker_id = b.id)) as has_help
     from network.blockers b
     where ${BLOCKER_IS_OPEN_AND_SHARED}
       and network.person_has_network(b.founder_id)
     order by b.posted_at, b.id`,
  );
  return rows.map((row) => ({
    blockerId: row.blocker_id,
    companyId: row.company_id,
    topicId: row.topic_id,
    isTopicNotSure: row.is_topic_not_sure,
    postedAt: toDate(row.posted_at),
    hasHelp: row.has_help,
  }));
}

interface BeenThereRow {
  person_id: string;
  topic_id: string;
  source: string;
  happened_at: TimestampValue;
}

function toBeenThere(row: BeenThereRow): MatchingBeenThere {
  return {
    personId: row.person_id,
    topicId: row.topic_id,
    source: toBeenThereSource(row.source),
    happenedAt: toDate(row.happened_at),
  };
}

/** Reads every been-there record of every founder: the whole pool the rule picks from. */
export async function selectAllBeenThere(sql: SqlExecutor): Promise<MatchingBeenThere[]> {
  const rows = await sql.query<BeenThereRow>(
    `select t.person_id, t.topic_id, t.source, t.happened_at
     from network.been_there t
     order by t.person_id, t.topic_id, t.source`,
  );
  return rows.map(toBeenThere);
}

/** Reads the been-there records of the given founders, in one statement. */
export async function selectBeenThereOfPeople(
  sql: SqlExecutor,
  personIds: readonly string[],
): Promise<MatchingBeenThere[]> {
  if (personIds.length === 0) return [];
  const rows = await sql.query<BeenThereRow>(
    `select t.person_id, t.topic_id, t.source, t.happened_at
     from network.been_there t
     where t.person_id = any($1::uuid[])
     order by t.person_id, t.topic_id, t.source`,
    [personIds],
  );
  return rows.map(toBeenThere);
}

/** What the weekly run needs to know about one possible helper, beyond their records. */
export interface HelperFacts {
  readonly personId: string;
  /** I3: `network.person_has_network`, never the pilot list itself. */
  readonly hasNetwork: boolean;
  /** True when a digest was already claimed for them in the given week (`digests_sent`). */
  readonly hadDigestThisWeek: boolean;
}

interface HelperFactsRow {
  person_id: string;
  has_network: boolean;
  had_digest_this_week: boolean;
}

/**
 * Reads, for each given founder, whether they have the network (I3) and whether this week's
 * digest already went to them. One statement for all of them.
 *
 * @param week the ISO week (UTC) of the run, for example `2026-W47`.
 */
export async function selectHelperFacts(
  sql: SqlExecutor,
  personIds: readonly string[],
  week: string,
): Promise<HelperFacts[]> {
  if (personIds.length === 0) return [];
  const rows = await sql.query<HelperFactsRow>(
    `select p.person_id,
            network.person_has_network(p.person_id) as has_network,
            exists (
              select 1 from network.digests_sent d
              where d.person_id = p.person_id and d.week = $2
            ) as had_digest_this_week
     from unnest($1::uuid[]) as p (person_id)`,
    [personIds, week],
  );
  return rows.map((row) => ({
    personId: row.person_id,
    hasNetwork: row.has_network,
    hadDigestThisWeek: row.had_digest_this_week,
  }));
}

interface PastAskRow {
  /** Null for an ask whose blocker was deleted: the ask is kept for the helper's cap. */
  blocker_id: string | null;
  helper_id: string;
  asked_at: TimestampValue;
  week: string;
  answer: string;
}

/**
 * Reads every ask ever sent about the given blockers or to the given helpers, in any week and any
 * month: what the rule needs for "asked about this blocker before" (E4), the two asks a blocker
 * gets in a calendar month (E4; Laura 20 Nov, L3), the cap of 2 a month per helper (E2), "asked
 * longest ago" (E5) and "already had its ask this week".
 *
 * An ask whose blocker was deleted is still returned for its helper, with no blocker
 * (migration 0024): a take-down must not give a helper room for a third ask in the month.
 */
export async function selectPastAsks(
  sql: SqlExecutor,
  blockerIds: readonly string[],
  helperIds: readonly string[],
): Promise<PastAsk[]> {
  if (blockerIds.length === 0 && helperIds.length === 0) return [];
  const rows = await sql.query<PastAskRow>(
    `select a.blocker_id, a.helper_id, a.asked_at, a.week, a.answer
     from network.asks a
     where a.blocker_id = any($1::uuid[]) or a.helper_id = any($2::uuid[])
     order by a.asked_at, a.id`,
    [blockerIds, helperIds],
  );
  return rows.map((row) => ({
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    askedAt: toDate(row.asked_at),
    week: row.week,
    answer: toAskAnswer(row.answer),
  }));
}

/** One name Volta staff left waiting on a blocker (E14), before the facts of the run are added. */
export interface WaitingStaffPick {
  readonly blockerId: string;
  /** The founder staff named. */
  readonly helperId: string;
  readonly requestedAt: Date;
}

interface WaitingStaffPickRow {
  blocker_id: string;
  helper_id: string;
  requested_at: TimestampValue;
}

/**
 * Reads every name that is waiting to be asked (E14), the earliest named first. A name waits on
 * an open, shared blocker only: the database refuses any other, and drops a waiting name when its
 * blocker closes (migration 0021).
 */
export async function selectWaitingStaffPicks(sql: SqlExecutor): Promise<WaitingStaffPick[]> {
  const rows = await sql.query<WaitingStaffPickRow>(
    `select q.blocker_id, q.helper_id, q.requested_at
     from network.staff_ask_requests q
     where q.state = 'waiting'
     order by q.requested_at, q.blocker_id`,
  );
  return rows.map((row) => ({
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    requestedAt: toDate(row.requested_at),
  }));
}

// ---------------------------------------------------------------------------------------------
// What the weekly run writes
// ---------------------------------------------------------------------------------------------

/** One ask to save: the pair the rule or Volta staff decided on, and which of the two it was. */
export interface AskToSave extends Pick<PlannedAsk, 'blockerId' | 'helperId'> {
  /** E14: `staff` for the founder staff named for the blocker, `rule` for the automatic match. */
  readonly pickedBy: AskPickedBy;
}

/** One ask that was saved: the pair the database kept. */
export interface SavedAsk {
  readonly blockerId: string;
  readonly helperId: string;
}

interface SavedAskRow {
  blocker_id: string;
  helper_id: string;
}

/**
 * Saves the asks of one run, in one statement.
 *
 * Three things can make a planned ask not be saved, and none is an error:
 * - The blocker closed, or stopped being shared, between the plan and the save. Only blockers
 *   that are still open and shared are kept, and those rows are locked until the transaction
 *   ends, so the database's own check (`ask_needs_an_open_shared_blocker`) cannot fail the run
 *   for a blocker that closes at that very moment. The lock is the one the count trigger takes
 *   on the same row a moment later (`for no key update`), taken first: two runs that overlap
 *   (CONTRACTS.md, position 22) then wait for each other, where a shared lock would let both in
 *   and stop them at the count.
 * - The helper was already asked about the blocker (`asks_one_per_blocker_and_helper`, E4): a
 *   second run of the same plan saves nothing.
 * - E14: the name on the blocker changed between the plan and the save. An ask picked by staff
 *   is kept only while that founder is still the name waiting on that blocker (staff may have
 *   cleared or replaced it, or another run may have sent it), and an ask picked by the rule is
 *   kept only while NO name is waiting on its blocker (staff may have named someone since). The
 *   waiting names are locked until the transaction ends, so the database's own two checks
 *   (`staff_ask_needs_a_waiting_request`, `ask_waits_for_the_staff_pick`) cannot fail the run.
 *   The names are read from the blockers already locked, so the locks are always taken in the
 *   order a close takes them: the blocker first, then its name.
 *
 * Each saved ask adds one to `blockers.asks_sent_count` by a trigger: the database keeps the
 * asker's count (E11). Saving an ask picked by staff marks its name as sent, by a trigger too.
 *
 * @param week the ISO week (UTC) of the run (E3).
 * @param askedAt the time of the run, from the caller's clock.
 * @returns the asks that were actually saved.
 */
export async function insertAsks(
  sql: SqlExecutor,
  asks: readonly AskToSave[],
  week: string,
  askedAt: Date,
): Promise<SavedAsk[]> {
  if (asks.length === 0) return [];
  const planned = asks.map((ask) => ({
    blocker_id: ask.blockerId,
    helper_id: ask.helperId,
    picked_by: ask.pickedBy,
  }));
  const rows = await sql.query<SavedAskRow>(
    `with planned as (
       select p.blocker_id, p.helper_id, p.picked_by
       from jsonb_to_recordset($1::jsonb) as p (blocker_id uuid, helper_id uuid, picked_by text)
     ),
     still_waiting as (
       select b.id
       from network.blockers b
       where b.id in (select planned.blocker_id from planned)
         and ${BLOCKER_IS_OPEN_AND_SHARED}
       for no key update of b
     ),
     named as (
       select q.blocker_id, q.helper_id
       from network.staff_ask_requests q
       where q.state = 'waiting'
         and q.blocker_id in (select still_waiting.id from still_waiting)
       for update of q
     )
     insert into network.asks (blocker_id, helper_id, week, asked_at, picked_by)
     select planned.blocker_id, planned.helper_id, $2::text, $3::timestamptz, planned.picked_by
     from planned
     join still_waiting on still_waiting.id = planned.blocker_id
     left join named on named.blocker_id = planned.blocker_id
     where case planned.picked_by
             when 'staff' then named.helper_id = planned.helper_id
             else named.blocker_id is null
           end
     on conflict on constraint asks_one_per_blocker_and_helper do nothing
     returning blocker_id, helper_id`,
    [JSON.stringify(planned), week, askedAt.toISOString()],
  );
  return rows.map((row) => ({ blockerId: row.blocker_id, helperId: row.helper_id }));
}

/** One name the run could not ask, with why. */
export interface StaffPickNotSent {
  readonly blockerId: string;
  readonly helperId: string;
  readonly reason: StaffPickNotSentReason;
}

/**
 * Records, on each name that could not be asked in this run, why and when (E14), in one
 * statement. The blocker's page shows it to Volta staff.
 *
 * Only a name that is still waiting, and still names that founder, is written to: a name staff
 * cleared or replaced since the plan was made is left alone. The name keeps waiting.
 *
 * @param at the time of the run, from the caller's clock.
 */
export async function updateStaffPicksNotSent(
  sql: SqlExecutor,
  notSent: readonly StaffPickNotSent[],
  at: Date,
): Promise<void> {
  if (notSent.length === 0) return;
  const payload = notSent.map((each) => ({
    blocker_id: each.blockerId,
    helper_id: each.helperId,
    reason: each.reason,
  }));
  await sql.query(
    `update network.staff_ask_requests q
     set last_not_sent_reason = n.reason, last_not_sent_at = $2::timestamptz
     from jsonb_to_recordset($1::jsonb) as n (blocker_id uuid, helper_id uuid, reason text)
     where q.blocker_id = n.blocker_id
       and q.helper_id = n.helper_id
       and q.state = 'waiting'`,
    [JSON.stringify(payload), at.toISOString()],
  );
}

// ---------------------------------------------------------------------------------------------
// The asks that belong in one week's emails, for the digest
// ---------------------------------------------------------------------------------------------

/** One unanswered ask that belongs in a week's emails, with the topic of its blocker. */
export interface AskDue {
  readonly askId: string;
  readonly blockerId: string;
  readonly helperId: string;
  readonly askedAt: Date;
  /** The blocker's specific topic, for working out why this helper was asked. */
  readonly topicId: string;
  /** E14: whether the rule or Volta staff picked this helper. */
  readonly pickedBy: AskPickedBy;
}

interface AskDueRow {
  ask_id: string;
  blocker_id: string;
  helper_id: string;
  asked_at: TimestampValue;
  topic_id: string;
  picked_by: string;
}

/**
 * Reads the asks that still belong in an email of the given week: unanswered, on a blocker that
 * is still open and shared, and either
 * - saved in that week (so a second run of the week still delivers them: spec 07 A4.5), or
 * - saved in an earlier week and never delivered: its helper has had no weekly email in the
 *   ask's own week or any week since (`network.digests_sent`). The digest removes a founder's
 *   row when the hand-over fails, so "no row since" means the email that should have carried the
 *   ask never left. Without this the ask would count as sent and never be told: the rule does
 *   not ask the same founder about the same blocker again (E4).
 *
 * A week is compared as text: `YYYY-Www` with two digits (`asks_week_format`,
 * `digests_sent_week_format`) sorts in the order of the calendar.
 *
 * Grouped by helper, oldest blocker first.
 */
export async function selectUnansweredAsksDue(sql: SqlExecutor, week: string): Promise<AskDue[]> {
  const rows = await sql.query<AskDueRow>(
    `select a.id as ask_id, a.blocker_id, a.helper_id, a.asked_at, b.topic_id, a.picked_by
     from network.asks a
     join network.blockers b on b.id = a.blocker_id
     where a.answer = 'none'
       and ${BLOCKER_IS_OPEN_AND_SHARED}
       and (
         a.week = $1
         or (
           a.week < $1
           and not exists (
             select 1 from network.digests_sent d
             where d.person_id = a.helper_id and d.week >= a.week
           )
         )
       )
     order by a.helper_id, b.posted_at, a.id`,
    [week],
  );
  return rows.map((row) => ({
    askId: row.ask_id,
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    askedAt: toDate(row.asked_at),
    topicId: row.topic_id,
    pickedBy: toAskPickedBy(row.picked_by),
  }));
}

// ---------------------------------------------------------------------------------------------
// A helper's answer
// ---------------------------------------------------------------------------------------------

/** One ask as the "Not this time" link's Confirm page and its Confirm button need it. */
export interface AskForLink {
  readonly askId: string;
  readonly blockerId: string;
  readonly answer: AskAnswer;
  /** False once the blocker has closed: the link then no longer acts (H3). */
  readonly isBlockerOpen: boolean;
}

interface AskForLinkRow {
  ask_id: string;
  blocker_id: string;
  answer: string;
  is_blocker_open: boolean;
}

/**
 * Reads one ask by its id, only if it belongs to the given helper. Changes nothing.
 *
 * @returns null when there is no such ask for that helper.
 */
export async function selectAskOfHelper(
  sql: SqlExecutor,
  askId: string,
  helperId: string,
): Promise<AskForLink | null> {
  const rows = await sql.query<AskForLinkRow>(
    `select a.id as ask_id, a.blocker_id, a.answer, (${BLOCKER_IS_OPEN_AND_SHARED}) as is_blocker_open
     from network.asks a
     join network.blockers b on b.id = a.blocker_id
     where a.id = $1 and a.helper_id = $2`,
    [askId, helperId],
  );
  const [row] = rows;
  if (row === undefined) return null;
  return {
    askId: row.ask_id,
    blockerId: row.blocker_id,
    answer: toAskAnswer(row.answer),
    isBlockerOpen: row.is_blocker_open,
  };
}

/** An answer to save on the one ask a helper has about a blocker. */
export interface AskAnswerToSave {
  readonly blockerId: string;
  readonly helperId: string;
  readonly answer: Exclude<AskAnswer, 'none'>;
  /** From the caller's clock. The database keeps the first time when the answer is a repeat. */
  readonly answeredAt: Date;
}

/**
 * Saves a helper's answer on their ask about one blocker (a helper has at most one: E4).
 *
 * Run as the person, the row rule lets it touch only their own ask. The database keeps the rules
 * of an answer: a repeat keeps its first time, "Not this time" may become "I can help", and
 * anything else raises `ask_already_answered`, which the caller translates.
 *
 * @returns the answer now on record, or null when that helper has no ask about that blocker (or
 *   the row rule hides it: `docs/database.md`, section 7, last paragraph).
 */
export async function updateAskAnswer(
  sql: SqlExecutor,
  toSave: AskAnswerToSave,
): Promise<AskAnswer | null> {
  const rows = await sql.query<{ answer: string }>(
    `update network.asks
     set answer = $1, answered_at = $2::timestamptz
     where blocker_id = $3 and helper_id = $4
     returning answer`,
    [toSave.answer, toSave.answeredAt.toISOString(), toSave.blockerId, toSave.helperId],
  );
  const [row] = rows;
  return row === undefined ? null : toAskAnswer(row.answer);
}

// ---------------------------------------------------------------------------------------------
// Volta staff name whom to ask about a blocker (E14), as the signed-in member of staff
// ---------------------------------------------------------------------------------------------

interface StaffAskRequestRow {
  blocker_id: string;
  helper_id: string;
  requested_by_person_id: string;
  requested_at: TimestampValue;
  state: string;
  sent_at: TimestampValue | null;
  last_not_sent_reason: string | null;
  last_not_sent_at: TimestampValue | null;
}

function toStaffAskRequest(row: StaffAskRequestRow): StaffAskRequest {
  const facts = {
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    requestedByPersonId: row.requested_by_person_id,
    requestedAt: toDate(row.requested_at),
  };
  if (row.state === 'sent' && row.sent_at !== null) {
    return { ...facts, state: 'sent', sentAt: toDate(row.sent_at) };
  }
  if (row.state === 'waiting') {
    const lastNotSent =
      row.last_not_sent_reason === null || row.last_not_sent_at === null
        ? null
        : { reason: toNotSentReason(row.last_not_sent_reason), at: toDate(row.last_not_sent_at) };
    return { ...facts, state: 'waiting', lastNotSent };
  }
  // The check constraints allow only these two shapes.
  throw new Error('network.staff_ask_requests holds a state this code does not know.');
}

/**
 * Reads the name on one blocker, waiting or sent. The row rule shows the table to Volta staff
 * only, so for anyone else this is always null.
 *
 * @returns null when the blocker has no name (or the caller may not read it).
 */
export async function selectStaffAskRequest(
  sql: SqlExecutor,
  blockerId: string,
): Promise<StaffAskRequest | null> {
  const rows = await sql.query<StaffAskRequestRow>(
    `select q.blocker_id, q.helper_id, q.requested_by_person_id, q.requested_at, q.state,
            q.sent_at, q.last_not_sent_reason, q.last_not_sent_at
     from network.staff_ask_requests q
     where q.blocker_id = $1`,
    [blockerId],
  );
  const [row] = rows;
  return row === undefined ? null : toStaffAskRequest(row);
}

/** A name to save: who is named for which blocker, by whom and when. */
export interface StaffAskRequestToSave {
  readonly blockerId: string;
  readonly helperId: string;
  /** The signed-in member of staff. The database refuses any other id. */
  readonly requestedByPersonId: string;
  /** From the caller's clock. */
  readonly requestedAt: Date;
}

/**
 * Names a founder for a blocker: one insert, which the database checks (migration 0021). Who may
 * name, which blocker can have a name and who can be named are its rules, not this file's.
 *
 * @param sql a transaction opened as the signed-in person.
 * @throws the database's refusal, for the service to translate (`docs/database.md`, section 9):
 *   `42501`, `staff_ask_needs_an_open_shared_blocker`, `staff_ask_helper_not_a_founder`,
 *   `staff_ask_helper_is_own_company`, `staff_ask_helper_has_no_network`,
 *   `staff_ask_helper_already_asked`, `staff_ask_requests_one_per_blocker`.
 */
export async function insertStaffAskRequest(
  sql: SqlExecutor,
  toSave: StaffAskRequestToSave,
): Promise<void> {
  await sql.query(
    `insert into network.staff_ask_requests
       (blocker_id, helper_id, requested_by_person_id, requested_at)
     values ($1, $2, $3, $4::timestamptz)`,
    [
      toSave.blockerId,
      toSave.helperId,
      toSave.requestedByPersonId,
      toSave.requestedAt.toISOString(),
    ],
  );
}

/**
 * Removes the name on a blocker. Staff have no update on the table: a name is replaced by
 * removing it and naming another, in one transaction.
 *
 * @param onlyWhileWaiting true for "Clear" (a name that was sent stays as the record of who was
 *   asked); false when another founder is about to be named in its place.
 * @returns true when a row was removed, false when there was none (or the row rule hides it).
 */
export async function deleteStaffAskRequest(
  sql: SqlExecutor,
  blockerId: string,
  onlyWhileWaiting: boolean,
): Promise<boolean> {
  const rows = await sql.query<{ blocker_id: string }>(
    `delete from network.staff_ask_requests q
     where q.blocker_id = $1 and (not $2::boolean or q.state = 'waiting')
     returning q.blocker_id`,
    [blockerId, onlyWhileWaiting],
  );
  return rows.length > 0;
}

/**
 * Reads who can be named for a blocker, from the database's one definition of it
 * (`network.staff_ask_candidates`): ids only, and nothing for anyone who is not Volta staff.
 */
export async function selectStaffAskCandidates(
  sql: SqlExecutor,
  blockerId: string,
): Promise<StaffAskCandidate[]> {
  const rows = await sql.query<{ person_id: string; company_id: string }>(
    `select c.person_id, c.company_id
     from network.staff_ask_candidates($1::uuid) c
     order by c.company_id, c.person_id`,
    [blockerId],
  );
  return rows.map((row) => ({ personId: row.person_id, companyId: row.company_id }));
}
