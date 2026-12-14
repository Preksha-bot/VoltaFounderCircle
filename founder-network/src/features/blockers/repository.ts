/**
 * SQL for the blockers feature, and the mapping from rows to plain records (`network.blockers`,
 * `network.blocker_status_log`, `network.outcomes`, `network.topics`, the three save functions
 * of `supabase/migrations/0011_save_functions.sql`, and the three functions of
 * `0020_blocker_removal_and_staff_close.sql`).
 *
 * What this file never does:
 * - It never updates or deletes a blocker with a statement of its own: nobody has those rights,
 *   and the lock (B12; privacy rule 3) holds for everyone. The only writes are the three save
 *   functions and, since 11 Dec, the three database functions that take a blocker down (B18),
 *   close one for Volta staff (I5) and delete "No longer a priority" blockers 6 months after
 *   they closed (B19).
 * - It never names `network.replies`, `reply_texts`, `call_offers` or `call_offer_details` (B13;
 *   privacy rule 4): what happened on a blocker comes from the help feature, as facts.
 * - It never reads another company's blocker for a signed-in founder. Every founder-facing
 *   statement says `company_id = network.my_company_id()` as well as relying on the row rule, so
 *   it returns nothing for a coach or staff, who can read every company's blockers (B14).
 *
 * Every value a caller supplies is a parameter. Business dates are passed in as ISO strings from
 * `ctx.clock.now()` and never taken from SQL `now()`.
 */

import 'server-only';

import type { TopicRef } from '@/features/board';
import type { Anonymity, TopicCertainty, TopicSetBy } from '@/features/tidy';
import type { SqlExecutor } from '@/db/types';

import type { BlockerStatus, ClosedBy, FinalStatus, SharingChoice, StatusTap } from './types';
import { FINAL_STATUSES, SHARING_CHOICES } from './words';

// ---------------------------------------------------------------------------------------------
// Records: what the statements give back
// ---------------------------------------------------------------------------------------------

/** One open blocker of the caller's company, with what its screens need. */
export interface OpenBlockerRecord {
  readonly blockerId: string;
  /** The founder who posted it. */
  readonly founderId: string;
  readonly headline: string;
  readonly topic: TopicRef;
  readonly sharingChoice: SharingChoice;
  readonly asksSentCount: number;
  readonly postedAt: Date;
  /** The monthly update it was written in, or null when it was added during the month. */
  readonly updateMonth: string | null;
  /** The latest status tap of any kind, or null when it never had one. */
  readonly lastTappedAt: Date | null;
  /** True when it has a status tap carrying the month asked about. False when none was asked. */
  readonly hasTapForUpdate: boolean;
}

/** How a blocker ended, as stored, with the name of who helped. */
export interface OutcomeRecord {
  readonly finalStatus: FinalStatus;
  readonly closedAt: Date;
  readonly helpedByName: string | null;
  readonly whatHelped: string | null;
  readonly isWhatHelpedShared: boolean;
  /** I5: who gave the final status (`outcomes.closed_by_role`). */
  readonly closedBy: ClosedBy;
}

/** One blocker of the caller's company, open or closed, as its own page needs it. */
export interface BlockerRecord {
  readonly blockerId: string;
  readonly headline: string;
  readonly wording: string;
  readonly wouldHelp: string | null;
  readonly topic: TopicRef;
  readonly sharingChoice: SharingChoice;
  readonly status: BlockerStatus;
  readonly asksSentCount: number;
  readonly postedAt: Date;
  /** Null exactly while the blocker is open. */
  readonly outcome: OutcomeRecord | null;
}

/** One open blocker of any company, for the weekly job. */
export interface OpenBlockerForJobRecord {
  readonly blockerId: string;
  readonly founderId: string;
  readonly headline: string;
  readonly postedAt: Date;
  readonly lastTappedAt: Date | null;
}

/** A blocker's headline and who posted it, for the weekly job. */
export interface BlockerHeadlineRecord {
  readonly blockerId: string;
  readonly founderId: string;
  readonly headline: string;
  readonly isOpen: boolean;
}

/** What a save function reports for one new blocker (`docs/database.md`, section 7). */
export interface SavedBlockerRecord {
  readonly blockerId: string;
  /** False when that id was already saved: nothing was written again (spec 08 S9). */
  readonly wasInserted: boolean;
  readonly topicId: string;
  readonly topicWasAdded: boolean;
}

/** What `network.submit_update_with_blockers` reports. */
export interface SubmittedUpdateRecord {
  readonly savedBlockers: readonly SavedBlockerRecord[];
  readonly statusTapsApplied: number;
  readonly updateWasRecorded: boolean;
}

