/**
 * The matching rule against the made-up dataset: does it ask who a PERSON would pick (F7; spec 06
 * K, L; spec 09 Part C; Laura 20 Nov, L3).
 *
 * THE RE-COUNT (26 Nov). The five pass marks of spec 06 L were agreed on 20 Nov, when the rule
 * asked up to three strong matches in a blocker's first week. Since 23 Nov a blocker is put to
 * two founders over a month, one at a time, the second widening to partial matches (E1, E4), and
 * spec 06 says its figures "have NOT been re-counted". This file is the re-count. It scores the
 * rule ALONE, with PERFECT TOPICS (every blocker under its reference topic, all 39 topics on the
 * list), counting "asked" two ways (`pick-scores.ts`): the first ask, and both asks.
 *
 * What is asserted as a MARK, and why only that (each test name says which count it is):
 * - "No ask for a not-a-blocker, too-vague or fits-nothing blocker: none of 10". The rule alone
 *   is expected to meet it, in any week and on any topic list, and does.
 * - The two "no more than" marks, on asking someone a person would NOT pick, for THE FIRST ASK.
 *   Week 1 asks a strong match only, which is what those two marks were set on.
 * - The two "at least" marks, on asking a person's pick, for BOTH ASKS. A pick who is second on
 *   the rule's list is asked in week 2, so a month's two asks are what these two marks can be
 *   held against. They were set three below a score counted over three asks; with two asks the
 *   rule clears "every pick" by one blocker.
 *
 * What is asserted as a RECORD, not a mark: every re-counted figure, pinned as counted, so a
 * change to the rule or to the dataset shows up here. Among them are the marks the rule does NOT
 * meet under the other count: "every pick is asked" with one ask (it cannot be, when a person
 * picks two founders), and the two "no more than" marks once the second ask is counted (it goes
 * to a partial match whenever no strong one is left, and a person rarely picks a partial match).
 * Those are pinned as figures only. No test asserts that a mark is MISSED: a change that made the
 * rule meet one is then a new figure to record, not a rule that was broken.
 * Which count each mark is held against needs agreeing again; the report to the lead has the
 * figures.
 *
 * What is printed and NOT asserted:
 * - Every score of spec 06 K, beside the draft's own figure, for both topic lists.
 * - The same scores on the STARTING LIST ALONE, where no new topic is ever added: eleven
 *   blockers need a topic the list does not have, and adding it is the tidy step's work.
 * - The marks on topics the tidy step placed (that needs the AI seam: the tidy feature's dataset
 *   test and the lead's gate), and the line "AI counts as needed" (spec 06 L), which is a mark
 *   for adding an AI judge, not for this rule (spec 06 M7).
 *
 * The picks are one person's judgement (spec 06 K; spec 09 O7).
 *
 * To read the printed lines when every test passes:
 * `npx vitest run tests/dataset/matching --silent=false`.
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { consoleLogger } from '@/lib/logger';

import { loadMatchingDataset, type DatasetCase, type MatchingDataset } from './matching-dataset';
import {
  scoreCase,
  scorePicks,
  type AskedScores,
  type PickScores,
  type TopicListVariant,
} from './pick-scores';

// The rule reads no setting. The settings feature is another builder's, so it is replaced here
// and must not be reached (CONTRACTS section 0, rule 3).
vi.mock('@/features/settings', () => ({
  listDigestPreferencesForJob: () => {
    throw new Error('The matching rule must not read the settings.');
  },
}));

/** The agreed pass marks of spec 06 L (Preksha, 20 Nov), set when week 1 asked up to three. */
const MARKS = {
  atLeastOnePickAsked: 30,
  everyPickAsked: 29,
  wrongPersonAskedAtMost: 11,
  pickNobodyWrongPersonAskedAtMost: 2,
} as const;

/** Spec 06 L: three not-a-blocker rows, three too-vague rows and four that fit no topic. */
const BLOCKERS_THAT_MUST_GET_NO_ASK = 10;

