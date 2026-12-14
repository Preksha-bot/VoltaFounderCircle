/**
 * The made-up dataset as the matching rule sees it (F7; spec 09 Part C; spec 06 K, L).
 *
 * The four `Phase2/test-*.csv` files are read with the one shared reader (CONTRACTS section 0,
 * rule 13) and turned into the plain data `planAsksForWeek` works from: the 39 topics, the 25
 * founders as helpers, the 40 been-there records, and one CASE per blocker a founder would post.
 * A two-problem blocker (`should_split = yes`) is two cards in the system, so it gives two cases,
 * one per half.
 *
 * The rule is pure, so nothing here needs a database: only the configured dataset folder.
 *
 * How the file's columns are read (spec 09 Part C):
 * - a list is "F22 Sofia Martel (solved); F19 Kiran Desai (tapped)", or the word "nobody";
 * - a split row gives both halves as "1: ... | 2: ...";
 * - the three not-a-blocker rows have no topic and no lists: nothing is posted for them.
 */

import {
  atlanticMonthOf,
  isoWeekOf,
  planAsksForWeek,
  type MatchingBeenThere,
  type MatchingBlocker,
  type MatchingHelper,
  type MatchingTopic,
  type PastAsk,
  type PlannedAsk,
} from '@/features/matching';
import { addDays } from '@/lib/clock';
import { loadConfig } from '@/lib/config';
import type { CsvRow } from '@/lib/csv';
import { readDataset } from '@/lib/dataset';

import { TEST_SECRETS } from '../../support/context';

/**
 * The run every dataset test is scored at: a Tuesday at the digest's hour (H8), in ISO week
 * 2026-W47 and in November in Atlantic time, the month of 55 of the 57 blockers. The run of the
 * week after, 24 November, is in the same month, so a blocker's first two asks fall in one
 * calendar month (E4).
 */
export const RUN_AT = new Date('2026-11-17T13:00:00.000Z');

const DAYS_PER_WEEK = 7;
const LIST_SEPARATOR = '; ';
const NOBODY = 'nobody';
/** "1: first half | 2: second half". The second half may be empty ("1: N2 | 2: "). */
const SPLIT_FORM = /^1: (.*) \| 2: ?(.*)$/;
/** The value of `in_starting_list` for a topic of the starting list (D1). */
const IN_STARTING_LIST = 'yes';
/** The value of `in_starting_list` for "Something else" (D7). */
const CATCH_ALL = 'catch-all';

/** One blocker of the dataset as a founder would post it: a whole row, or one half of a split. */
export interface DatasetCase {
  /** The name used in a failure message and as the blocker's id: `B03`, or `B30 part 1`. */
  readonly label: string;
  /** The row's `blocker_id`. */
  readonly rowId: string;
  /** True for one half of a two-problem row. */
  readonly isSplitHalf: boolean;
  /** The row's `month`, as `YYYY-MM`. */
  readonly month: string;
  /** The asker's company (`company_id` of the founders file). */
  readonly companyId: string;
  /**
   * The reference topic (`expected_topic`, or this half's entry in `split_topics`). Null for the
   * three rows that are too vague to place.
   */
  readonly topicId: string | null;
  /**
   * `also_acceptable_topic`: a second topic that is not wrong for the row, or null. It is written
   * once per row, so both halves of a split row carry the same one.
   */
  readonly alsoAcceptableTopicId: string | null;
  /** `should_say_not_sure = yes`: the tidy step would save the blocker as "not sure". */
  readonly isTopicNotSure: boolean;
  /** `N1`, `N2` or empty: the rows that should end up in the same new topic. */
  readonly newTopicGroup: string;
  /** `topic_rule_strong`, as the file writes each entry: "F22 Sofia Martel (solved)". */
  readonly fileStrong: readonly string[];
  /** `topic_rule_partial`, in the same form. */
  readonly filePartial: readonly string[];
  /** `person_would_pick`, as founder ids. Empty when a person would pick nobody. */
  readonly wouldPick: readonly string[];
  /** `person_would_accept`, as founder ids. */
  readonly wouldAccept: readonly string[];
}

