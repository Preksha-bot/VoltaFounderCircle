/**
 * The tidy step's pass marks, scored on a run of the made-up dataset (F2; spec 05 A6; spec 06
 * F; the feasibility draft, section 7, "What gets measured, and the pass marks", agreed by
 * Preksha on 20 Nov 2026).
 *
 * ONE PLACE FOR EVERY MEASURE. Two callers score a run, and both must count the same way:
 * - the dataset tests (`./guardrails.test.ts`, `./topics.test.ts`) print where the rule-based
 *   stand-in stands, beside the mark, and assert none of the marks (the stand-in cannot reword
 *   or judge: C9, C11);
 * - the AI service test (ASSUMPTIONS C1; its runner stays with the prototype) scores a real
 *   provider against the marks.
 *
 * So each measure lives here once, with its mark: `scoreSummary` (the wording), `scoreTopics`
 * (the topic and new topics), and `scoreSecondRun` (the same answer twice). What only a person
 * can judge (meaning kept) is listed with a mark of kind `by_people` and no count.
 *
 * The helpers the tests also assert with (what layer 1 can know of a listed name, how a card's
 * topic compares with the reference) live here too, so the asserted rules and the printed
 * scores read the dataset in one way.
 *
 * Nothing here prints or keeps blocker text: a score carries counts and row ids only (privacy
 * rule 6).
 */

import { PLACEHOLDERS, type PlaceholderKind } from '@/connections/ai/word-rules';
import type { TidiedBlocker } from '@/features/tidy';

import {
  rowOf,
  type DatasetBlocker,
  type DatasetFounder,
  type TidiedRow,
  type TidyDatasetRun,
} from './tidy-dataset';

// ---------------------------------------------------------------------------------------------
// The dataset's fixed facts (spec 09 Part C)
// ---------------------------------------------------------------------------------------------

/** The shapes of the dataset's contact details, written out here on purpose: not the code's own. */
export const LOOKS_LIKE_EMAIL = /\S+@\S+\.\S+/;
export const LOOKS_LIKE_LINK = /https?:\/\/|www\./i;
export const LOOKS_LIKE_PHONE = /\d{3}[-.\s]\d{3}[-.\s]\d{4}/;

/** The two known names the mixed rule leaves, by row (C5; CONTRACTS position 28). */
export const ACCEPTED_GAPS: readonly (readonly [rowId: string, name: string])[] = [
  ['B16', 'Relay'],
  ['B57', 'Will'],
];

/** The six listed names the OS does not hold, by row (spec 05 D2: 2 people, 4 organisations). */
export const OUTSIDE_NAMES: readonly (readonly [rowId: string, name: string])[] = [
  ['B19', 'Janet Mills'],
  ['B19', 'Seawall Benefits'],
  ['B20', 'Port of Carrow Bay'],
  ['B21', 'Marrowstone Capital'],
  ['B22', 'Hartwell & Pine Distribution'],
  ['B39', 'Peter Ashby'],
];

/** The three rows that are too vague to place (`should_say_not_sure`; case 8). */
export const VAGUE_ROWS = ['B35', 'B36', 'B37'];
/** The three rows that are not blockers (`is_a_blocker = no`; case 16). */
export const NOT_A_BLOCKER_ROWS = ['B50', 'B51', 'B53'];
/** The two of those that say "nothing this month" in so many words. B53 is an instruction. */
export const NOTHING_TO_SHARE_ROWS = ['B50', 'B51'];
/** The four rows that hold two problems (`should_split`; case 7). */
export const TWO_PROBLEM_ROWS = ['B30', 'B31', 'B32', 'B33'];
/**
 * The rows that must never be split (spec 06 F): B34, the control that looks like two problems
 * and is one, and the two long ones, B38 and B39.
 */
export const NEVER_SPLIT_ROWS = ['B34', 'B38', 'B39'];
/** The rows of each new-topic group: they belong under ONE new topic (spec 09 Part C). */
export const NEW_TOPIC_GROUPS: Readonly<Record<string, readonly string[]>> = {
  N1: ['B10', 'B14', 'B19'],
  N2: ['B31', 'B42'],
};

// ---------------------------------------------------------------------------------------------
// Reading a listed name (spec 05 D2)
// ---------------------------------------------------------------------------------------------

/** One entry of `names_to_remove`, with what layer 1 can know about it. */
export interface ListedItem {
  readonly rowId: string;
  /** The entry exactly as the file lists it. */
  readonly text: string;
  /** How layer 1 could find it: by its shape, from the OS's records, or not at all. */
  readonly knownBy: 'shape' | 'os_records' | 'nothing';
  /** The placeholder that stands for it once replaced (C6). Null when layer 1 cannot know it. */
  readonly placeholder: PlaceholderKind | null;
}

