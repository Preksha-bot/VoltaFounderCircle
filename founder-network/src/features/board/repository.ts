/**
 * SQL for the board, and the mapping from rows to the board's types (F5, F6, F12, F13).
 *
 * What this file reads, and what it must never read:
 * - Other founders' blockers come from `network.shared_blockers` ONLY (privacy rules 1 and 2).
 *   That table has no original text, no founder id, no company id and no instant, so no query
 *   here can return one. `network.blockers` appears in one place, inside
 *   `not exists (select 1 from network.blockers …)`, which selects nothing from it: a founder
 *   can read that table for their own company only, so a hit means "ours" (`docs/database.md`,
 *   section 8). `network.outcomes` is used the same way for answers.
 * - `network.shared_blockers`, `network.shared_answers` and `network.topics` are granted column
 *   by column: every query names its columns (`docs/database.md`, section 2, point 6).
 * - A day (`shared_on`) is read as text, `YYYY-MM-DD`: it is a day, never an instant (G16).
 * - Inside a day the order is by the row's random id and nothing else (G16).
 * - The directory comes from the view `network.directory_entries` ONLY: who is listed is the
 *   database's rule (F6), and so is which of a company's details are shown (each null unless
 *   the company or founder gave it: `0016_directory_profiles.sql`).
 *
 * - "This helped" (F7; `0017_answer_helped_marks.sql`): a founder reads their OWN marks only, and
 *   how many founders marked an answer only through `network.answer_helpful_counts()`, which
 *   returns a number per answer and never who. No query here names another founder's mark.
 *
 * This feature writes TWO tables: `network.been_there` (a `tapped` row, and deleting the
 * founder's own rows) and `network.answer_helpful_marks` (the founder's own mark, on or off).
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import type { BeenThereRecord } from './been-there-list';
import { groupDirectoryListings } from './directory-entries';
import type {
  AnswerHelpfulMarks,
  BeenThereSource,
  BlockerAuthor,
  DirectoryEntry,
  FindHelpAnswer,
  HelpBoardCard,
  SharedAnswer,
  SharedBlockerCard,
  TopicRef,
} from './types';

// The SQL fragments below are constants of this file, never input: every value a caller supplies
// is passed as a parameter.

/**
 * The columns of a card, from `shared_blockers s` joined to `topics t`. Never the wording: the
 * board's own statement adds it for its search (`selectBoardCards`), and no other card has it.
 */
const CARD_COLUMNS = `s.blocker_id, s.headline, s.would_help, s.topic_id, t.broad_name,
                      t.specific_name, s.shown_name, s.shown_company,
                      s.shared_on::text as shared_on`;

/** "Not my own company's": a founder reads `network.blockers` for their own company only. */
const NOT_OWN_COMPANYS_BLOCKER = `not exists (select 1 from network.blockers b
                                              where b.id = s.blocker_id)`;

/** "On a topic this person has been through", by any route (spec 03 R2). */
const ON_A_BEEN_THERE_TOPIC = `exists (select 1 from network.been_there bt
                                       where bt.person_id = $1::uuid and bt.topic_id = s.topic_id)`;

/** F1: newest day first, then the random id (G16). */
const BOARD_ORDER = `s.shared_on desc, s.blocker_id`;

/** The columns of a shared answer, from `shared_answers a` joined to `topics t`. */
const ANSWER_COLUMNS = `a.outcome_id, a.what_helped, a.shared_on::text as shared_on, a.topic_id,
                        t.broad_name, t.specific_name`;

/**
 * "From my own company's": a founder reads `network.outcomes` for their own company only, so a
 * hit for the answer `a` means "ours" (F4, F7; `docs/database.md`, section 8).
 */
const IS_OWN_COMPANYS_ANSWER = `exists (select 1 from network.outcomes o
                                        where o.id = a.outcome_id)`;

/** The most answers one Find help search returns (the contract: "At most 50"). */
export const MAX_ANSWERS_PER_SEARCH = 50;

/**
 * The most answers Find help hands the browser to filter as the founder types (30 Nov). Far more
 * than the residency shares; an answer is a line of up to 200 characters.
 */
export const MAX_ANSWERS_FOR_FIND_HELP = 500;

/** F4: how many answers a founder's own card shows. */
export const BEST_ANSWERS_PER_TOPIC = 2;