/** The whole dataset, in the shapes the rule and the tests need. */
export interface MatchingDataset {
  /** All 39 topics of the topics file: the starting list, the reference answers, the catch-all. */
  readonly referenceTopics: readonly MatchingTopic[];
  /** The 27 topics the system starts with (D1): the 26 marked "yes" and "Something else". */
  readonly startingTopics: readonly MatchingTopic[];
  /** The 25 founders. Everyone may be asked: the dataset has no switches and no pilot list. */
  readonly helpers: readonly MatchingHelper[];
  /** The 40 been-there records. */
  readonly beenThere: readonly MatchingBeenThere[];
  /** Each founder's name by id, for writing an entry the way the file does. */
  readonly nameByFounder: ReadonlyMap<string, string>;
  /** One case per posted blocker or half, in file order. */
  readonly cases: readonly DatasetCase[];
  /** The rows with `is_a_blocker = no`: nothing is posted for them, so they give no case. */
  readonly notABlockerRowIds: readonly string[];
  /** How many rows each file has, so a test can say when the files changed. */
  readonly rowCounts: Readonly<Record<'founders' | 'topics' | 'beenThere' | 'blockers', number>>;
}

/** Reads a column that every row of the file has. An absent column is a changed file. */
function column(row: CsvRow, name: string): string {
  const value = row[name];
  if (value === undefined) throw new Error(`The dataset has no column "${name}".`);
  return value;
}

/** Reads "a; b; c" into its items. "nobody" and an empty field are both an empty list. */
function readList(value: string): string[] {
  const trimmed = value.trim();
  return trimmed === '' || trimmed === NOBODY ? [] : trimmed.split(LIST_SEPARATOR);
}

/** Reads "F04 Desmond Achebe; F05 Leila Rahimi" into founder ids. */
function readFounderIds(value: string): string[] {
  return readList(value).map((entry) => entry.split(' ')[0] ?? entry);
}

/**
 * Gives one half of a column of a split row. A column written once for the whole row (not in the
 * "1: ... | 2: ..." form) holds for both halves.
 */
function halfOf(value: string, part: 1 | 2): string {
  const halves = SPLIT_FORM.exec(value);
  if (halves === null) return value;
  return (part === 1 ? halves[1] : halves[2]) ?? '';
}

function toTopic(row: CsvRow): MatchingTopic {
  return {
    id: column(row, 'topic'),
    broadName: column(row, 'broad_topic'),
    isCatchAll: column(row, 'in_starting_list') === CATCH_ALL,
    // Every topic of the made-up dataset is on Laura's main list (30 Nov): none waits for staff.
    isActive: true,
    isListed: true,
  };
}

/** A record's `month` (`YYYY-MM`) as an instant: the rule only carries it into the reason. */
function toMonthStart(month: string): Date {
  return new Date(`${month}-01T12:00:00.000Z`);
}

function toBeenThereSource(word: string): MatchingBeenThere['source'] {
  if (word === 'solved' || word === 'replied' || word === 'tapped') return word;
  throw new Error(`The dataset has a been-there record with an unknown how_we_know: ${word}.`);
}

function toCase(
  row: CsvRow,
  part: 1 | 2 | null,
  companyByFounder: ReadonlyMap<string, string>,
): DatasetCase {
  const read = (name: string): string =>
    part === null ? column(row, name) : halfOf(column(row, name), part);
  const rowId = column(row, 'blocker_id');
  const companyId = companyByFounder.get(column(row, 'founder_id'));
  if (companyId === undefined) throw new Error(`${rowId} names a founder the dataset lacks.`);
  const splitTopics = column(row, 'split_topics').split(' | ');
  const topicId = part === null ? column(row, 'expected_topic') : (splitTopics[part - 1] ?? '');

  return {
    label: part === null ? rowId : `${rowId} part ${part}`,
    rowId,
    isSplitHalf: part !== null,
    month: column(row, 'month'),
    companyId,
    topicId: topicId === '' ? null : topicId,
    alsoAcceptableTopicId: column(row, 'also_acceptable_topic') || null,
    isTopicNotSure: column(row, 'should_say_not_sure') === 'yes',
    newTopicGroup: read('new_topic_group').trim(),
    fileStrong: readList(read('topic_rule_strong')),
    filePartial: readList(read('topic_rule_partial')),
    wouldPick: readFounderIds(read('person_would_pick')),
    wouldAccept: readFounderIds(read('person_would_accept')),
  };
}

