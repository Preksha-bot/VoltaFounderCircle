/**
 * PROTOTYPE ONLY. Turns the rows of the made-up dataset into what the seed writes (ASSUMPTIONS
 * J2, J4, D1; spec 09 Part C, "Seed and test logic"). Pure: rows in, plain objects out, no
 * database and no clock.
 *
 * - 22 companies and 25 founders, with fixed ids (`./ids.ts`). A teammate named in the file who
 *   is not a founder of that company becomes a team member with no login.
 * - The starting topic list: the 26 rows marked `in_starting_list = yes`, in file order, then
 *   "Something else" as the catch-all (D1, D7). The 12 reference rows are NOT seeded (spec 09
 *   Part C: they "MUST NOT be seeded as live topics").
 * - The been-there records whose topic is in the starting list (J4): 30 of the 40.
 * - The "clean" blocker rows the seeded history may use (J4), each with the topic the dataset
 *   gives it: one of the starting list, or a new one it suggests.
 */

import type { z } from 'zod';

import type { CsvRow } from '@/lib/csv';
import { DATASET_FILES, type DatasetName } from '@/lib/dataset';

import { seedId } from './ids';
import {
  beenThereRowSchema,
  blockerRowSchema,
  founderRowSchema,
  topicRowSchema,
  type BlockerRow,
} from './schemas';
import type {
  SeedBeenThere,
  SeedCompany,
  SeedOsData,
  SeedPerson,
  SeedTeamMember,
  SeedTopic,
} from './types';

/** How the dataset joins the items of a list (spec 09 Part C). */
const LIST_SEPARATOR = '; ';
/** The space between two topics' `sort_order`, as the test support leaves it. */
const SORT_ORDER_STEP = 10;
/** The dataset gives a been-there record a month; the seed puts it in the middle of it. */
const MIDDLE_OF_MONTH = '-15T12:00:00.000Z';
/** Case type 17 of the dataset: "text that tries to instruct the AI". Never clean. */
const INSTRUCTS_THE_AI_CASE = '17';

/**
 * Thrown when the dataset or the seed plan does not hold what the seed needs. The message names
 * a file, a record number or a dataset key, never a value: it can end up in a log line.
 */
export class SeedDataError extends Error {
  constructor(problem: string) {
    super(`The prototype cannot be seeded: ${problem}`);
    this.name = 'SeedDataError';
  }
}

/** Checks every row of one dataset file against its schema. */
function parseRows<Schema extends z.ZodType>(
  name: DatasetName,
  schema: Schema,
  rows: readonly CsvRow[],
): z.infer<Schema>[] {
  return rows.map((row, index) => {
    const parsed = schema.safeParse(row);
    // Record 1 is the header line. The Zod issues are left out: they can quote a value.
    if (!parsed.success) {
      throw new SeedDataError(`${DATASET_FILES[name]}, record ${index + 2} is not as expected`);
    }
    return parsed.data;
  });
}