interface CardRow {
  blocker_id: string;
  headline: string;
  would_help: string | null;
  topic_id: string;
  broad_name: string;
  specific_name: string;
  shown_name: string | null;
  shown_company: string | null;
  shared_on: string;
}

interface BoardCardRow extends CardRow {
  /** The wording as shared: read for the board only, where its search uses it (11 Dec). */
  wording: string;
  is_been_there: boolean;
}

interface AnswerRow {
  outcome_id: string;
  what_helped: string;
  shared_on: string;
  topic_id: string;
  broad_name: string;
  specific_name: string;
}

interface FindHelpAnswerRow extends AnswerRow {
  helpful_count: number;
  is_own_company: boolean;
  is_marked_by_me: boolean;
}

interface TopicRefRow {
  topic_id: string;
  broad_name: string;
  specific_name: string;
}

interface TappedCardRow extends TopicRefRow {
  was_new: boolean;
}

interface BeenThereRow extends TopicRefRow {
  source: string;
  happened_at: Date | string;
}

interface DirectoryRow {
  company_id: string;
  company_name: string;
  /** Null unless the company chose to show it (the view decides). */
  company_description: string | null;
  company_logo_url: string | null;
  company_website_url: string | null;
  full_name: string;
  photo_url: string | null;
}

/** One card of the board, with the group it belongs to. */
export interface BoardCard {
  readonly card: HelpBoardCard;
  /** True when the viewer has been through the card's specific topic (F1). */
  readonly isBeenThere: boolean;
}

/** What the "I've been through this" statement found and did. */
export interface TappedCard {
  readonly topic: TopicRef;
  /** False when the founder already had a `tapped` record for the topic. */
  readonly wasNew: boolean;
}

function toTopicRef(row: TopicRefRow): TopicRef {
  return { id: row.topic_id, broadName: row.broad_name, specificName: row.specific_name };
}

/**
 * Privacy rule 2: a card is `named` only when the shared row carries a name AND a company, which
 * the database fills for a with-name share only. Anything else is `unnamed`.
 */
function toAuthor(row: CardRow): BlockerAuthor {
  if (row.shown_name === null || row.shown_company === null) return { kind: 'unnamed' };
  return { kind: 'named', fullName: row.shown_name, companyName: row.shown_company };
}

function toCard(row: CardRow): SharedBlockerCard {
  return {
    blockerId: row.blocker_id,
    headline: row.headline,
    wouldHelp: row.would_help,
    topic: toTopicRef(row),
    author: toAuthor(row),
    sharedOn: row.shared_on,
  };
}

function toAnswer(row: AnswerRow): SharedAnswer {
  return {
    answerId: row.outcome_id,
    whatHelped: row.what_helped,
    topic: toTopicRef(row),
    sharedOn: row.shared_on,
  };
}

/** F7: an answer from the founder's own company gets the count and no button. */
function toHelpfulMarks(row: FindHelpAnswerRow): AnswerHelpfulMarks {
  if (row.is_own_company) return { kind: 'own_company', count: row.helpful_count };
  return { kind: 'can_mark', count: row.helpful_count, isMarkedByMe: row.is_marked_by_me };
}

function toBeenThereSource(source: string): BeenThereSource {
  if (source === 'solved' || source === 'replied' || source === 'tapped') return source;
  // A check constraint allows only these three, so anything else is a schema that has moved on.
  throw new Error('network.been_there holds a source this code does not know.');
}

/**
 * Reads the board: every open shared blocker that is not the viewer's own company's, newest day
 * first, each marked with whether the viewer has been through its topic (F1; spec 03 R19, R20).
 */
export async function selectBoardCards(sql: SqlExecutor, personId: string): Promise<BoardCard[]> {
  const rows = await sql.query<BoardCardRow>(
    `select ${CARD_COLUMNS}, s.wording, ${ON_A_BEEN_THERE_TOPIC} as is_been_there
     from network.shared_blockers s
     join network.topics t on t.id = s.topic_id
     where s.is_open and ${NOT_OWN_COMPANYS_BLOCKER}
     order by ${BOARD_ORDER}`,
    [personId],
  );
  return rows.map((row) => ({
    card: { ...toCard(row), wording: row.wording },
    isBeenThere: row.is_been_there,
  }));
}