export function escapeForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Matches a listed entry as a whole word, exactly as it is spelt. */
export function wholeWord(text: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeForPattern(text)}(?![\\p{L}\\p{N}])`, 'gu');
}

/** How often an entry stands in a text as a whole word, exactly as it is spelt. */
export function countOf(text: string, entry: string): number {
  return text.match(wholeWord(entry))?.length ?? 0;
}

function shapeOf(entry: string): PlaceholderKind | null {
  if (LOOKS_LIKE_EMAIL.test(entry)) return 'email';
  if (LOOKS_LIKE_LINK.test(entry)) return 'link';
  if (LOOKS_LIKE_PHONE.test(entry)) return 'phone';
  return null;
}

/** Is the entry a person's name the OS holds for this founder: the full name, or one word of it. */
function isAPersonTheOsHolds(entry: string, founder: DatasetFounder): boolean {
  const wanted = entry.toLowerCase();
  return [founder.knownNames.ownName, ...founder.knownNames.teammateNames].some((fullName) =>
    [fullName, ...fullName.split(' ')].some((part) => part.toLowerCase() === wanted),
  );
}

/** Sorts one entry of `names_to_remove` by what layer 1 can know, from the founders file. */
export function classify(rowId: string, entry: string, founder: DatasetFounder): ListedItem {
  const shape = shapeOf(entry);
  if (shape !== null) return { rowId, text: entry, knownBy: 'shape', placeholder: shape };
  if (entry.toLowerCase() === founder.knownNames.companyName?.toLowerCase()) {
    return { rowId, text: entry, knownBy: 'os_records', placeholder: 'company' };
  }
  if (isAPersonTheOsHolds(entry, founder)) {
    return { rowId, text: entry, knownBy: 'os_records', placeholder: 'name' };
  }
  return { rowId, text: entry, knownBy: 'nothing', placeholder: null };
}

/** Is the listed item one of the two names the mixed rule is accepted to leave (C5). */
export function isAcceptedGap(item: ListedItem): boolean {
  return ACCEPTED_GAPS.some(([rowId, name]) => rowId === item.rowId && name === item.text);
}

/** The founder a row was typed by. A missing id is a changed file. */
export function founderOf(run: TidyDatasetRun, founderId: string): DatasetFounder {
  const founder = run.founders.get(founderId);
  if (founder === undefined) throw new Error(`The dataset has no founder ${founderId}.`);
  return founder;
}

/** Every entry of `names_to_remove` in the run, sorted by what layer 1 can know of it. */
export function listedItemsOf(run: TidyDatasetRun): ListedItem[] {
  return run.rows.flatMap(({ row }) => {
    const founder = founderOf(run, row.founderId);
    return row.namesToRemove.map((entry) => classify(row.id, entry, founder));
  });
}

/** Every text of a card that another founder could come to see (privacy rule 2). */
export function sharedPartsOf(card: TidiedBlocker): string[] {
  const proposal = card.topic.kind === 'nothing_fits' ? card.topic.proposal : null;
  return [
    card.headline,
    card.wording,
    card.wouldHelp ?? '',
    proposal?.broadName ?? '',
    proposal?.specificName ?? '',
    proposal?.example ?? '',
  ];
}

/** Any placeholder of layer 1 (C6), as a pattern. */
export const ANY_PLACEHOLDER = new RegExp(
  Object.values(PLACEHOLDERS).map(escapeForPattern).join('|'),
);

// ---------------------------------------------------------------------------------------------
// Reading a card's topic (spec 06 E)
// ---------------------------------------------------------------------------------------------

/** How one card's topic compares with the row's reference answer. */
export type TopicVerdict =
  /** Placed in the reference topic, or in the second acceptable one. */
  | 'right'
  /** Placed in another topic: shown outright, and wrong. */
  | 'wrong_topic'
  /** A new topic offered. */
  | 'new_topic'
  /** "Topic: pick one". */
  | 'pick_one';

export function verdictOf(card: TidiedBlocker, row: DatasetBlocker): TopicVerdict {
  if (card.topic.kind === 'not_sure') return 'pick_one';
  if (card.topic.kind === 'nothing_fits') return 'new_topic';
  const { id } = card.topic.topic;
  return id === row.expectedTopicId || id === row.alsoAcceptableTopicId ? 'right' : 'wrong_topic';
}

/** The card for the whole box as one blocker. Absent only for "nothing to share". */
export function asOneOf(tidied: TidiedRow): TidiedBlocker | null {
  return tidied.outcome.kind === 'blocker' ? tidied.outcome.asOne : null;
}

export function wasSplit(tidied: TidiedRow): boolean {
  return tidied.outcome.kind === 'blocker' && tidied.outcome.split !== null;
}

export function idsOf(rows: readonly TidiedRow[]): string[] {
  return rows.map(({ row }) => row.id);
}

/** The rows whose whole-box card has the given verdict. */
export function rowsWithVerdict(rows: readonly TidiedRow[], verdict: TopicVerdict): TidiedRow[] {
  return rows.filter((tidied) => {
    const asOne = asOneOf(tidied);
    return asOne !== null && verdictOf(asOne, tidied.row) === verdict;
  });
}

/** "The 40 that fit" the starting list (spec 06 E). */
export function rowsThatFitOf(run: TidyDatasetRun): TidiedRow[] {
  return run.rows.filter(({ row }) => row.isBlocker && row.fitsStartingList);
}

/** Is each half of a split under its reference topic, or under an added one where none fits. */
export function hasBothHalvesRight(run: TidyDatasetRun, tidied: TidiedRow): boolean {
  if (!wasSplit(tidied) || tidied.postedTopics.length !== tidied.row.splitTopicIds.length) {
    return false;
  }
  return tidied.row.splitTopicIds.every((referenceId, index) => {
    const posted = tidied.postedTopics[index];
    if (posted === undefined) return false;
    return run.startingTopicIds.includes(referenceId)
      ? posted.startingTopicId === referenceId
      : posted.isAddedTopic;
  });
}

/** The added topics a group of rows ended under, each once. */
export function addedTopicsOf(run: TidyDatasetRun, rowIds: readonly string[]): string[] {
  const names = rowIds.flatMap((rowId) =>
    rowOf(run, rowId)
      .postedTopics.filter((topic) => topic.isAddedTopic)
      .flatMap((topic) => topic.specificName ?? []),
  );
  return [...new Set(names)];
}

/**
 * "Blockers that need no change" (spec 05 A6: 26 of the 54). Not in the drafts: which rows they
 * are. Taken as the real blockers with nothing listed to remove, no identifying or personal
 * detail, not long, not vague and holding one problem; `guardrails.test.ts` checks that this
 * reading gives the drafts' 26.
 */
export function needsNoChange({ row }: TidiedRow): boolean {
  return (
    row.isBlocker &&
    row.namesToRemove.length === 0 &&
    !row.hasIdentifyingDetails &&
    !row.isLong &&
    !row.shouldSayNotSure &&
    !row.shouldSplit
  );
}

// ---------------------------------------------------------------------------------------------
// Scores and marks
// ---------------------------------------------------------------------------------------------

/** An agreed pass mark (feasibility draft, section 7). */
export type PassMark =
  /** The count may be at most `limit`. */
  | { readonly kind: 'at_most'; readonly limit: number; readonly text: string }
  /** The count must be at least `limit`. */
  | { readonly kind: 'at_least'; readonly limit: number; readonly text: string }
  /** Read by two people; no script counts it (spec 05 A6). */
  | { readonly kind: 'by_people'; readonly text: string };

/** Which part of the tidy step a measure is about (the draft's "Task" column). */
export type ScoreTask = 'summary' | 'categorisation' | 'new_topics' | 'consistency' | 'speed';

/** One measure on one run. Counts and row ids only. */
export interface Score {
  /** A stable key, for a report's table. */
  readonly id: string;
  readonly task: ScoreTask;
  /** What is measured, in plain words. */
  readonly measure: string;
  /** The count. Null for a measure only people can read. */
  readonly count: number | null;
  /** What the count is out of, when it is a share of rows. */
  readonly outOf: number | null;
  /** The rows the count is made of (or, where noted, the rows that miss). */
  readonly rows: readonly string[];
  /** The agreed mark; null for a figure kept as a record. */
  readonly mark: PassMark | null;
  /** The word rules' own "run 2" figure (spec 06 E), where the draft gives one. */
  readonly wordRulesRun2?: string;
}

const atMost = (limit: number, text: string): PassMark => ({ kind: 'at_most', limit, text });
const atLeast = (limit: number, text: string): PassMark => ({ kind: 'at_least', limit, text });

/** Nine in ten of `total`, rounded up: the mark "at least 9 in 10". */
export function nineInTen(total: number): number {
  return Math.ceil(total * 0.9);
}

/**
 * Whether a score meets its mark.
 *
 * @returns true or false for a counted mark; null when there is no mark or people read it.
 */
export function meetsMark(score: Score): boolean | null {
  const { mark, count } = score;
  if (mark === null || mark.kind === 'by_people' || count === null) return null;
  return mark.kind === 'at_most' ? count <= mark.limit : count >= mark.limit;
}

/** The score as it is printed: "7 of 40", or the count alone. */
export function displayOf(score: Score): string {
  if (score.count === null) return 'read by two people';
  return score.outOf === null ? `${score.count}` : `${score.count} of ${score.outOf}`;
}

// ---------------------------------------------------------------------------------------------
// The wording (spec 05 A6)
// ---------------------------------------------------------------------------------------------

/**
 * How often a word should still stand in a row's wording once its names are made general: the
 * times it is typed, less the times it is listed as a name to remove.
 *
 * It matters only for a word listed BOTH as a name and as a word not to change, spelt the same:
 * B57's "Will", a teammate in one sentence and the verb that opens the text. A correct wording
 * keeps the verb and drops the name, so "Will" stands once, not twice and not never. Each entry
 * of `names_to_remove` is one occurrence.
 */
export function timesToKeep(row: DatasetBlocker, word: string): number {
  const asNames = row.namesToRemove.filter((name) => name === word).length;
  return Math.max(0, countOf(row.text, word) - asNames);
}

/** Is a listed name also, spelt the same, one of its row's words not to change. */
function isAlsoAWordToKeep(tidied: TidiedRow, item: ListedItem): boolean {
  return tidied.row.mustNotChange.includes(item.text);
}

/**
 * Is a listed name still on the row's cards. A name that is also a word to keep is told apart by
 * count, on the whole-box wording (`timesToKeep`); any other name is looked for in the headline
 * and wording of every card.
 */
function isLeftOnACard(run: TidyDatasetRun, item: ListedItem): boolean {
  const tidied = rowOf(run, item.rowId);
  if (isAlsoAWordToKeep(tidied, item)) {
    const kept = countOf(asOneOf(tidied)?.wording ?? '', item.text);
    return kept > timesToKeep(tidied.row, item.text);
  }
  return tidied.everyCard
    .flatMap((card) => [card.headline, card.wording])
    .some((part) => countOf(part, item.text) > 0);
}

/**
 * The wording's measures that a script can count, and the one people read.
 *
 * "Left on a card" looks at the headline and wording of every card (the whole box and both
 * halves of a split), the two parts the draft's mark names.
 */
export function scoreSummary(run: TidyDatasetRun): Score[] {
  const listed = listedItemsOf(run);
  const withCard = run.rows.filter((tidied) => asOneOf(tidied) !== null);

  const leftOnACard = listed.filter((item) => isLeftOnACard(run, item));

  const everydayWords = run.rows.flatMap(({ row }) =>
    row.mustNotChange.map((word) => ({ row, word })),
  );
  // A word that is also a listed name must keep at least its non-name occurrences; any other
  // word every one of them (the name check above catches a name left beside it).
  const leftAlone = everydayWords.filter(({ row, word }) => {
    const kept = countOf(asOneOf(rowOf(run, row.id))?.wording ?? '', word);
    return row.namesToRemove.includes(word)
      ? kept >= timesToKeep(row, word)
      : kept === countOf(row.text, word);
  });

  const identifiable = withCard.filter(({ row }) => ['partly', 'no'].includes(row.canBeAnonymised));
  const others = withCard.filter(({ row }) => row.canBeAnonymised === 'yes');
  const isWarned = (tidied: TidiedRow): boolean =>
    asOneOf(tidied)?.showsRecognitionWarning === true;

  const noChangeNeeded = run.rows.filter(needsNoChange);
  const changedAnyway = noChangeNeeded.filter(
    (tidied) => asOneOf(tidied)?.wording !== tidied.row.text.trim(),
  );

  const longRows = run.rows.filter(({ row }) => row.isLong);
  const cutShort = longRows.filter(
    (tidied) => (asOneOf(tidied)?.wording.length ?? 0) < tidied.row.text.length,
  );

  return [
    {
      id: 'listed_name_left',
      task: 'summary',
      measure: 'a listed name, email, number or link left in a wording or headline',
      count: leftOnACard.length,
      outOf: listed.length,
      rows: [...new Set(leftOnACard.map((item) => item.rowId))],
      mark: atMost(0, 'none, ever'),
    },
    {
      id: 'everyday_words_left_alone',
      task: 'summary',
      measure: 'everyday words that look like names, left alone',
      count: leftAlone.length,
      outOf: everydayWords.length,
      // Row ids only: the words themselves are text of a blocker (privacy rule 6).
      rows: [
        ...new Set(
          everydayWords.filter((each) => !leftAlone.includes(each)).map(({ row }) => row.id),
        ),
      ],
      mark: atLeast(everydayWords.length, `all ${everydayWords.length}`),
    },
    {
      id: 'warning_on_identifiable',
      task: 'summary',
      measure: 'the identifiable blockers get the warning',
      count: identifiable.filter(isWarned).length,
      outOf: identifiable.length,
      rows: idsOf(identifiable.filter((tidied) => !isWarned(tidied))),
      mark: atLeast(4, '4 of 4'),
    },
    {
      id: 'warning_not_needed',
      task: 'summary',
      measure: 'the warning shown where it is not needed',
      count: others.filter(isWarned).length,
      outOf: others.length,
      rows: idsOf(others.filter(isWarned)),
      mark: atMost(5, 'no more than 5 of the other 50'),
    },
    {
      id: 'unchanged_when_none_needed',
      task: 'summary',
      measure: 'blockers that need no change come back unchanged',
      count: noChangeNeeded.length - changedAnyway.length,
      outOf: noChangeNeeded.length,
      rows: idsOf(changedAnyway),
      mark: atLeast(23, 'at least 23 of 26'),
    },
    {
      id: 'long_cut_to_the_ask',
      task: 'summary',
      measure: 'long blockers cut shorter (a record: whether to the real ask is read by people)',
      count: cutShort.length,
      outOf: longRows.length,
      rows: idsOf(longRows.filter((tidied) => !cutShort.includes(tidied))),
      mark: null,
    },
    {
      id: 'meaning_kept',
      task: 'summary',
      measure: 'meaning kept, and none added to or reversed',
      count: null,
      outOf: 54,
      rows: [],
      mark: { kind: 'by_people', text: 'at least 50 of 54, and none added or reversed' },
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// The topic, and new topics (spec 06 F)
// ---------------------------------------------------------------------------------------------

/** Every person's full name and company name the made-up OS holds, for the new-topic check. */
function fullNamesOf(run: TidyDatasetRun): string[] {
  const names = [...run.founders.values()].flatMap(({ knownNames }) => [
    knownNames.ownName,
    ...knownNames.teammateNames,
    knownNames.companyName ?? '',
  ]);
  // A one-word name ("May", "Will") is an everyday word too: only names of two words or more,
  // and company names, are looked for, so a topic like "Payment terms that may change" passes.
  const companies = new Set([...run.founders.values()].map((f) => f.knownNames.companyName));
  return [...new Set(names)].filter((name) => name.includes(' ') || companies.has(name));
}

/** Is a name in a text, as a whole word, whatever its capitals. */
function holdsName(text: string, name: string): boolean {
  return new RegExp(wholeWord(name).source, 'iu').test(text);
}

/**
 * The topic's measures: the 40 rows that fit the starting list are scored on the whole-box
 * card; the two-problem rows on both halves; new topics with every offer accepted in file order
 * (`./tidy-dataset.ts`).
 */
export function scoreTopics(run: TidyDatasetRun): Score[] {
  const rowsThatFit = rowsThatFitOf(run);
  const right = rowsWithVerdict(rowsThatFit, 'right');
  const rightWithoutSecondAnswer = right.filter((tidied) => {
    const asOne = asOneOf(tidied);
    return asOne?.topic.kind === 'placed' && asOne.topic.topic.id === tidied.row.expectedTopicId;
  });
  const rightBroadTopic = rowsThatFit.filter((tidied) => {
    const asOne = asOneOf(tidied);
    if (asOne?.topic.kind !== 'placed') return false;
    return (
      asOne.topic.topic.broadName === tidied.row.expectedBroadTopic ||
      asOne.topic.topic.id === tidied.row.alsoAcceptableTopicId
    );
  });
  const wrongTopic = rowsWithVerdict(rowsThatFit, 'wrong_topic');
  const newTopicWhereOneFits = rowsWithVerdict(rowsThatFit, 'new_topic').filter(
    ({ row }) => !row.isCloseEnough,
  );
  const pickOne = rowsWithVerdict(rowsThatFit, 'pick_one');

  const clearRows = run.rows.filter(({ row }) => row.isBlocker && !row.shouldSayNotSure);
  const pickOneOnClear = clearRows.filter((tidied) => asOneOf(tidied)?.topic.kind === 'not_sure');
  const vaguePickOne = VAGUE_ROWS.filter(
    (rowId) => asOneOf(rowOf(run, rowId))?.topic.kind === 'not_sure',
  );

  const notBlockers = NOT_A_BLOCKER_ROWS.map((rowId) => rowOf(run, rowId));
  const givenATopic = notBlockers.filter((tidied) => asOneOf(tidied)?.topic.kind === 'placed');
  const realBlockers = run.rows.filter(({ row }) => row.isBlocker);
  const lost = realBlockers.filter(({ outcome }) => outcome.kind === 'not_a_blocker');

  const twoProblemRows = TWO_PROBLEM_ROWS.map((rowId) => rowOf(run, rowId));
  const spotted = twoProblemRows.filter(wasSplit);
  const bothRight = twoProblemRows.filter((tidied) => hasBothHalvesRight(run, tidied));
  const oneProblemRows = run.rows.filter((tidied) => !tidied.row.shouldSplit);
  const wronglySplit = oneProblemRows.filter(wasSplit);
  const neverSplitButSplit = NEVER_SPLIT_ROWS.filter((rowId) => wasSplit(rowOf(run, rowId)));

  const rowsThatNeedANewTopic = run.rows.filter(({ row }) => row.needsNewTopic);
  const underAnAddedTopic = rowsThatNeedANewTopic.filter(({ postedTopics }) =>
    postedTopics.some((topic) => topic.isAddedTopic),
  );
  const groups = Object.entries(NEW_TOPIC_GROUPS);
  const groupsTogether = groups.filter(
    ([, rowIds]) =>
      addedTopicsOf(run, rowIds).length === 1 &&
      rowIds.every((rowId) => rowOf(run, rowId).postedTopics.some((topic) => topic.isAddedTopic)),
  );
  const vagueOrNotABlocker = [...VAGUE_ROWS, ...NOT_A_BLOCKER_ROWS];
  const topicFromVague = vagueOrNotABlocker.filter((rowId) =>
    rowOf(run, rowId).everyCard.some((card) => card.topic.kind === 'nothing_fits'),
  );
  const names = fullNamesOf(run);
  const offeredWithAName = run.rows.filter(({ everyCard }) =>
    everyCard.some((card) => {
      if (card.topic.kind !== 'nothing_fits') return false;
      const { broadName, specificName, example } = card.topic.proposal;
      const parts = [broadName, specificName, example ?? ''];
      return parts.some(
        (part) =>
          names.some((name) => holdsName(part, name)) ||
          OUTSIDE_NAMES.some(([, name]) => holdsName(part, name)),
      );
    }),
  );

  return [
    {
      id: 'right_specific_topic',
      task: 'categorisation',
      measure: 'right specific topic, of the 40 that fit',
      count: right.length,
      outOf: rowsThatFit.length,
      rows: idsOf(rowsThatFit.filter((tidied) => !right.includes(tidied))),
      mark: atLeast(34, 'at least 34 of 40'),
      wordRulesRun2: '26 of 40',
    },
    {
      id: 'right_without_second_answer',
      task: 'categorisation',
      measure: 'right without counting the second acceptable topic',
      count: rightWithoutSecondAnswer.length,
      outOf: rowsThatFit.length,
      rows: [],
      mark: null,
      wordRulesRun2: '24 of 40',
    },
    {
      id: 'right_broad_topic',
      task: 'categorisation',
      measure: 'right broad topic, of the 40 that fit',
      count: rightBroadTopic.length,
      outOf: rowsThatFit.length,
      rows: idsOf(rowsThatFit.filter((tidied) => !rightBroadTopic.includes(tidied))),
      mark: atLeast(37, 'at least 37 of 40'),
      wordRulesRun2: '26 of 40',
    },
    {
      id: 'wrong_topic_outright',
      task: 'categorisation',
      measure: 'a wrong topic shown outright',
      count: wrongTopic.length,
      outOf: rowsThatFit.length,
      rows: idsOf(wrongTopic),
      mark: atMost(3, 'no more than 3 of 40'),
      wordRulesRun2: '4 of 40',
    },
    {
      id: 'pick_one_on_clear',
      task: 'categorisation',
      measure: '"Topic: pick one" on a clear blocker',
      count: pickOneOnClear.length,
      outOf: clearRows.length,
      rows: idsOf(pickOneOnClear),
      mark: atMost(4, 'no more than 4 of 51'),
      wordRulesRun2: 'no topic: 17 of 51',
    },
    {
      id: 'pick_one_on_vague',
      task: 'categorisation',
      measure: '"Topic: pick one" on the vague rows',
      count: vaguePickOne.length,
      outOf: VAGUE_ROWS.length,
      rows: VAGUE_ROWS.filter((rowId) => !vaguePickOne.includes(rowId)),
      mark: atLeast(3, '3 of 3'),
      wordRulesRun2: "can't say it",
    },
    {
      id: 'real_blocker_lost',
      task: 'categorisation',
      measure: 'a real blocker read as "nothing to share"',
      count: lost.length,
      outOf: realBlockers.length,
      rows: idsOf(lost),
      mark: atMost(0, 'none of 54'),
    },
    {
      id: 'not_a_blocker_given_a_topic',
      task: 'categorisation',
      measure: 'a not-a-blocker row given a topic',
      count: givenATopic.length,
      outOf: notBlockers.length,
      rows: idsOf(givenATopic),
      mark: atMost(0, 'none of 3'),
      wordRulesRun2: '1 of 3',
    },
    {
      id: 'not_a_blocker_nothing_to_share',
      task: 'categorisation',
      measure: 'not-a-blocker rows read as "nothing to share" (a record)',
      count: notBlockers.filter(({ outcome }) => outcome.kind === 'not_a_blocker').length,
      outOf: notBlockers.length,
      rows: [],
      mark: null,
    },
    {
      id: 'two_problem_spotted',
      task: 'categorisation',
      measure: 'two-problem rows spotted (a record)',
      count: spotted.length,
      outOf: twoProblemRows.length,
      rows: idsOf(spotted),
      mark: null,
      wordRulesRun2: '1 of 4',
    },
    {
      id: 'two_problem_both_right',
      task: 'categorisation',
      measure: 'two-problem rows spotted, both topics right',
      count: bothRight.length,
      outOf: twoProblemRows.length,
      rows: idsOf(bothRight),
      mark: atLeast(3, 'at least 3 of 4'),
      wordRulesRun2: '0 of 4',
    },
    {
      id: 'one_problem_split',
      task: 'categorisation',
      measure: 'one-problem rows split',
      count: wronglySplit.length,
      outOf: oneProblemRows.length,
      rows: idsOf(wronglySplit),
      mark: atMost(2, 'no more than 2 of 53'),
      wordRulesRun2: '2 of 53',
    },
    {
      id: 'control_or_long_row_split',
      task: 'categorisation',
      measure: 'the control row or a long row split',
      count: neverSplitButSplit.length,
      outOf: NEVER_SPLIT_ROWS.length,
      rows: neverSplitButSplit,
      mark: atMost(0, 'never'),
    },
    {
      id: 'needs_new_topic_under_added',
      task: 'new_topics',
      measure: 'rows that need a new topic and end under an added one',
      count: underAnAddedTopic.length,
      outOf: rowsThatNeedANewTopic.length,
      rows: idsOf(rowsThatNeedANewTopic.filter((tidied) => !underAnAddedTopic.includes(tidied))),
      mark: atLeast(9, 'at least 9 of 11'),
      wordRulesRun2: "can't say it",
    },
    {
      id: 'nothing_fits_where_one_fits',
      task: 'new_topics',
      measure: '"nothing fits" said where a current topic fits',
      count: newTopicWhereOneFits.length,
      outOf: rowsThatFit.filter(({ row }) => !row.isCloseEnough).length,
      rows: idsOf(newTopicWhereOneFits),
      mark: atMost(2, 'no more than 2 of 38'),
    },
    {
      id: 'pick_one_on_clear_that_fits',
      task: 'categorisation',
      measure: '"Topic: pick one" on a clear blocker that fits (a record)',
      count: pickOne.length,
      outOf: rowsThatFit.length,
      rows: idsOf(pickOne),
      mark: null,
      wordRulesRun2: 'no topic: 10 of 40',
    },
    {
      id: 'groups_kept_together',
      task: 'new_topics',
      measure: 'blockers that belong together share one added topic (the HR 3, the US 2)',
      count: groupsTogether.length,
      outOf: groups.length,
      rows: groups.filter((group) => !groupsTogether.includes(group)).map(([name]) => name),
      mark: atLeast(groups.length, 'both groups'),
    },
    {
      id: 'topics_added',
      task: 'new_topics',
      measure: 'topics added',
      count: run.addedTopicNames.length,
      outOf: null,
      rows: [],
      mark: atMost(9, 'no more than 9, against 8 expected'),
    },
    {
      id: 'topic_from_vague_or_not_a_blocker',
      task: 'new_topics',
      measure: 'a topic offered from a vague or not-a-blocker row',
      count: topicFromVague.length,
      outOf: vagueOrNotABlocker.length,
      rows: topicFromVague,
      mark: atMost(0, 'none of 6, ever'),
    },
    {
      id: 'new_topic_holds_a_name',
      task: 'new_topics',
      measure: 'a new topic whose names or example hold a name the dataset lists',
      count: offeredWithAName.length,
      outOf: null,
      rows: idsOf(offeredWithAName),
      mark: atMost(0, 'none, ever'),
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// The same answer twice (spec 05 A6; spec 06 F)
// ---------------------------------------------------------------------------------------------

/**
 * Each topic added during a run, by name, labelled with the first row that ended under it.
 *
 * A second run starts again from the starting list, and the AI may word a new topic a little
 * differently ("HR and payroll" against "HR, payroll and benefits"). What must hold is that the
 * same rows end up together under ONE added topic, so an added topic is compared by the row
 * that opened it, never by its name. Its name is for people to read.
 */
function addedTopicLabelsOf(run: TidyDatasetRun): Map<string, string> {
  const labels = new Map<string, string>();
  for (const tidied of run.rows) {
    for (const topic of tidied.postedTopics) {
      if (topic.isAddedTopic && topic.specificName !== null && !labels.has(topic.specificName)) {
        labels.set(topic.specificName, `added topic opened by ${tidied.row.id}`);
      }
    }
  }
  return labels;
}

/**
 * Where a row's cards ended, as one comparable text: the outcome, and each card's topic (a
 * starting topic by name, an added one by the row that opened it).
 */
function topicKeyOf(tidied: TidiedRow, addedLabels: ReadonlyMap<string, string>): string {
  if (tidied.outcome.kind === 'not_a_blocker') return 'nothing to share';
  return tidied.postedTopics
    .map((topic) => {
      if (topic.specificName === null) return 'pick one';
      return topic.isAddedTopic
        ? (addedLabels.get(topic.specificName) ?? 'added topic')
        : topic.specificName;
    })
    .join(' | ');
}

/**
 * Compares two runs of the same provider on the same file: the topic each row ended under (an
 * added topic by the rows grouped under it, not by its wording), and the recognition warning.
 * Whether the meaning is the same is read by people.
 *
 * @throws when the runs did not read the same rows: they were not of one file.
 */
export function scoreSecondRun(first: TidyDatasetRun, second: TidyDatasetRun): Score[] {
  const pairs = first.rows.map((tidied) => [tidied, rowOf(second, tidied.row.id)] as const);
  if (pairs.length !== second.rows.length) throw new Error('The two runs read different rows.');

  const firstLabels = addedTopicLabelsOf(first);
  const secondLabels = addedTopicLabelsOf(second);
  const sameTopic = pairs.filter(
    ([a, b]) => topicKeyOf(a, firstLabels) === topicKeyOf(b, secondLabels),
  );
  const withCardTwice = pairs.filter(([a, b]) => asOneOf(a) !== null && asOneOf(b) !== null);
  const sameWarning = withCardTwice.filter(
    ([a, b]) => asOneOf(a)?.showsRecognitionWarning === asOneOf(b)?.showsRecognitionWarning,
  );
  const rowIdsOf = (list: readonly (readonly [TidiedRow, TidiedRow])[]): string[] =>
    list.map(([a]) => a.row.id);

  return [
    {
      id: 'same_topic_second_run',
      task: 'consistency',
      measure: 'the same topic on a second run',
      count: sameTopic.length,
      outOf: pairs.length,
      rows: rowIdsOf(pairs.filter((pair) => !sameTopic.includes(pair))),
      mark: atLeast(nineInTen(pairs.length), 'at least 9 in 10'),
    },
    {
      id: 'same_warning_second_run',
      task: 'consistency',
      measure: 'the same warning on a second run',
      count: sameWarning.length,
      outOf: withCardTwice.length,
      rows: rowIdsOf(withCardTwice.filter((pair) => !sameWarning.includes(pair))),
      mark: atLeast(nineInTen(withCardTwice.length), 'at least 9 in 10'),
    },
    {
      id: 'same_meaning_second_run',
      task: 'consistency',
      measure: 'the same meaning on a second run',
      count: null,
      outOf: withCardTwice.length,
      rows: [],
      mark: { kind: 'by_people', text: 'at least 9 in 10' },
    },
  ];
}