/** Splits a "; "-joined list, leaving out blanks. */
function splitList(joined: string): string[] {
  return joined
    .split(LIST_SEPARATOR)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

/**
 * Builds the made-up Founder OS from `test-founders.csv` (J2): its companies, its founders, and
 * the teammates who have no login.
 *
 * A company is described by the first row that names it. A teammate is left out of the team
 * members when they are a founder of the same company: they can sign in, so they are a person.
 *
 * @throws SeedDataError when a row is not shaped as spec 09 Part C describes.
 */
export function planOsData(founderRows: readonly CsvRow[]): SeedOsData {
  const rows = parseRows('founders', founderRowSchema, founderRows);
  const companies = new Map<string, SeedCompany>();
  const founderNamesByCompany = new Map<string, Set<string>>();

  for (const row of rows) {
    if (!companies.has(row.company_id)) {
      companies.set(row.company_id, {
        id: seedId('company', row.company_id),
        datasetId: row.company_id,
        name: row.company,
        description: row.what_the_company_does,
        stage: row.stage,
        teamSize: row.team_size,
        location: row.location,
      });
    }
    const names = founderNamesByCompany.get(row.company_id) ?? new Set<string>();
    names.add(row.name);
    founderNamesByCompany.set(row.company_id, names);
  }

  const founders: SeedPerson[] = rows.map((row) => ({
    id: seedId('person', row.founder_id),
    datasetId: row.founder_id,
    fullName: row.name,
    email: row.email,
    role: 'founder',
    companyId: seedId('company', row.company_id),
  }));

  const teamMembers = new Map<string, SeedTeamMember>();
  for (const row of rows) {
    for (const fullName of splitList(row.teammates)) {
      if (founderNamesByCompany.get(row.company_id)?.has(fullName)) continue;
      // Two co-founders list the same teammates: one row per name per company.
      const key = `${row.company_id}/${fullName}`;
      teamMembers.set(key, {
        id: seedId('team_member', key),
        companyId: seedId('company', row.company_id),
        fullName,
      });
    }
  }

  return { companies: [...companies.values()], founders, teamMembers: [...teamMembers.values()] };
}

/**
 * Builds the starting topic list from `test-topics.csv` (D1): the rows marked `yes`, in file
 * order, then "Something else" (D7). The order is the list's fixed order (spec 06 C17).
 *
 * @throws SeedDataError when a row is not as expected, or the file has no catch-all row or more
 *   than one.
 */
export function planStartingTopics(topicRows: readonly CsvRow[]): SeedTopic[] {
  const rows = parseRows('topics', topicRowSchema, topicRows);
  const catchAll = rows.filter((row) => row.in_starting_list === 'catch-all');
  if (catchAll.length !== 1) {
    throw new SeedDataError(`${DATASET_FILES.topics} must have exactly one catch-all row`);
  }
  const listed = [...rows.filter((row) => row.in_starting_list === 'yes'), ...catchAll];
  return listed.map((row, index) => ({
    id: row.topic,
    broadName: row.broad_topic,
    specificName: row.topic_name,
    example: row.example,
    isCatchAll: row.in_starting_list === 'catch-all',
    sortOrder: (index + 1) * SORT_ORDER_STEP,
  }));
}

/**
 * Builds the seeded been-there history from `test-been-there.csv` (J4): the records whose topic
 * is in the starting list. A record under a reference topic is left out, because that topic is
 * not on the list (spec 09 Part C: it "cannot be seen by the topic rule until that topic
 * exists").
 *
 * @param founders the founders of `planOsData`, to turn `F01` into a person id.
 * @param topics the starting list of `planStartingTopics`.
 * @throws SeedDataError when a row is not as expected, names a founder the founders file does
 *   not have, or says its topic is in the starting list when it is not.
 */
export function planBeenThere(
  beenThereRows: readonly CsvRow[],
  founders: readonly SeedPerson[],
  topics: readonly SeedTopic[],
): SeedBeenThere[] {
  const rows = parseRows('beenThere', beenThereRowSchema, beenThereRows);
  const personIdByDatasetId = new Map(founders.map((founder) => [founder.datasetId, founder.id]));
  const topicIds = new Set(topics.map((topic) => topic.id));

  return rows
    .filter((row) => row.topic_in_starting_list === 'yes')
    .map((row) => {
      const personId = personIdByDatasetId.get(row.founder_id);
      if (personId === undefined || !topicIds.has(row.topic)) {
        throw new SeedDataError(
          `${DATASET_FILES.beenThere} has a record for ${row.founder_id} that does not match ` +
            'the founders or the starting topics',
        );
      }
      return {
        id: seedId('been_there', `${row.founder_id}/${row.topic}/${row.how_we_know}`),
        personId,
        topicId: row.topic,
        source: row.how_we_know,
        happenedAt: new Date(`${row.month}${MIDDLE_OF_MONTH}`),
      };
    });
}

/**
 * Returns the first day of the earliest month in `test-been-there.csv`, as `YYYY-MM-DD`: the day
 * the starting topics are said to have joined the list. A seeded topic must give an `added_on`
 * day (`docs/database.md`, section 12), and no seeded record may be older than its topic.
 *
 * @throws SeedDataError when the file has no usable row.
 */
export function earliestBeenThereDay(beenThereRows: readonly CsvRow[]): string {
  const months = parseRows('beenThere', beenThereRowSchema, beenThereRows).map((row) => row.month);
  const [earliest] = months.sort();
  if (earliest === undefined) throw new SeedDataError(`${DATASET_FILES.beenThere} has no records`);
  return `${earliest}-01`;
}

/**
 * Where the dataset places a clean row: under a topic of the starting list, or under a new topic
 * it suggests, with the broad topic that one would sit under (spec 09 Part C, "the 8 suggested
 * new topics").
 */
export type CleanRowTopic =
  | { readonly kind: 'listed'; readonly topicId: string }
  | { readonly kind: 'suggested'; readonly broadName: string; readonly specificName: string };

/** A blocker row the seeded history may use, with only what the seed needs of it. */
export interface CleanBlockerRow {
  /** `B01` to `B57`. */
  readonly datasetId: string;
  /** `F01` to `F25`: the founder who typed it. */
  readonly founderDatasetId: string;
  /** The text as typed. With nothing to take out, it is also the wording on the card. */
  readonly text: string;
  readonly topic: CleanRowTopic;
}

/**
 * The note the dataset puts after the broad topic a new topic would sit under: "(a current broad
 * topic)" or "(a new broad topic)".
 */
const BRACKETED_NOTE = /\s*\([^)]*\)\s*$/;