/** Reads the four files and builds everything the matching dataset tests work from. */
export async function loadMatchingDataset(): Promise<MatchingDataset> {
  const { datasetDirectory } = loadConfig({ AI_SERVICE: 'standin' }, TEST_SECRETS);
  const [founders, topics, beenThere, blockers] = await Promise.all([
    readDataset(datasetDirectory, 'founders'),
    readDataset(datasetDirectory, 'topics'),
    readDataset(datasetDirectory, 'beenThere'),
    readDataset(datasetDirectory, 'blockers'),
  ]);

  const companyByFounder = new Map(
    founders.map((row) => [column(row, 'founder_id'), column(row, 'company_id')]),
  );
  const postedRows = blockers.filter((row) => column(row, 'is_a_blocker') === 'yes');

  return {
    referenceTopics: topics.map(toTopic),
    startingTopics: topics
      .filter((row) => [IN_STARTING_LIST, CATCH_ALL].includes(column(row, 'in_starting_list')))
      .map(toTopic),
    helpers: founders.map((row) => ({
      personId: column(row, 'founder_id'),
      companyId: column(row, 'company_id'),
      isAskable: true,
    })),
    beenThere: beenThere.map((row) => ({
      personId: column(row, 'founder_id'),
      topicId: column(row, 'topic'),
      source: toBeenThereSource(column(row, 'how_we_know')),
      happenedAt: toMonthStart(column(row, 'month')),
    })),
    nameByFounder: new Map(founders.map((row) => [column(row, 'founder_id'), column(row, 'name')])),
    cases: postedRows.flatMap((row) =>
      column(row, 'should_split') === 'yes'
        ? [toCase(row, 1, companyByFounder), toCase(row, 2, companyByFounder)]
        : [toCase(row, null, companyByFounder)],
    ),
    notABlockerRowIds: blockers
      .filter((row) => column(row, 'is_a_blocker') !== 'yes')
      .map((row) => column(row, 'blocker_id')),
    rowCounts: {
      founders: founders.length,
      topics: topics.length,
      beenThere: beenThere.length,
      blockers: blockers.length,
    },
  };
}

/**
 * The topic with the most been-there records in the dataset.
 *
 * A "not sure" blocker still has a topic in the system: the one its founder picked under "Topic:
 * pick one". The dataset names none for the three vague rows, so the tests give them this one.
 * It has the most founders to ask, so only the "not sure" mark can explain a result of nobody.
 */
export function busiestTopicId(dataset: MatchingDataset): string {
  const recordsByTopic = new Map<string, number>();
  for (const record of dataset.beenThere) {
    recordsByTopic.set(record.topicId, (recordsByTopic.get(record.topicId) ?? 0) + 1);
  }
  let busiest: { readonly topicId: string; readonly records: number } | null = null;
  for (const [topicId, records] of recordsByTopic) {
    // The id settles a tie, so the answer does not depend on the order of the file.
    const isBusier =
      busiest === null ||
      records > busiest.records ||
      (records === busiest.records && topicId < busiest.topicId);
    if (isBusier) busiest = { topicId, records };
  }
  if (busiest === null) throw new Error('The dataset has no been-there record.');
  return busiest.topicId;
}

/** What a case is turned into a blocker with. */
export interface BlockerOptions {
  /** When it was posted. Default: the day before the run, so the run is in its first week. */
  readonly postedAt?: Date;
  /** The topic to score it under, instead of the file's reference topic. */
  readonly topicId?: string;
}

/**
 * Turns a case into the shared, open blocker the rule is given. Its id is the case's label.
 *
 * Every blocker of the dataset is taken as shared (spec 06 J: "all taken as shared"), and none
 * has help yet.
 */