/** Counts the cards `selectBoardCards` would mark as been-there, without loading them (F2). */
export async function countBeenThereCards(sql: SqlExecutor, personId: string): Promise<number> {
  const rows = await sql.query<{ card_count: number }>(
    `select count(*)::integer as card_count
     from network.shared_blockers s
     where s.is_open and ${NOT_OWN_COMPANYS_BLOCKER} and ${ON_A_BEEN_THERE_TOPIC}`,
    [personId],
  );
  return rows[0]?.card_count ?? 0;
}

/**
 * "I've been through this", in one statement (`docs/database.md`, section 7): finds the card as
 * the board shows it (open, shared, not the founder's own company's), and records a `tapped`
 * row with the card's own topic and blocker (E7 rule 5). A second tap on the topic keeps the
 * first row.
 *
 * @returns null when the board shows this founder no such card.
 */
export async function insertBeenThereTap(
  sql: SqlExecutor,
  tap: { readonly personId: string; readonly blockerId: string; readonly happenedAt: Date },
): Promise<TappedCard | null> {
  const rows = await sql.query<TappedCardRow>(
    `with card as (
       select s.blocker_id, s.topic_id, t.broad_name, t.specific_name
       from network.shared_blockers s
       join network.topics t on t.id = s.topic_id
       where s.blocker_id = $2::uuid and s.is_open and ${NOT_OWN_COMPANYS_BLOCKER}
     ),
     tapped as (
       insert into network.been_there
         (person_id, topic_id, source, source_blocker_id, happened_at)
       select $1::uuid, card.topic_id, 'tapped', card.blocker_id, $3::timestamptz
       from card
       on conflict on constraint been_there_one_per_person_topic_and_source do nothing
       returning id
     )
     select card.topic_id, card.broad_name, card.specific_name,
            exists (select 1 from tapped) as was_new
     from card`,
    [tap.personId, tap.blockerId, tap.happenedAt.toISOString()],
  );
  const [row] = rows;
  return row === undefined ? null : { topic: toTopicRef(row), wasNew: row.was_new };
}

/** Reads a founder's been-there records, in the topic list's own order, earliest first. */
export async function selectBeenThereRecords(
  sql: SqlExecutor,
  personId: string,
): Promise<BeenThereRecord[]> {
  const rows = await sql.query<BeenThereRow>(
    `select bt.topic_id, t.broad_name, t.specific_name, bt.source, bt.happened_at
     from network.been_there bt
     join network.topics t on t.id = bt.topic_id
     where bt.person_id = $1
     order by t.sort_order, t.id, bt.happened_at, bt.id`,
    [personId],
  );
  return rows.map((row) => ({
    topic: toTopicRef(row),
    source: toBeenThereSource(row.source),
    happenedAt: new Date(row.happened_at),
  }));
}

/**
 * Deletes every been-there record a founder has for one topic, whatever its source.
 *
 * @returns how many records went.
 */
export async function deleteBeenThereForTopic(
  sql: SqlExecutor,
  personId: string,
  topicId: string,
): Promise<number> {
  const rows = await sql.query<{ id: string }>(
    `delete from network.been_there where person_id = $1 and topic_id = $2 returning id`,
    [personId, topicId],
  );
  return rows.length;
}

/**
 * Reads which topic a topic id of a web address stands for today (Laura 20 Nov, L5): the topic
 * itself, or, for a topic Volta staff merged away, the topic its answers moved to. One hop is
 * enough: the pointer always names a topic that is not itself merged (`docs/database.md`,
 * section 4).
 *
 * @returns null when the list holds no such topic.
 */
export async function selectTopicIdAfterMerge(
  sql: SqlExecutor,
  topicId: string,
): Promise<string | null> {
  const rows = await sql.query<{ topic_id: string }>(
    `select coalesce(t.merged_into_topic_id, t.id) as topic_id
     from network.topics t
     where t.id = $1`,
    [topicId],
  );
  return rows[0]?.topic_id ?? null;
}

/**
 * Searches the shared answers: by words, by topic, by both or by neither, newest day first (F4),
 * at most `MAX_ANSWERS_PER_SEARCH`. The viewer's own company's answers are included (CONTRACTS
 * section 7, position 25).
 */
export async function selectSharedAnswers(
  sql: SqlExecutor,
  search: { readonly words: string | null; readonly topicId: string | null },
): Promise<SharedAnswer[]> {
  const rows = await sql.query<AnswerRow>(
    `select ${ANSWER_COLUMNS}
     from network.shared_answers a
     join network.topics t on t.id = a.topic_id
     where ($1::text is null or a.search @@ websearch_to_tsquery('english', $1::text))
       and ($2::text is null or a.topic_id = $2::text)
     order by a.shared_on desc, a.outcome_id
     limit $3`,
    [search.words, search.topicId, MAX_ANSWERS_PER_SEARCH],
  );
  return rows.map(toAnswer);
}

