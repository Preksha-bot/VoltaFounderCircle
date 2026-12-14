/**
 * What the "This helped" button shows while a press is saved and once it is (Preksha, 30 Nov;
 * ASSUMPTIONS F7). Pure functions: no React, no database.
 */

import { describe, expect, it } from 'vitest';

import { withHelpfulPress, withSavedState } from '@/features/board/this-helped';
import type { AnswerHelpfulMarks } from '@/features/board/types';

describe('withHelpfulPress', () => {
  it('puts the founder’s mark on and counts it at once', () => {
    expect(withHelpfulPress({ isMarkedByMe: false, count: 2 }, true)).toEqual({
      isMarkedByMe: true,
      count: 3,
    });
  });

  it('takes the founder’s mark off and counts one fewer', () => {
    expect(withHelpfulPress({ isMarkedByMe: true, count: 3 }, false)).toEqual({
      isMarkedByMe: false,
      count: 2,
    });
  });

  it('changes nothing when asked for the state already shown, so a repeat does not count twice', () => {
    const marked = { isMarkedByMe: true, count: 3 };

    expect(withHelpfulPress(marked, true)).toBe(marked);
    expect(withHelpfulPress({ isMarkedByMe: false, count: 0 }, false)).toEqual({
      isMarkedByMe: false,
      count: 0,
    });
  });

  it('ends where the last of two quick presses points', () => {
    const start = { isMarkedByMe: false, count: 4 };

    const afterBoth = withHelpfulPress(withHelpfulPress(start, true), false);

    expect(afterBoth).toEqual(start);
  });

  it('never shows a count below 0', () => {
    expect(withHelpfulPress({ isMarkedByMe: true, count: 0 }, false).count).toBe(0);
  });
});

describe('withSavedState', () => {
  const canMark: AnswerHelpfulMarks = { kind: 'can_mark', count: 1, isMarkedByMe: false };

  it('takes what the save gave back, count included', () => {
    expect(withSavedState(canMark, { isMarkedByMe: true, count: 5 })).toEqual({
      kind: 'can_mark',
      count: 5,
      isMarkedByMe: true,
    });
  });

  it('keeps the loaded marks when nothing was saved in this visit', () => {
    expect(withSavedState(canMark, undefined)).toBe(canMark);
  });

  it('never gives an answer from the founder’s own company a button', () => {
    const own: AnswerHelpfulMarks = { kind: 'own_company', count: 2 };

    expect(withSavedState(own, { isMarkedByMe: true, count: 3 })).toBe(own);
  });
});