/**
 * The re-count with perfect topics, counting week 1's ask alone (26 Nov). A record, not marks.
 * The draft's figures for the same measures, with up to three asked: 33 and 32 of 37, 11 of 50,
 * 2 of 13, and 70 asks (49 to a pick, 8 to an acceptable, 13 to neither).
 */
const FIRST_ASK_RECOUNT: AskedScores = {
  atLeastOnePickAsked: 30,
  everyPickAsked: 17,
  wrongPersonAsked: 7,
  pickNobodyWrongPersonAsked: 2,
  asks: 41,
  asksToAPick: 30,
  asksToAnAcceptable: 4,
  asksToNeither: 7,
  asksToAStrongMatch: 41,
  asksToAPartialMatch: 0,
};

/** The re-count with perfect topics, counting week 1's ask and week 2's. A record, not marks. */
const BOTH_ASKS_RECOUNT: AskedScores = {
  atLeastOnePickAsked: 34,
  everyPickAsked: 30,
  wrongPersonAsked: 26,
  pickNobodyWrongPersonAsked: 5,
  asks: 82,
  asksToAPick: 47,
  asksToAnAcceptable: 6,
  asksToNeither: 29,
  asksToAStrongMatch: 62,
  asksToAPartialMatch: 20,
};

/**
 * The figures of spec 06 K that describe the rule's LISTS, not who a run asks. They do not
 * depend on how many founders are asked, so the draft's own figures still hold and are asserted.
 */
const LISTS_AS_IN_THE_DRAFT = {
  everyPickInStrongList: 32,
  strongListOfTwoOrFewer: 30,
  pickNobodyButStrongMatch: 5,
  partialPlaces: 108,
  partialPlacesWithAPick: 1,
  partialPlacesWithAnAcceptable: 1,
  withClearPickHalvesIncluded: 41,
  everyPickInStrongListHalvesIncluded: 35,
} as const;

/** Every blocker under its reference topic, with all 39 topics on the list. */
function perfectTopics(dataset: MatchingDataset): TopicListVariant {
  return {
    name: 'perfect topics',
    topics: dataset.referenceTopics,
    topicIdFor: () => undefined,
  };
}

/**
 * Only the starting list (D1), and no new topic is ever added.
 *
 * A blocker whose reference topic is not on the starting list is filed under its
 * `also_acceptable_topic` when that one is on it (the two "close enough" rows, B17 and B28:
 * spec 09 (d) 4). Otherwise it keeps a topic the list does not have and waits: the rule asks
 * nobody about it. The ten been-there records under topics outside the list stay out of sight
 * (spec 06 K: "30 of 40 records stay visible").
 */
function startingListAlone(dataset: MatchingDataset): TopicListVariant {
  const onTheList = new Set(dataset.startingTopics.map((topic) => topic.id));
  return {
    name: 'starting list alone',
    topics: dataset.startingTopics,
    topicIdFor: (datasetCase: DatasetCase) => {
      const { topicId, alsoAcceptableTopicId } = datasetCase;
      const isPlaced = topicId !== null && onTheList.has(topicId);
      const hasSecondChoice =
        alsoAcceptableTopicId !== null && onTheList.has(alsoAcceptableTopicId);
      return !isPlaced && hasSecondChoice ? alsoAcceptableTopicId : undefined;
    },
  };
}

/** Prints one score as one line: what was measured, the result, the draft's figure, the mark. */
function print(
  variant: TopicListVariant,
  measure: string,
  score: string,
  draftFigureWithThreeAsks?: string,
  agreedMark?: string,
): void {
  consoleLogger.info('matching.dataset_score', {
    topics: variant.name,
    measure,
    score,
    draftFigureWithThreeAsks,
    agreedMark,
  });
}