/**
 * Reads Find help's whole list in one statement (30 Nov; F7): every shared answer, newest day
 * first (F4, the order is not changed by the marks), at most `MAX_ANSWERS_FOR_FIND_HELP`, each
 * with how many founders marked it "This helped", whether it is from the viewer's own company,
 * and whether the viewer's own mark is on it.
 *
 * The count comes from `network.answer_helpful_counts()` (a number per answer, never who); the
 * viewer's mark from their own rows, which are all the row rule lets them read.
 */
export async function selectAnswersForFindHelp(
  sql: SqlExecutor,
  personId: string,
): Promise<FindHelpAnswer[]> {
  const rows = await sql.query<FindHelpAnswerRow>(
    `select ${ANSWER_COLUMNS},
            coalesce(c.helpful_count, 0) as helpful_count,
            ${IS_OWN_COMPANYS_ANSWER} as is_own_company,
            exists (select 1 from network.answer_helpful_marks m
                    where m.outcome_id = a.outcome_id and m.person_id = $1::uuid) as is_marked_by_me
     from network.shared_answers a
     join network.topics t on t.id = a.topic_id
     left join network.answer_helpful_counts() c on c.outcome_id = a.outcome_id
     order by a.shared_on desc, a.outcome_id
     limit $2`,
    [personId, MAX_ANSWERS_FOR_FIND_HELP],
  );
  return rows.map((row) => ({ ...toAnswer(row), helpful: toHelpfulMarks(row) }));
}

/** What a "This helped" write found: the answer the founder pressed it on. */
export type HelpfulMarkTarget = 'not_found' | 'own_company' | 'other_company';

/** One founder's "This helped" on one answer, as the service hands it to a write. */
export interface HelpfulMarkWrite {
  readonly personId: string;
  readonly answerId: string;
  /** When it was pressed, from `ctx.clock.now()`. Kept on the row, read by the founder only. */
  readonly markedAt: Date;
}

/** Reads the one row a write statement returns about the answer it was given. */
function toMarkTarget(rows: readonly { is_own_company: boolean }[]): HelpfulMarkTarget {
  const [row] = rows;
  if (row === undefined) return 'not_found';
  return row.is_own_company ? 'own_company' : 'other_company';
}

/** The answer a write is about, as the founder may see it, for the two statements below. */
const MARKED_ANSWER = `answer as (
  select a.outcome_id, ${IS_OWN_COMPANYS_ANSWER} as is_own_company
  from network.shared_answers a
  where a.outcome_id = $1::uuid
)`;

/**
 * Puts the founder's "This helped" mark on an answer, in one statement: finds the answer as Find
 * help shows it, and adds the mark unless the answer is their own company's (F7). A mark that is
 * already there is kept as it was (`on conflict … do nothing`), so pressing twice is safe.
 *
 * @returns which answer it found; nothing is written for `not_found` and `own_company`.
 */
export async function insertHelpfulMark(
  sql: SqlExecutor,
  mark: HelpfulMarkWrite,
): Promise<HelpfulMarkTarget> {
  const rows = await sql.query<{ is_own_company: boolean }>(
    `with ${MARKED_ANSWER},
     marked as (
       insert into network.answer_helpful_marks (outcome_id, person_id, marked_at)
       select answer.outcome_id, $2::uuid, $3::timestamptz
       from answer
       where not answer.is_own_company
       on conflict on constraint answer_helpful_marks_one_per_founder_and_answer do nothing
       returning outcome_id
     )
     select answer.is_own_company from answer`,
    [mark.answerId, mark.personId, mark.markedAt.toISOString()],
  );
  return toMarkTarget(rows);
}

/**
 * Takes the founder's own "This helped" mark off an answer, in one statement (F7). With no mark
 * there, nothing changes, so pressing twice is safe.
 *
 * @returns which answer it found; nothing is deleted for `not_found` and `own_company`.
 */