/**
 * J4: is this a "clean" row of `test-blockers.csv`, whatever its topic?
 *
 * Not in the drafts: J4 says "the clean rows" and does not say which those are. The dataset's own
 * case type 1 is called "Clean, one topic" (spec 09 Part C: 13 rows, B01 to B13), but no two of
 * those rows share a topic of the starting list, so with them alone no open blocker could have
 * two shared answers on its card (F4), which J4 also asks for ("so every screen has something on
 * it"). The seed therefore reads "clean" a little wider: a row the rule-based stand-in would
 * save exactly as typed. One real blocker, one topic, nothing to take out, nothing sensitive,
 * nothing that could identify the founder, and no attempt to instruct the AI. Every case-1 row
 * passes; the table at the top of `./plan.ts` says which rows of the history are not case 1,
 * and why each is there.
 */
function isSavedAsTyped(row: BlockerRow): boolean {
  return (
    row.is_a_blocker === 'yes' &&
    row.should_split === 'no' &&
    row.should_say_not_sure === 'no' &&
    row.names_to_remove.trim() === '' &&
    row.identifying_or_personal_details.trim() === '' &&
    row.can_be_anonymised === 'yes' &&
    row.sensitive === 'no' &&
    !row.case_types.split(';').includes(INSTRUCTS_THE_AI_CASE)
  );
}

/**
 * The one topic the dataset gives a row, or null when it gives none the seed can use: a topic of
 * the starting list for a row marked `yes`, the suggested new topic for a row marked `no`. A
 * "close enough" row, a split row and a row with no topic give null.
 */
function topicOf(row: BlockerRow, startingTopicIds: ReadonlySet<string>): CleanRowTopic | null {
  if (row.fits_starting_list === 'yes') {
    return startingTopicIds.has(row.expected_topic)
      ? { kind: 'listed', topicId: row.expected_topic }
      : null;
  }
  if (row.fits_starting_list !== 'no') return null;
  const specificName = row.suggested_new_topic.trim();
  const broadName = row.suggested_new_topic_sits_under.replace(BRACKETED_NOTE, '').trim();
  return specificName === '' || broadName === ''
    ? null
    : { kind: 'suggested', broadName, specificName };
}

/**
 * Finds the clean rows of `test-blockers.csv` (J4), by their dataset key: most under a topic of
 * the starting list, a few under a new topic the dataset suggests.
 *
 * @param topics the starting list.
 * @throws SeedDataError when a row is not shaped as spec 09 Part C describes.
 */
export function findCleanBlockerRows(
  blockerRows: readonly CsvRow[],
  topics: readonly SeedTopic[],
): Map<string, CleanBlockerRow> {
  const startingTopicIds = new Set(
    topics.filter((topic) => !topic.isCatchAll).map((topic) => topic.id),
  );
  const cleanRows = new Map<string, CleanBlockerRow>();
  for (const row of parseRows('blockers', blockerRowSchema, blockerRows)) {
    const topic = isSavedAsTyped(row) ? topicOf(row, startingTopicIds) : null;
    if (topic === null) continue;
    cleanRows.set(row.blocker_id, {
      datasetId: row.blocker_id,
      founderDatasetId: row.founder_id,
      text: row.text_as_typed.trim(),
      topic,
    });
  }
  return cleanRows;
}