/** Prints the measures of the pass marks for one way of counting "asked". */
function printAskedScores(
  variant: TopicListVariant,
  asked: string,
  scores: AskedScores,
  totals: PickScores,
): void {
  print(
    variant,
    `${asked}: at least one pick is asked`,
    `${scores.atLeastOnePickAsked} of ${totals.withClearPick}`,
    '33 of 37',
    `at least ${MARKS.atLeastOnePickAsked} of 37`,
  );
  print(
    variant,
    `${asked}: every pick is asked`,
    `${scores.everyPickAsked} of ${totals.withClearPick}`,
    '32 of 37 (29 among the first two, 28 if ties fall badly)',
    `at least ${MARKS.everyPickAsked} of 37`,
  );
  print(
    variant,
    `${asked}: someone a person would not pick is asked`,
    `${scores.wrongPersonAsked} of ${totals.oneProblemBlockers}`,
    '11 of 50',
    `no more than ${MARKS.wrongPersonAskedAtMost} of 50`,
  );
  print(
    variant,
    `${asked}: pick nobody, and someone a person would not pick is asked`,
    `${scores.pickNobodyWrongPersonAsked} of ${totals.pickNobody}`,
    '2 of 13',
    `no more than ${MARKS.pickNobodyWrongPersonAskedAtMost}`,
  );
  print(
    variant,
    `${asked}: asks sent: to a pick, to an acceptable, to neither`,
    `${scores.asks}: ${scores.asksToAPick}, ${scores.asksToAnAcceptable}, ${scores.asksToNeither}`,
    '70: 49, 8, 13',
  );
  print(
    variant,
    `${asked}: asks sent to a strong match, to a partial match`,
    `${scores.asksToAStrongMatch}, ${scores.asksToAPartialMatch}`,
  );
}

/** Prints every measure of spec 06 K for one topic list, each beside the draft's own figure. */
function printScores(variant: TopicListVariant, scores: PickScores): void {
  const ofClearPicks = (value: number): string => `${value} of ${scores.withClearPick}`;
  const ofPickNobody = (value: number): string => `${value} of ${scores.pickNobody}`;

  print(
    variant,
    'A person has a clear pick',
    `${scores.withClearPick} of ${scores.oneProblemBlockers}`,
    '37 of 50',
  );
  printAskedScores(variant, 'The first ask (week 1)', scores.firstAsk, scores);
  printAskedScores(variant, 'Both asks (weeks 1 and 2)', scores.bothAsks, scores);
  print(
    variant,
    "Every pick is in the rule's strong list",
    ofClearPicks(scores.everyPickInStrongList),
    '32 of 37 (29 of 37 with only the starting list)',
  );
  print(
    variant,
    'Pick nobody, but the rule has a strong match',
    ofPickNobody(scores.pickNobodyButStrongMatch),
    '5 of 13',
  );
  print(
    variant,
    'The strong list has two people or fewer',
    ofClearPicks(scores.strongListOfTwoOrFewer),
    '30 of 37',
  );
  print(
    variant,
    'Every pick is in the strong list, the eight halves counted in',
    `${scores.everyPickInStrongListHalvesIncluded} of ${scores.withClearPickHalvesIncluded}`,
    '35 of 41',
  );
  print(
    variant,
    'Partial-match places: all, holding a pick, holding an acceptable',
    `${scores.partialPlaces}: ${scores.partialPlacesWithAPick}, ${scores.partialPlacesWithAnAcceptable}`,
    '108: 1, 1',
  );
}