// ---------------------------------------------------------------------------------------------
// Payloads: what the save functions take (`docs/database.md`, section 7)
// ---------------------------------------------------------------------------------------------

/** A new blocker as the database's save functions take it. Exactly one of the two topic keys. */
export interface NewBlockerPayload {
  readonly id: string;
  readonly original_text: string;
  readonly headline: string;
  readonly wording: string;
  readonly removed_items: readonly string[];
  readonly would_help: string | null;
  readonly topic_id?: string;
  readonly new_topic?: {
    readonly broad_name: string;
    readonly specific_name: string;
    readonly example: string | null;
  };
  readonly topic_set_by: TopicSetBy;
  readonly topic_certainty: TopicCertainty;
  readonly anonymity: Anonymity;
  readonly is_personal: boolean;
  readonly sharing_choice: SharingChoice;
}

/** A status tap as the database's save functions take it. */
export interface StatusTapPayload {
  readonly blocker_id: string;
  readonly status: StatusTap;
  readonly tap_id: string;
  readonly outcome: {
    readonly helped_by_person_id: string | null;
    readonly what_helped: string | null;
    readonly share_what_helped: boolean;
  } | null;
}

// ---------------------------------------------------------------------------------------------
// Row mappers. A check constraint allows only the words below, so anything else is a schema that
// has moved on: a bug, not something a person can cause.
// ---------------------------------------------------------------------------------------------

function toSharingChoice(value: string): SharingChoice {
  const choice = SHARING_CHOICES.find((candidate) => candidate === value);
  if (choice === undefined) {
    throw new Error('network.blockers holds a sharing choice this code does not know.');
  }
  return choice;
}

function toFinalStatus(value: string): FinalStatus {
  const status = FINAL_STATUSES.find((candidate) => candidate === value);
  if (status === undefined)
    throw new Error('The database holds a final status this code does not know.');
  return status;
}

function toBlockerStatus(value: string): BlockerStatus {
  return value === 'open' ? 'open' : toFinalStatus(value);
}

function toClosedBy(value: string | null): ClosedBy {
  if (value === 'founder' || value === 'staff') return value;
  throw new Error('network.outcomes holds a closing role this code does not know.');
}

interface TopicColumns {
  topic_id: string;
  broad_name: string;
  specific_name: string;
}

function toTopicRef(row: TopicColumns): TopicRef {
  return { id: row.topic_id, broadName: row.broad_name, specificName: row.specific_name };
}

// ---------------------------------------------------------------------------------------------
// Reads, as the signed-in founder
// ---------------------------------------------------------------------------------------------

interface OpenBlockerRow extends TopicColumns {
  id: string;
  founder_id: string;
  headline: string;
  sharing_choice: string;
  asks_sent_count: number;
  posted_at: Date;
  update_month: string | null;
  last_tapped_at: Date | null;
  has_tap_for_update: boolean;
}

/**
 * Reads the open blockers of the caller's company, oldest first (B14).
 *
 * @param updateMonth the monthly update being written (`YYYY-MM`), to learn which blockers
 *   already carry a status tap for it; null when no update is involved.
 */
export async function selectOpenBlockers(
  sql: SqlExecutor,
  updateMonth: string | null,
): Promise<OpenBlockerRecord[]> {
  const rows = await sql.query<OpenBlockerRow>(
    `select b.id, b.founder_id, b.headline, b.sharing_choice, b.asks_sent_count, b.posted_at,
            b.update_month, t.id as topic_id, t.broad_name, t.specific_name,
            (select max(l.tapped_at) from network.blocker_status_log l
              where l.blocker_id = b.id) as last_tapped_at,
            exists (select 1 from network.blocker_status_log l
                     where l.blocker_id = b.id and l.update_month = $1) as has_tap_for_update
     from network.blockers b
     join network.topics t on t.id = b.topic_id
     where b.company_id = (select network.my_company_id()) and b.status = 'open'
     order by b.posted_at, b.id`,
    [updateMonth],
  );
  return rows.map((row) => ({
    blockerId: row.id,
    founderId: row.founder_id,
    headline: row.headline,
    topic: toTopicRef(row),
    sharingChoice: toSharingChoice(row.sharing_choice),
    asksSentCount: row.asks_sent_count,
    postedAt: row.posted_at,
    updateMonth: row.update_month,
    lastTappedAt: row.last_tapped_at,
    hasTapForUpdate: row.has_tap_for_update,
  }));
}

