/**
 * The arithmetic of the cap of 4 (B10; spec 02 A1.4, D1) and of a split under it (B9).
 */

import { describe, expect, it } from 'vitest';

import {
  blockerSlots,
  morePossible,
  slotsForNewBlockers,
  splitsThatFit,
} from '@/features/blockers/slots';

describe('the cap of 4 open blockers', () => {
  it('counts what is left of the 4, never below 0', () => {
    expect(blockerSlots(0)).toEqual({ openCount: 0, maxOpen: 4, remaining: 4 });
    expect(blockerSlots(3)).toEqual({ openCount: 3, maxOpen: 4, remaining: 1 });
    expect(blockerSlots(4).remaining).toBe(0);
    expect(blockerSlots(5).remaining).toBe(0);
  });

  it('frees a slot for each open blocker given a final status in the same save', () => {
    expect(slotsForNewBlockers(4, 0)).toBe(0);
    expect(slotsForNewBlockers(4, 1)).toBe(1);
    expect(slotsForNewBlockers(2, 2)).toBe(4);
  });

  it('shows "(2 more possible)" for one open blocker and one box on the form', () => {
    expect(morePossible(3, 1)).toBe(2);
    expect(morePossible(1, 1)).toBe(0);
    expect(morePossible(0, 1)).toBe(0);
  });
});

describe('a split under the cap', () => {
  it('splits a box when a slot is left for the extra card', () => {
    expect(splitsThatFit([true], 2)).toEqual([true]);
  });

  it('keeps a box as one blocker when the split would pass the cap', () => {
    expect(splitsThatFit([true], 1)).toEqual([false]);
  });

  it('gives the spare slots out in box order', () => {
    expect(splitsThatFit([true, false, true], 4)).toEqual([true, false, false]);
    expect(splitsThatFit([true, true], 4)).toEqual([true, true]);
    expect(splitsThatFit([true, true], 3)).toEqual([true, false]);
  });

  it('never splits a box that holds one problem', () => {
    expect(splitsThatFit([false, false], 4)).toEqual([false, false]);
  });
});