describe('the topic rule on the made-up dataset: who a person would pick', () => {
  let dataset: MatchingDataset;

  beforeAll(async () => {
    dataset = await loadMatchingDataset();
  });

  /**
   * The asks, in any week, for the blockers that must get none (spec 06 L, M11a): the too-vague
   * rows and the rows that fit no topic. The not-a-blocker rows are never posted at all.
   */
  function asksThatMustNotGoOut(variant: TopicListVariant): { blockers: number; asks: number } {
    const catchAllIds = new Set(
      dataset.referenceTopics.filter((topic) => topic.isCatchAll).map((topic) => topic.id),
    );
    const mustGetNone = dataset.cases.filter(
      (each) => each.isTopicNotSure || (each.topicId !== null && catchAllIds.has(each.topicId)),
    );
    const asks = mustGetNone
      .map((each) => scoreCase(dataset, each, variant))
      .reduce((total, scored) => total + scored.strong.length + scored.partial.length, 0);
    return { blockers: mustGetNone.length + dataset.notABlockerRowIds.length, asks };
  }

  it('scores the 50 one-problem blockers: a person has a clear pick for 37 and would pick nobody for 13', () => {
    const scores = scorePicks(dataset, perfectTopics(dataset));

    expect(scores).toMatchObject({ oneProblemBlockers: 50, withClearPick: 37, pickNobody: 13 });
  });

  it('posts nothing for the three not-a-blocker rows, so the rule is never given them', () => {
    const postedRowIds = new Set(dataset.cases.map((each) => each.rowId));

    expect(dataset.notABlockerRowIds).toHaveLength(3);
    expect(dataset.notABlockerRowIds.filter((rowId) => postedRowIds.has(rowId))).toEqual([]);
  });

  it('meets the mark "no ask for a not-a-blocker, too-vague or fits-nothing blocker: none of 10", in any week, with perfect topics (the rule alone is expected to)', () => {
    const { blockers, asks } = asksThatMustNotGoOut(perfectTopics(dataset));

    expect(blockers).toBe(BLOCKERS_THAT_MUST_GET_NO_ASK);
    expect(asks).toBe(0);
  });

  it('meets the two "no more than" marks for the first ask, with perfect topics: someone a person would not pick is asked for 7 of 50 (mark: 11) and for 2 of the 13 "pick nobody" (mark: 2)', () => {
    const { firstAsk } = scorePicks(dataset, perfectTopics(dataset));

    expect(firstAsk.wrongPersonAsked).toBeLessThanOrEqual(MARKS.wrongPersonAskedAtMost);
    expect(firstAsk.pickNobodyWrongPersonAsked).toBeLessThanOrEqual(
      MARKS.pickNobodyWrongPersonAskedAtMost,
    );
  });

  it('meets the two "at least" marks once both asks of the month are counted, with perfect topics: at least one pick is asked for 34 of 37 (mark: 30), every pick for 30 of 37 (mark: 29)', () => {
    const { bothAsks } = scorePicks(dataset, perfectTopics(dataset));

    expect(bothAsks.atLeastOnePickAsked).toBeGreaterThanOrEqual(MARKS.atLeastOnePickAsked);
    expect(bothAsks.everyPickAsked).toBeGreaterThanOrEqual(MARKS.everyPickAsked);
  });

  it('re-counts the first ask, with perfect topics (a record, not a mark): 41 asks, 30 to a pick, 4 to an acceptable, 7 to neither; "every pick is asked" is 17 of 37, below its mark of 29', () => {
    const { firstAsk } = scorePicks(dataset, perfectTopics(dataset));

    expect(firstAsk).toEqual(FIRST_ASK_RECOUNT);
  });

  it('re-counts both asks, with perfect topics (a record, not a mark): 82 asks, 20 of them to a partial match; someone a person would not pick is asked for 26 of 50 and 5 of the 13 "pick nobody", above their marks of 11 and 2', () => {
    const { bothAsks } = scorePicks(dataset, perfectTopics(dataset));

    expect(bothAsks).toEqual(BOTH_ASKS_RECOUNT);
  });

  it("gives the draft's figures for the rule's lists, which do not depend on how many are asked: every pick in the strong list for 32 of 37 (35 of 41 with the halves), 108 partial places", () => {
    expect(scorePicks(dataset, perfectTopics(dataset))).toMatchObject(LISTS_AS_IN_THE_DRAFT);
  });

  it('prints every score of spec 06 K beside the figure in the draft, with perfect topics and on the starting list alone (printed, not asserted)', () => {
    for (const variant of [perfectTopics(dataset), startingListAlone(dataset)]) {
      const scores = scorePicks(dataset, variant);
      printScores(variant, scores);

      // The one thing checked here is that the same blockers were scored on both lists.
      expect(scores.oneProblemBlockers).toBe(50);
    }
  });

  it('sends no ask for the 10 blockers that must get none on the starting list alone either', () => {
    const { blockers, asks } = asksThatMustNotGoOut(startingListAlone(dataset));

    expect(blockers).toBe(BLOCKERS_THAT_MUST_GET_NO_ASK);
    expect(asks).toBe(0);
  });
});