export async function deleteHelpfulMark(
  sql: SqlExecutor,
  mark: Omit<HelpfulMarkWrite, 'markedAt'>,
): Promise<HelpfulMarkTarget> {
  const rows = await sql.query<{ is_own_company: boolean }>(
    `with ${MARKED_ANSWER},
     unmarked as (
       delete from network.answer_helpful_marks m
       using answer
       where m.outcome_id = answer.outcome_id
         and m.person_id = $2::uuid
         and not answer.is_own_company
       returning m.outcome_id
     )
     select answer.is_own_company from answer`,
    [mark.answerId, mark.personId],
  );
  return toMarkTarget(rows);
}

/**
 * Reads how many founders have marked one answer "This helped", through the database's count
 * (F7). Run after a write in the same transaction, it includes that write.
 */
export async function selectHelpfulCount(sql: SqlExecutor, answerId: string): Promise<number> {
  const rows = await sql.query<{ helpful_count: number }>(
    `select coalesce(
       (select c.helpful_count
        from network.answer_helpful_counts() c
        where c.outcome_id = $1::uuid),
       0
     ) as helpful_count`,
    [answerId],
  );
  return rows[0]?.helpful_count ?? 0;
}

/**
 * Reads the newest two shared answers on each of the given specific topics, in one statement,
 * leaving out the viewer's own company's answers: a founder reads `network.outcomes` for their
 * own company only, so a hit there means "ours" (F4; `docs/database.md`, section 8).
 *
 * @returns the answers grouped by topic id (the caller's order of topics is not kept), each
 *   topic's answers newest first.
 */
export async function selectBestAnswers(
  sql: SqlExecutor,
  topicIds: readonly string[],
): Promise<SharedAnswer[]> {
  if (topicIds.length === 0) return [];
  const rows = await sql.query<AnswerRow>(
    `select ranked.outcome_id, ranked.what_helped, ranked.shared_on, ranked.topic_id,
            ranked.broad_name, ranked.specific_name
     from (
       select ${ANSWER_COLUMNS},
              row_number() over (
                partition by a.topic_id order by a.shared_on desc, a.outcome_id
              ) as place
       from network.shared_answers a
       join network.topics t on t.id = a.topic_id
       where a.topic_id = any($1::text[])
         and not exists (select 1 from network.outcomes o where o.id = a.outcome_id)
     ) ranked
     where ranked.place <= $2
     order by ranked.topic_id, ranked.place`,
    [topicIds, BEST_ANSWERS_PER_TOPIC],
  );
  return rows.map(toAnswer);
}

/**
 * Reads the Founder directory through the database's own narrow view, and nothing else (F6;
 * spec 01 P-10), as one entry per company: the founders the database lists (on Volta's consent
 * list and not switched off, or switched on by themselves), companies by name, founders by name
 * within each.
 *
 * Preksha, 30 Nov (the company card; departs from Laura 20 Nov, L4): the view carries the logo,
 * website and description each company chose to show and each listed founder's photo, null when
 * not given; `groupDirectoryListings` also drops an address that cannot be shown safely.
 */
export async function selectDirectoryEntries(sql: SqlExecutor): Promise<DirectoryEntry[]> {
  const rows = await sql.query<DirectoryRow>(
    `select d.company_id, d.company_name, d.company_description, d.company_logo_url,
            d.company_website_url, d.full_name, d.photo_url
     from network.directory_entries d
     order by d.company_name, d.company_id, d.full_name, d.person_id`,
  );
  return groupDirectoryListings(
    rows.map((row) => ({
      companyId: row.company_id,
      companyName: row.company_name,
      companyDescription: row.company_description,
      logoUrl: row.company_logo_url,
      websiteUrl: row.company_website_url,
      fullName: row.full_name,
      photoUrl: row.photo_url,
    })),
  );
}

/**
 * Reads the shared part of the given blockers, open or closed, for the weekly email (run as the
 * service). `network.shared_blockers` and `network.topics` only: a blocker shared without a name
 * has no name here to send, and an Only Volta blocker has no row at all (spec 07 A3.7).
 */
export async function selectSharedBlockersByIds(
  sql: SqlExecutor,
  blockerIds: readonly string[],
): Promise<SharedBlockerCard[]> {
  if (blockerIds.length === 0) return [];
  const rows = await sql.query<CardRow>(
    `select ${CARD_COLUMNS}
     from network.shared_blockers s
     join network.topics t on t.id = s.topic_id
     where s.blocker_id = any($1::uuid[])`,
    [blockerIds],
  );
  return rows.map(toCard);
}
