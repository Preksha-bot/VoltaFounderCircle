/**
 * The starting topic list as a file, and how it is read into rows for `network.topics`
 * (ASSUMPTIONS D1, D7; spec 06 C17; Preksha, 12 Dec 2026).
 *
 * Volta's main list of topics has to be in the database before the first founder posts: every
 * blocker is filed under a topic, and the tidy step places a blocker on that list. The list is
 * kept as a CSV file, `supabase/starting-topics.csv`, so Laura can correct it without touching
 * code. `npm run launch-topics` reads the file, this module turns its rows into topics, and
 * `loadStartingTopics` (`./service.ts`) saves them.
 *
 * The file has the columns of the made-up dataset's topics file, which is the form the list was
 * agreed in:
 *
 * | Column             | Holds                                                               |
 * | ------------------ | ------------------------------------------------------------------- |
 * | `broad_topic`      | The topic, for example `Sales`                                      |
 * | `in_starting_list` | `yes` for a row of the list; `catch-all` for the one "Something     |
 * |                    | else" row; `no` for a row to leave out                              |
 * | `topic`            | The subtopic's id: a lower-case slug, for example `first-customer`  |
 * | `topic_name`       | The subtopic's name, for example `First paying customer`            |
 * | `example`          | One plain line saying what belongs here. The AI step reads it       |
 *
 * Pure: rows in, topics or a refusal out. Nothing here reads a file or a database. The local
 * seed (`src/prototype/seed`) has its own copy of this reading for the made-up dataset; it goes
 * with the stand-ins at integration.
 */

import { appError, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { startingTopicRowSchema } from './schemas';
import { normaliseTopicName } from './topic-names';
import type { StartingTopic } from './types';

/** The gap between two topics' places in the list, so one can be put between them later. */
const SORT_ORDER_STEP = 10;

/** The header row is line 1 of the file, so the first topic is on line 2. */
const FIRST_DATA_LINE = 2;

// Wording not in the drafts: these lines are printed at the command line for whoever loads the
// list, never shown to a founder. Each names a line or a column of the file and no value of it.
const MESSAGES = {
  rowInvalid: (line: number, column: string): string =>
    `Line ${line} of the topic list cannot be used: check the column "${column}".`,
  noTopics: 'The topic list has no row marked "yes" in the column "in_starting_list".',
  catchAllCount: (count: number): string =>
    `The topic list needs exactly one row marked "catch-all" (the "Something else" row). It has ${count}.`,
  repeatedId: (line: number): string =>
    `Line ${line} of the topic list repeats the id (column "topic") of an earlier line.`,
  repeatedName: (line: number): string =>
    `Line ${line} of the topic list repeats the name (column "topic_name") of an earlier line, ignoring capitals and spacing.`,
} as const;

function refusal(reason: string, message: string): AppError {
  return appError('invalid_input', reason, message);
}

/** A row of the file that parsed, with the line it stands on. */
interface ListedRow {
  readonly line: number;
  readonly id: string;
  readonly broadName: string;
  readonly specificName: string;
  readonly example: string;
  readonly isCatchAll: boolean;
}

/**
 * Parses every row and keeps the ones that belong to the list.
 *
 * @returns the rows marked `yes` or `catch-all`, in file order; or the first row that does not
 *   have the columns the file needs.
 */
function readListedRows(rows: readonly Readonly<Record<string, string>>[]): Result<ListedRow[]> {
  const listed: ListedRow[] = [];
  for (const [index, row] of rows.entries()) {
    const line = index + FIRST_DATA_LINE;
    const parsed = startingTopicRowSchema.safeParse(row);
    if (!parsed.success) {
      const column = String(parsed.error.issues[0]?.path[0] ?? 'broad_topic');
      return err(refusal('starting_topics_row_invalid', MESSAGES.rowInvalid(line, column)));
    }
    if (parsed.data.in_starting_list === 'no') continue;
    listed.push({
      line,
      id: parsed.data.topic,
      broadName: parsed.data.broad_topic,
      specificName: parsed.data.topic_name,
      example: parsed.data.example,
      isCatchAll: parsed.data.in_starting_list === 'catch-all',
    });
  }
  return ok(listed);
}

/**
 * Finds the first row that repeats an earlier row's id or name. The database would refuse the
 * second of two such rows (`topics_pkey`, `topics_specific_name_is_unique`) and with it the
 * whole load, so the file is checked first and the answer names the line.
 */
function firstRepeat(rows: readonly ListedRow[]): AppError | null {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const row of rows) {
    if (ids.has(row.id)) {
      return refusal('starting_topics_id_repeated', MESSAGES.repeatedId(row.line));
    }
    const name = normaliseTopicName(row.specificName);
    if (names.has(name)) {
      return refusal('starting_topics_name_repeated', MESSAGES.repeatedName(row.line));
    }
    ids.add(row.id);
    names.add(name);
  }
  return null;
}

/**
 * Turns the rows of the topic list file into the starting list: the rows marked `yes`, in file
 * order, then "Something else" last (D7). The order is the list's fixed order (spec 06 C17).
 *
 * @param rows the file's rows, keyed by column name, as `parseCsv` gives them.
 * @returns the topics to load; or why the file cannot be used. Reasons (all code
 *   `invalid_input`): `starting_topics_row_invalid` (a row lacks a column, or a value is too
 *   long or not a slug), `starting_topics_empty` (no row marked `yes`),
 *   `starting_topics_catch_all_count` (not exactly one `catch-all` row),
 *   `starting_topics_id_repeated`, `starting_topics_name_repeated`.
 *
 * @example
 * const planned = planStartingTopics(parseCsv(fileText));
 * if (planned.ok) await loadStartingTopics(ctx, planned.value);
 */
export function planStartingTopics(
  rows: readonly Readonly<Record<string, string>>[],
): Result<StartingTopic[]> {
  const read = readListedRows(rows);
  if (!read.ok) return read;

  const topics = read.value.filter((row) => !row.isCatchAll);
  const catchAll = read.value.filter((row) => row.isCatchAll);
  if (topics.length === 0) return err(refusal('starting_topics_empty', MESSAGES.noTopics));
  if (catchAll.length !== 1) {
    return err(refusal('starting_topics_catch_all_count', MESSAGES.catchAllCount(catchAll.length)));
  }

  const inListOrder = [...topics, ...catchAll];
  const repeat = firstRepeat(inListOrder);
  if (repeat !== null) return err(repeat);

  return ok(
    inListOrder.map((row, index) => ({
      id: row.id,
      broadName: row.broadName,
      specificName: row.specificName,
      example: row.example,
      isCatchAll: row.isCatchAll,
      sortOrder: (index + 1) * SORT_ORDER_STEP,
    })),
  );
}