/** B10: counts the open blockers of the caller's company, Only Volta ones included. */
export async function countOpenBlockers(sql: SqlExecutor): Promise<number> {
  const rows = await sql.query<{ open_count: number }>(
    `select count(*)::integer as open_count
     from network.blockers b
     where b.company_id = (select network.my_company_id()) and b.status = 'open'`,
  );
  return rows[0]?.open_count ?? 0;
}

/**
 * Says which of the given ids are open blockers of the caller's company. Used to count only
 * real closings towards a freed slot (B10).
 */
export async function selectOpenBlockerIdsAmong(
  sql: SqlExecutor,
  blockerIds: readonly string[],
): Promise<string[]> {
  if (blockerIds.length === 0) return [];
  const rows = await sql.query<{ id: string }>(
    `select b.id
     from network.blockers b
     where b.company_id = (select network.my_company_id()) and b.status = 'open'
       and b.id = any($1::uuid[])`,
    [blockerIds],
  );
  return rows.map((row) => row.id);
}

/**
 * Says which of the given ids are already blockers of the caller's company, open or closed: the
 * cards of a second press, which the save skips and the cap does not count (spec 08 S9).
 */
export async function selectSavedBlockerIdsAmong(
  sql: SqlExecutor,
  blockerIds: readonly string[],
): Promise<string[]> {
  if (blockerIds.length === 0) return [];
  const rows = await sql.query<{ id: string }>(
    `select b.id
     from network.blockers b
     where b.company_id = (select network.my_company_id()) and b.id = any($1::uuid[])`,
    [blockerIds],
  );
  return rows.map((row) => row.id);
}

interface BlockerRow extends TopicColumns {
  id: string;
  headline: string;
  wording: string;
  would_help: string | null;
  sharing_choice: string;
  status: string;
  asks_sent_count: number;
  posted_at: Date;
  final_status: string | null;
  closed_at: Date | null;
  what_helped: string | null;
  is_shared: boolean | null;
  closed_by_role: string | null;
  helped_by_name: string | null;
}

/**
 * The columns of a `BlockerRecord`. A constant of this file, never input. The original text is
 * deliberately not among them: a screen shows the blocker as posted (spec 01 G-13).
 */
const BLOCKER_COLUMNS = `b.id, b.headline, b.wording, b.would_help, b.sharing_choice, b.status,
                         b.asks_sent_count, b.posted_at,
                         t.id as topic_id, t.broad_name, t.specific_name,
                         o.final_status, o.closed_at, o.what_helped, o.is_shared,
                         o.closed_by_role, p.full_name as helped_by_name`;

/** The tables behind `BLOCKER_COLUMNS`. Who helped is named through the connection view (C2). */
const BLOCKER_TABLES = `network.blockers b
                        join network.topics t on t.id = b.topic_id
                        left join network.outcomes o on o.blocker_id = b.id
                        left join network.company_people p on p.person_id = o.helped_by_person_id`;

function toOutcomeRecord(row: BlockerRow): OutcomeRecord | null {
  if (row.final_status === null || row.closed_at === null) return null;
  return {
    finalStatus: toFinalStatus(row.final_status),
    closedAt: row.closed_at,
    helpedByName: row.helped_by_name,
    whatHelped: row.what_helped,
    isWhatHelpedShared: row.is_shared === true && row.what_helped !== null,
    closedBy: toClosedBy(row.closed_by_role),
  };
}

function toBlockerRecord(row: BlockerRow): BlockerRecord {
  return {
    blockerId: row.id,
    headline: row.headline,
    wording: row.wording,
    wouldHelp: row.would_help,
    topic: toTopicRef(row),
    sharingChoice: toSharingChoice(row.sharing_choice),
    status: toBlockerStatus(row.status),
    asksSentCount: row.asks_sent_count,
    postedAt: row.posted_at,
    outcome: toOutcomeRecord(row),
  };
}

/** Reads one blocker of the caller's company, open or closed, or null (spec 01 P-3). */
export async function selectBlockerById(
  sql: SqlExecutor,
  blockerId: string,
): Promise<BlockerRecord | null> {
  const rows = await sql.query<BlockerRow>(
    `select ${BLOCKER_COLUMNS}
     from ${BLOCKER_TABLES}
     where b.id = $1 and b.company_id = (select network.my_company_id())`,
    [blockerId],
  );
  const [row] = rows;
  return row === undefined ? null : toBlockerRecord(row);
}

