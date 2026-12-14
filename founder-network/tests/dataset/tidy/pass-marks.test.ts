/**
 * Tests of two rules of the pass marks that the dataset tests cannot reach with the stand-in
 * (`./pass-marks.ts`): a word that is both a name and a word to keep, and a second run that
 * words a new topic differently. Rows are built by hand, with only the parts the rules read.
 */

import { describe, expect, it } from 'vitest';

import { scoreSecondRun, timesToKeep } from './pass-marks';
import type { DatasetBlocker, PostedTopic, TidiedRow, TidyDatasetRun } from './tidy-dataset';

/** A row of B57's kind: "Will" opens the text as a verb and names a teammate later. */
// Only the three columns `timesToKeep` reads are filled in.
const WILL_ROW = {
  id: 'B57',
  text: 'Will anyone pay annually? Will thinks annual is better.',
  namesToRemove: ['Will'],
  mustNotChange: ['Will'],
} as unknown as DatasetBlocker;

describe('a word that is both a listed name and a word to keep', () => {
  it('should stand once in a correct wording: typed twice, once as a name', () => {
    expect(timesToKeep(WILL_ROW, 'Will')).toBe(1);
  });

  it('should stand every time it is typed when it is not also a name', () => {
    expect(timesToKeep({ ...WILL_ROW, namesToRemove: [] }, 'Will')).toBe(2);
  });
});

/** A hand-built row: its id, the topic of each posted card, and the warning on its card. */
function tidiedRow(id: string, topics: readonly PostedTopic[]): TidiedRow {
  // Only what `scoreSecondRun` reads: the id, the outcome's card and the posted topics.
  return {
    row: { id },
    outcome: {
      kind: 'blocker',
      source: 'ai',
      asOne: { showsRecognitionWarning: false },
      split: null,
    },
    postedTopics: topics,
  } as unknown as TidiedRow;
}

function runOf(rows: readonly TidiedRow[]): TidyDatasetRun {
  // `scoreSecondRun` reads the rows only.
  return { rows } as unknown as TidyDatasetRun;
}

const added = (name: string): PostedTopic => ({
  specificName: name,
  startingTopicId: null,
  isAddedTopic: true,
});
const pricing: PostedTopic = {
  specificName: 'Pricing for large or multi-site customers',
  startingTopicId: 'pricing-large',
  isAddedTopic: false,
};

describe('the same topic on a second run', () => {
  const first = runOf([
    tidiedRow('B01', [pricing]),
    tidiedRow('B10', [added('HR, payroll and benefits')]),
    tidiedRow('B14', [added('HR, payroll and benefits')]),
  ]);

  it('counts rows grouped under one added topic as the same, however the topic is worded', () => {
    const second = runOf([
      tidiedRow('B01', [pricing]),
      tidiedRow('B10', [added('HR and payroll')]),
      tidiedRow('B14', [added('HR and payroll')]),
    ]);

    const [sameTopic] = scoreSecondRun(first, second);
    expect(sameTopic?.count).toBe(3);
  });

  it('counts a row as different when it leaves its group', () => {
    const second = runOf([
      tidiedRow('B01', [pricing]),
      tidiedRow('B10', [added('HR and payroll')]),
      tidiedRow('B14', [added('Employee benefits')]),
    ]);

    const [sameTopic] = scoreSecondRun(first, second);
    expect(sameTopic?.count).toBe(2);
    expect(sameTopic?.rows).toEqual(['B14']);
  });
});
