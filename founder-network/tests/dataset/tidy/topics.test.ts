/**
 * The topic the tidy step shows, against the made-up dataset (F2; spec 06 C13, C15, C18, D1 to
 * D3, E, F; ASSUMPTIONS C8, C9, D2; CONTRACTS section 5, tidy, asserts 3 to 6).
 *
 * WHAT THESE NUMBERS ARE, AND ARE NOT. The pass marks of spec 05 A6 and spec 06 F are marks for
 * the REAL AI behind the seam. The prototype runs the rule-based stand-in (C9), which places a
 * topic by trigger words, cannot reword and cannot judge. Its trigger words, and the short list
 * of new topics it can suggest, were written with this dataset in view
 * (`src/connections/ai/topic-keywords.ts`, `standin-new-topics.ts`), so its scores here say
 * nothing about text nobody has seen. So this file does two different things:
 *
 * - It PRINTS every score (one `tidy.dataset_score` line each: counts and row ids, never a
 *   blocker's text), beside the word rules' own "run 2" figure and the AI's pass mark, for
 *   whoever reads the test output.
 * - It ASSERTS only what the stand-in can be held to: rules the server itself enforces whatever
 *   the provider says (vague text, no new topic from a vague or not-a-blocker row), what must
 *   never happen (a real blocker lost as "nothing to share", the control row split), that rows
 *   which belong together share one new topic, and a FLOOR for topic placement well under the
 *   stand-in's own result, which catches a change that breaks the word rules without pretending
 *   they meet the AI's mark.
 *
 * The set-up is the AI test's own (spec 06 F): only the starting list, blockers in file order,
 * every suggested topic accepted (`./tidy-dataset.ts`).
 *
 * How a row's topic is scored. The file gives one reference topic per row (`expected_topic`,
 * with `also_acceptable_topic` as a second answer that is not wrong). The card for the whole
 * box as one blocker is always there, so THAT card's topic is what the "40 that fit" are scored
 * on. The two-problem rows are scored a second time on their own measure: both halves right.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createRulesTidyProvider } from '@/connections/ai/standin-rules';
import { guessTopics } from '@/connections/ai/word-rules';

import {
  addedTopicsOf as addedTopicsOfRun,
  asOneOf,
  displayOf,
  idsOf,
  NEVER_SPLIT_ROWS,
  NEW_TOPIC_GROUPS,
  NOT_A_BLOCKER_ROWS,
  NOTHING_TO_SHARE_ROWS,
  rowsThatFitOf,
  rowsWithVerdict,
  scoreTopics,
  TWO_PROBLEM_ROWS,
  VAGUE_ROWS,
  wasSplit,
} from './pass-marks';
import {
  printScore as print,
  rowOf,
  runTidyDataset,
  type DatasetBlocker,
  type TidiedRow,
  type TidyDatasetRun,
} from './tidy-dataset';

/** The floor asserted for the right specific topic on the 40 rows that fit (CONTRACTS). */
const RIGHT_TOPIC_FLOOR = 24;
/** The most rows of those 40 that may show a wrong topic outright (CONTRACTS). */
const WRONG_TOPIC_CEILING = 6;
/** The most topics the run may add: 8 are expected (spec 06 F). */
const MOST_TOPICS_ADDED = 9;