/**
 * Reads the ended blockers of the caller's company that closed at or after `closedSince`, most
 * recently closed first (spec 01 P-5; B19: the Past blockers page lists a blocker for 6 months
 * after it closed).
 *
 * @param closedSince the earliest close date listed, worked out by the service from its clock.
 */
export async function selectPastBlockers(
  sql: SqlExecutor,
  closedSince: Date,
): Promise<BlockerRecord[]> {
  const rows = await sql.query<BlockerRow>(
    `select ${BLOCKER_COLUMNS}
     from ${BLOCKER_TABLES}
     where b.company_id = (select network.my_company_id()) and b.status <> 'open'
       and b.closed_at >= $1::timestamptz
     order by b.closed_at desc, b.id`,
    [closedSince.toISOString()],
  );
  return rows.map(toBlockerRecord);
}

/** Reads the labels of several topics in one statement, active or not. */
export async function selectTopicRefs(
  sql: SqlExecutor,
  topicIds: readonly string[],
): Promise<TopicRef[]> {
  if (topicIds.length === 0) return [];
  const rows = await sql.query<TopicColumns>(
    `select t.id as topic_id, t.broad_name, t.specific_name
     from network.topics t
     where t.id = any($1::text[])`,
    [topicIds],
  );
  return rows.map(toTopicRef);
}

// ---------------------------------------------------------------------------------------------
// The three saves, as the signed-in founder
// ---------------------------------------------------------------------------------------------

interface SavedBlockerJson {
  blocker_id: string;
  was_inserted: boolean;
  topic_id: string;
  topic_was_added: boolean;
}

function toSavedBlockerRecord(saved: SavedBlockerJson): SavedBlockerRecord {
  return {
    blockerId: saved.blocker_id,
    wasInserted: saved.was_inserted,
    topicId: saved.topic_id,
    topicWasAdded: saved.topic_was_added,
  };
}

/** The one row a save function returns. Anything else is a broken database, not a person. */
function onlyRow<Row>(rows: readonly Row[], functionName: string): Row {
  const [row] = rows;
  if (row === undefined) throw new Error(`${functionName} returned no row.`);
  return row;
}

interface SubmittedUpdateJson {
  new_blockers: SavedBlockerJson[];
  status_taps_applied: number;
  update_was_recorded: boolean;
}

/**
 * Calls `network.submit_update_with_blockers`: the monthly update's one final save, all or
 * nothing (spec 08 S6). An error it raises is thrown, so the caller's transaction rolls back.
 */
export async function callSubmitUpdateWithBlockers(
  sql: SqlExecutor,
  save: {
    readonly updateMonth: string;
    readonly updateAnswers: Readonly<Record<string, string>>;
    readonly statusTaps: readonly StatusTapPayload[];
    readonly newBlockers: readonly NewBlockerPayload[];
    readonly now: Date;
  },
): Promise<SubmittedUpdateRecord> {
  const rows = await sql.query<{ saved: SubmittedUpdateJson }>(
    `select network.submit_update_with_blockers(
              $1, $2::jsonb, $3::jsonb, $4::jsonb, $5::timestamptz
            ) as saved`,
    [
      save.updateMonth,
      JSON.stringify(save.updateAnswers),
      JSON.stringify(save.statusTaps),
      JSON.stringify(save.newBlockers),
      save.now.toISOString(),
    ],
  );
  const { saved } = onlyRow(rows, 'network.submit_update_with_blockers');
  return {
    savedBlockers: saved.new_blockers.map(toSavedBlockerRecord),
    statusTapsApplied: saved.status_taps_applied,
    updateWasRecorded: saved.update_was_recorded,
  };
}

/** Calls `network.post_blocker` for one card of the add-a-blocker page (spec 01 B-1). */
export async function callPostBlocker(
  sql: SqlExecutor,
  newBlocker: NewBlockerPayload,
  now: Date,
): Promise<SavedBlockerRecord> {
  const rows = await sql.query<{ saved: SavedBlockerJson }>(
    `select network.post_blocker($1::jsonb, $2::timestamptz) as saved`,
    [JSON.stringify(newBlocker), now.toISOString()],
  );
  return toSavedBlockerRecord(onlyRow(rows, 'network.post_blocker').saved);
}

/**
 * Calls `network.set_blocker_status`: a status tap during the month (spec 01 B-2).
 *
 * @returns true when it changed something, false for a harmless repeat.
 */