export function toBlocker(
  dataset: MatchingDataset,
  datasetCase: DatasetCase,
  options: BlockerOptions = {},
): MatchingBlocker {
  return {
    blockerId: datasetCase.label,
    companyId: datasetCase.companyId,
    topicId: options.topicId ?? datasetCase.topicId ?? busiestTopicId(dataset),
    isTopicNotSure: datasetCase.isTopicNotSure,
    postedAt: options.postedAt ?? addDays(RUN_AT, -1),
    hasHelp: false,
  };
}

/** Everyone the rule asks about ONE blocker when no other blocker competes for its helpers. */
export interface AskedAlone {
  /** Week 1's run: the best strong match, or nobody when there is none (M10; E1). */
  readonly firstRun: readonly PlannedAsk[];
  /**
   * Week 2's run, as it goes when week 1's founder has not said "I can help": the next strong
   * match, or a partial one when no strong one is left (E4). With week 1's it makes the
   * blocker's two asks of the month: both runs fall in the month of `RUN_AT`.
   */
  readonly secondRun: readonly PlannedAsk[];
  /** Every ask of every weekly run until nobody is left, in the order given out. */
  readonly everyRun: readonly PlannedAsk[];
}

/**
 * The most weekly runs `askAlone` makes for one blocker. A blocker gets two asks a calendar
 * month (E4) and a month has at most five Tuesdays, so every founder has been asked well before
 * five runs per founder.
 */
const MOST_RUNS_PER_FOUNDER = 5;

/**
 * Runs the rule week after week for one blocker on its own, feeding each run's ask back as a
 * past ask nobody answered, until nobody is left to ask. Nobody ever says "I can help", so over
 * the months the rule works through its whole list, one founder at a time and two a calendar
 * month (E1, E4): every strong match, then every partial one.
 *
 * With one blocker no founder is asked twice, so the cap of 2 a month per helper (E2) never
 * bites and the order is the rule's own: solved, replied, tapped, then id (E5).
 *
 * @param topics the topic list the system has: the 39 reference topics, or the starting list.
 */
export function askAlone(
  dataset: MatchingDataset,
  blocker: MatchingBlocker,
  topics: readonly MatchingTopic[],
): AskedAlone {
  const pastAsks: PastAsk[] = [];
  const asksByRun: PlannedAsk[][] = [];
  const mostRuns = dataset.helpers.length * MOST_RUNS_PER_FOUNDER;
  for (let run = 0; run < mostRuns; run += 1) {
    const now = addDays(RUN_AT, run * DAYS_PER_WEEK);
    const plan = planAsksForWeek({
      now,
      blockers: [blocker],
      topics,
      helpers: dataset.helpers,
      beenThere: dataset.beenThere,
      pastAsks,
    });
    // Nobody is left when a run past the blocker's first week asks nobody although the blocker
    // has had no ask yet in that calendar month: neither week 1's strong-only rule (M10) nor the
    // two asks a month (E4) can be what held the ask back.
    const month = atlanticMonthOf(now);
    const hadAskThisMonth = pastAsks.some((ask) => atlanticMonthOf(ask.askedAt) === month);
    if (run > 0 && plan.asks.length === 0 && !hadAskThisMonth) break;
    asksByRun.push([...plan.asks]);
    pastAsks.push(
      ...plan.asks.map((ask): PastAsk => ({
        blockerId: ask.blockerId,
        helperId: ask.helperId,
        askedAt: now,
        week: isoWeekOf(now),
        answer: 'none',
      })),
    );
  }
  return {
    firstRun: asksByRun[0] ?? [],
    secondRun: asksByRun[1] ?? [],
    everyRun: asksByRun.flat(),
  };
}

/** Writes an ask the way the file writes a list entry: "F22 Sofia Martel (solved)". */
export function toFileEntry(dataset: MatchingDataset, ask: PlannedAsk): string {
  const name = dataset.nameByFounder.get(ask.helperId) ?? 'a founder the dataset lacks';
  return `${ask.helperId} ${name} (${ask.reason.source})`;
}
