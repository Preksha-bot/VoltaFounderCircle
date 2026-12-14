/**
 * The arithmetic of the cap of 4 open blockers per company (ASSUMPTIONS B10; spec 02 A1.4, A1.7,
 * D1; B9 for a split).
 *
 * Pure and without imports of ours beyond `src/lib`: the service uses it for the friendly check
 * before a save (the database's trigger is the real guard), and the open page uses the same
 * functions for "(N more possible)" and the cap message, so the two never disagree.
 */

import { MAX_OPEN_BLOCKERS_PER_COMPANY } from '@/lib/limits';

import type { BlockerSlots } from './types';

/** B10: the cap as a screen needs it, from the number of the company's open blockers. */
export function blockerSlots(openCount: number): BlockerSlots {
  return {
    openCount,
    maxOpen: MAX_OPEN_BLOCKERS_PER_COMPANY,
    remaining: Math.max(0, MAX_OPEN_BLOCKERS_PER_COMPANY - openCount),
  };
}

/**
 * How many new blockers the company can post, once the blockers being closed in the same save
 * are counted as closed (status taps are applied before new blockers: spec 01 B-5).
 *
 * @param openCount the company's open blockers now.
 * @param closingCount how many of THOSE are being given a final status in the same save.
 */
export function slotsForNewBlockers(openCount: number, closingCount: number): number {
  return Math.max(0, MAX_OPEN_BLOCKERS_PER_COMPANY - (openCount - closingCount));
}

/**
 * Spec 02 A1.4: the N of "+ Add blocker (N)": the free slots less the
 * boxes already on the form. The link is shown only while this is above 0.
 */
export function morePossible(freeSlots: number, boxCount: number): number {
  return Math.max(0, freeSlots - boxCount);
}

/**
 * B9: decides which boxes may be shown as two cards. Every card counts as one blocker first;
 * the slots left over are given out in box order, one to each box that holds two problems. A
 * box that gets none stays one card, with no offer.
 *
 * @param holdsTwoProblems one entry per box that holds a blocker, in the order of the boxes:
 *   true when the tidy step found two problems in it.
 * @param slots how many new blockers the company can post.
 * @returns one entry per input entry: true when that box may be split.
 */
export function splitsThatFit(holdsTwoProblems: readonly boolean[], slots: number): boolean[] {
  let spare = Math.max(0, slots - holdsTwoProblems.length);
  return holdsTwoProblems.map((holdsTwo) => {
    if (!holdsTwo || spare === 0) return false;
    spare -= 1;
    return true;
  });
}