export async function callSetBlockerStatus(
  sql: SqlExecutor,
  statusTap: StatusTapPayload,
  now: Date,
): Promise<boolean> {
  const rows = await sql.query<{ changed: boolean }>(
    `select network.set_blocker_status($1::jsonb, $2::timestamptz) as changed`,
    [JSON.stringify(statusTap), now.toISOString()],
  );
  return onlyRow(rows, 'network.set_blocker_status').changed;
}

// ---------------------------------------------------------------------------------------------
// Taking a blocker down and closing one as staff, as the signed-in person; the clean-up, as the
// service (migration 0020; B18, B19, I5)
// ---------------------------------------------------------------------------------------------

/**
 * Calls `network.take_down_blocker`: removes the blocker and everything that hangs from it
 * (B18). The database decides who may: Volta staff, or a founder of the blocker's company for
 * an open blocker.
 *
 * @returns true when it removed the blocker, false when there was none to remove.
 */
export async function callTakeDownBlocker(
  sql: SqlExecutor,
  blockerId: string,
  now: Date,
): Promise<boolean> {
  const rows = await sql.query<{ removed: boolean }>(
    `select network.take_down_blocker($1::uuid, $2::timestamptz) as removed`,
    [blockerId, now.toISOString()],
  );
  return onlyRow(rows, 'network.take_down_blocker').removed;
}

/**
 * Calls `network.close_blocker_as_staff`: Volta staff give an open blocker a final status (I5).
 *
 * @returns true when it closed the blocker, false for a repeat of the same status.
 */
export async function callCloseBlockerAsStaff(
  sql: SqlExecutor,
  close: { readonly blockerId: string; readonly status: FinalStatus; readonly now: Date },
): Promise<boolean> {
  const rows = await sql.query<{ changed: boolean }>(
    `select network.close_blocker_as_staff($1::uuid, $2, $3::timestamptz) as changed`,
    [close.blockerId, close.status, close.now.toISOString()],
  );
  return onlyRow(rows, 'network.close_blocker_as_staff').changed;
}

/**
 * Calls `network.delete_expired_blockers`, as the service: deletes every "No longer a priority"
 * blocker that closed before `closedBefore` (B19). Nothing is selected first, so no word of a
 * blocker passes through the server.
 *
 * @returns how many blockers were deleted.
 */
export async function deleteExpiredBlockerRows(
  sql: SqlExecutor,
  closedBefore: Date,
  now: Date,
): Promise<number> {
  const rows = await sql.query<{ deleted: number }>(
    `select network.delete_expired_blockers($1::timestamptz, $2::timestamptz) as deleted`,
    [closedBefore.toISOString(), now.toISOString()],
  );
  return onlyRow(rows, 'network.delete_expired_blockers').deleted;
}

// ---------------------------------------------------------------------------------------------
// Reads for the weekly job, as the service
// ---------------------------------------------------------------------------------------------

interface OpenBlockerForJobRow {
  id: string;
  founder_id: string;
  headline: string;
  posted_at: Date;
  last_tapped_at: Date | null;
}

/** Reads every open blocker with its latest status tap, oldest first. For the weekly job only. */
export async function selectOpenBlockersForJob(
  sql: SqlExecutor,
): Promise<OpenBlockerForJobRecord[]> {
  const rows = await sql.query<OpenBlockerForJobRow>(
    `select b.id, b.founder_id, b.headline, b.posted_at,
            (select max(l.tapped_at) from network.blocker_status_log l
              where l.blocker_id = b.id) as last_tapped_at
     from network.blockers b
     where b.status = 'open'
     order by b.posted_at, b.id`,
  );
  return rows.map((row) => ({
    blockerId: row.id,
    founderId: row.founder_id,
    headline: row.headline,
    postedAt: row.posted_at,
    lastTappedAt: row.last_tapped_at,
  }));
}

interface BlockerHeadlineRow {
  id: string;
  founder_id: string;
  headline: string;
  is_open: boolean;
}

/**
 * Reads the headlines of several blockers in one statement, open or closed. For the weekly job
 * only: never the original text or the wording.
 */
export async function selectBlockerHeadlinesForJob(
  sql: SqlExecutor,
  blockerIds: readonly string[],
): Promise<BlockerHeadlineRecord[]> {
  if (blockerIds.length === 0) return [];
  const rows = await sql.query<BlockerHeadlineRow>(
    `select b.id, b.founder_id, b.headline, b.status = 'open' as is_open
     from network.blockers b
     where b.id = any($1::uuid[])
     order by b.posted_at, b.id`,
    [blockerIds],
  );
  return rows.map((row) => ({
    blockerId: row.id,
    founderId: row.founder_id,
    headline: row.headline,
    isOpen: row.is_open,
  }));
}