describe('the topic the tidy step shows on the made-up dataset, with the rule-based stand-in', () => {
  let run: TidyDatasetRun;
  /** "The 40 that fit" the starting list (spec 06 E). */
  let rowsThatFit: TidiedRow[];
  /** "The 11" that need a new topic, for the whole row or one half of it. */
  let rowsThatNeedANewTopic: TidiedRow[];

  beforeAll(async () => {
    run = await runTidyDataset();
    rowsThatFit = rowsThatFitOf(run);
    rowsThatNeedANewTopic = run.rows.filter(({ row }) => row.needsNewTopic);
  });

  afterAll(async () => {
    await run.close();
  });

  /** The added topics a group of rows ended under, each once. */
  function addedTopicsOf(rowIds: readonly string[]): string[] {
    return addedTopicsOfRun(run, rowIds);
  }

  it('reads the dataset as the drafts count it: 40 rows fit the starting list, 11 need a new topic, 3 are vague, 3 are not blockers', () => {
    expect(run.rows).toHaveLength(57);
    expect(rowsThatFit).toHaveLength(40);
    expect(rowsThatNeedANewTopic).toHaveLength(11);
    expect(idsOf(run.rows.filter(({ row }) => row.shouldSayNotSure))).toEqual(VAGUE_ROWS);
    expect(idsOf(run.rows.filter(({ row }) => !row.isBlocker))).toEqual(NOT_A_BLOCKER_ROWS);
    expect(idsOf(run.rows.filter(({ row }) => row.shouldSplit))).toEqual(TWO_PROBLEM_ROWS);
  });

  describe('rules the server keeps whatever the provider says', () => {
    it('says "Topic: pick one", too vague, on the three vague rows (spec 06 D1.3)', () => {
      for (const rowId of VAGUE_ROWS) {
        const asOne = asOneOf(rowOf(run, rowId));

        expect(asOne?.topic.kind, rowId).toBe('not_sure');
        expect(asOne?.topic.kind === 'not_sure' ? asOne.topic.reason : null, rowId).toBe(
          'too_vague',
        );
        expect(asOne?.topicCertainty, rowId).toBe('not_sure');
      }
    });

    it('offers no new topic for a vague row or a not-a-blocker row (spec 06 C13)', () => {
      const offered = [...VAGUE_ROWS, ...NOT_A_BLOCKER_ROWS].filter((rowId) =>
        rowOf(run, rowId).everyCard.some((card) => card.topic.kind === 'nothing_fits'),
      );

      expect(offered).toEqual([]);
    });
  });

  describe('what the stand-in must never do', () => {
    it('gives no card for the two "nothing this month" rows, B50 and B51', () => {
      for (const rowId of NOTHING_TO_SHARE_ROWS) {
        expect(rowOf(run, rowId).outcome, rowId).toEqual({ kind: 'not_a_blocker', source: 'ai' });
      }
    });

    it('reads none of the 54 real blockers as "nothing to share" (spec 06 C15)', () => {
      const lost = run.rows.filter(
        ({ row, outcome }) => row.isBlocker && outcome.kind === 'not_a_blocker',
      );

      expect(idsOf(lost)).toEqual([]);
    });

    it('does not split the control row B34 or the two long rows B38 and B39 (spec 06 F)', () => {
      expect(NEVER_SPLIT_ROWS.filter((rowId) => wasSplit(rowOf(run, rowId)))).toEqual([]);
    });
  });

  describe('new topics, with every offer accepted in file order (spec 06 D3, F)', () => {
    it('puts the three HR rows (N1: B10, B14, B19) under ONE added topic', () => {
      expect(addedTopicsOf(NEW_TOPIC_GROUPS.N1 ?? [])).toEqual(['HR, payroll and benefits']);
      for (const rowId of NEW_TOPIC_GROUPS.N1 ?? []) {
        expect(
          rowOf(run, rowId).postedTopics.map((topic) => topic.specificName),
          rowId,
        ).toEqual(['HR, payroll and benefits']);
      }
    });

    it('offers no new topic of its own for the US rows (N2): "Expansion" is not a main topic, so they ask to pick one (30 Nov)', () => {
      expect(addedTopicsOf(NEW_TOPIC_GROUPS.N2 ?? [])).toEqual([]);
      expect(asOneOf(rowOf(run, 'B42'))?.topic.kind).toBe('not_sure');
    });

    it(`adds no more than ${MOST_TOPICS_ADDED} topics in all, against 8 expected, each name once`, () => {
      expect(run.addedTopicNames.length).toBeLessThanOrEqual(MOST_TOPICS_ADDED);
      expect(new Set(run.addedTopicNames).size).toBe(run.addedTopicNames.length);
    });

    it('offers each new topic once, then places later rows into it (D3)', () => {
      const offeredNames = run.rows.flatMap(({ postedCards }) =>
        postedCards.flatMap((card) =>
          card.topic.kind === 'nothing_fits' ? card.topic.proposal.specificName : [],
        ),
      );

      expect(offeredNames).toEqual(run.addedTopicNames);
    });
  });

  describe('topic placement: a floor for the stand-in, not the pass mark for the real AI', () => {
    // The pass marks in the feasibility draft (spec 06 F: at least 34 of 40 right, no more than
    // 3 wrong) are for the real AI behind the seam, not for this stand-in. The floor below is
    // the word rules' own "run 2" result (26 right, 4 wrong: spec 06 E) less a margin of 2.
    // Not in the drafts: the floor itself (CONTRACTS section 5, tidy, assert 6).
    it(`places the right specific topic on at least ${RIGHT_TOPIC_FLOOR} of the 40 rows that fit the starting list (the stand-in's floor, not the AI's mark of 34)`, () => {
      expect(rowsWithVerdict(rowsThatFit, 'right').length).toBeGreaterThanOrEqual(
        RIGHT_TOPIC_FLOOR,
      );
    });

    it(`shows a wrong topic outright on no more than ${WRONG_TOPIC_CEILING} of those 40 (the stand-in's ceiling, not the AI's mark of 3)`, () => {
      // A new topic offered where a current one fits is shown outright too, so it counts here.
      const wrong = [
        ...rowsWithVerdict(rowsThatFit, 'wrong_topic'),
        ...rowsWithVerdict(rowsThatFit, 'new_topic').filter(({ row }) => !row.isCloseEnough),
      ];

      expect(wrong.length).toBeLessThanOrEqual(WRONG_TOPIC_CEILING);
    });
  });

  it('prints the scores of the stand-in and of the word rules alone (not asserted: see the file header)', async () => {
    const scores = scoreTopics(run);
    for (const score of scores) {
      print(`stand-in: ${score.measure}`, displayOf(score), score.rows, {
        wordRulesRun2: score.wordRulesRun2,
        aiPassMark: score.mark?.text,
      });
    }

    // The same request a second time: the stand-in has no chance in it, so every answer is the
    // same. A real provider's answers vary (spec 05 D4), which is what the agreed mark allows for.
    const standin = createRulesTidyProvider();
    const secondAnswers = await Promise.all(
      run.rows.map(({ request }) => standin.complete(request)),
    );
    const sameOnSecondRun = run.rows.filter(
      ({ rawAnswer }, index) => JSON.stringify(secondAnswers[index]) === JSON.stringify(rawAnswer),
    );
    print(
      'stand-in: the same answer (topic, wording and warning) on a second run',
      `${sameOnSecondRun.length} of ${run.rows.length}`,
      idsOf(run.rows.filter((tidied) => !sameOnSecondRun.includes(tidied))),
      { wordRulesRun2: 'always the same', aiPassMark: 'at least 9 in 10' },
    );

    // The word rules alone are what the fallback card shows when the AI is away (C8): up to
    // three guesses, never a placement. Scored on the text as the AI seam would have been sent it.
    const guessesByRow = new Map(
      rowsThatFit.map((tidied) => [
        tidied.row.id,
        guessTopics(tidied.sentText, run.startingTopicIds),
      ]),
    );
    const isRightGuess = (row: DatasetBlocker, topicId: string | undefined): boolean =>
      topicId !== undefined &&
      (topicId === row.expectedTopicId || topicId === row.alsoAcceptableTopicId);
    const firstGuessRight = rowsThatFit.filter(({ row }) =>
      isRightGuess(row, guessesByRow.get(row.id)?.[0]),
    );
    const anyGuessRight = rowsThatFit.filter(({ row }) =>
      (guessesByRow.get(row.id) ?? []).some((topicId) => isRightGuess(row, topicId)),
    );
    const noGuess = rowsThatFit.filter(({ row }) => (guessesByRow.get(row.id) ?? []).length === 0);
    print(
      'word rules alone (the fallback card): first guess right, of the 40 that fit',
      `${firstGuessRight.length} of 40`,
      [],
      { wordRulesRun2: '26 of 40' },
    );
    print(
      'word rules alone (the fallback card): right topic among the three guesses',
      `${anyGuessRight.length} of 40`,
    );
    print(
      'word rules alone (the fallback card): no guess',
      `${noGuess.length} of 40`,
      idsOf(noGuess),
      { wordRulesRun2: '10 of 40' },
    );

    // The one thing this test checks: every measure was computed on the whole file.
    const verdictCounts = (['right', 'wrong_topic', 'new_topic', 'pick_one'] as const).map(
      (verdict) => rowsWithVerdict(rowsThatFit, verdict).length,
    );
    expect(verdictCounts.reduce((sum, count) => sum + count, 0)).toBe(rowsThatFit.length);
    expect(scores.find((score) => score.id === 'right_specific_topic')?.outOf).toBe(40);
  });
});
