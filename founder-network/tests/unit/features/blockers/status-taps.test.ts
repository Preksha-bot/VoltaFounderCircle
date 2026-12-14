/**
 * Which open blockers still need a status (spec 01 B-8, E-2; CONTRACTS positions 7 and 8).
 */

import { describe, expect, it } from 'vitest';

import { atlanticMonthOf } from '@/features/matching';

import { isAwaitingStatus, needsStatusTap, type MonthOf } from '@/features/blockers/status-taps';

/** The month the service hands in: the matching feature's own, in Atlantic time (E2). */
const monthOf: MonthOf = atlanticMonthOf;

/** 30 Nov 2026, 22:00 in Halifax: already 1 Dec in UTC. */
const LAST_EVENING_OF_NOVEMBER = new Date('2026-12-01T02:00:00.000Z');

const NEVER_TAPPED = { updateMonth: '2026-10', hasTapForUpdate: false, lastTappedAt: null };

describe('the status question at the monthly update', () => {
  it('asks about an open blocker that has had no status this month', () => {
    expect(needsStatusTap(NEVER_TAPPED, '2026-11', monthOf)).toBe(true);
  });

  it('asks again when the last tap was in an earlier month', () => {
    const blocker = { ...NEVER_TAPPED, lastTappedAt: new Date('2026-10-28T12:00:00.000Z') };
    expect(needsStatusTap(blocker, '2026-11', monthOf)).toBe(true);
  });

  it('does not ask about a blocker tapped during this month', () => {
    const blocker = { ...NEVER_TAPPED, lastTappedAt: new Date('2026-11-04T12:00:00.000Z') };
    expect(needsStatusTap(blocker, '2026-11', monthOf)).toBe(false);
  });

  it('counts a tap made late on the month’s last evening in Halifax for that month (E2)', () => {
    const blocker = { ...NEVER_TAPPED, lastTappedAt: LAST_EVENING_OF_NOVEMBER };
    expect(needsStatusTap(blocker, '2026-11', monthOf)).toBe(false);
    expect(needsStatusTap(blocker, '2026-12', monthOf)).toBe(true);
  });

  it('does not ask about a blocker that already has a tap for this update', () => {
    const blocker = { ...NEVER_TAPPED, hasTapForUpdate: true };
    expect(needsStatusTap(blocker, '2026-11', monthOf)).toBe(false);
  });

  it('does not ask about a blocker written in this very update', () => {
    const blocker = { ...NEVER_TAPPED, updateMonth: '2026-11' };
    expect(needsStatusTap(blocker, '2026-11', monthOf)).toBe(false);
  });

  it('asks about a blocker added during the month, with no update behind it', () => {
    const blocker = { ...NEVER_TAPPED, updateMonth: null };
    expect(needsStatusTap(blocker, '2026-11', monthOf)).toBe(true);
  });
});

describe('"still waiting for a status" in the weekly email', () => {
  const now = new Date('2026-11-20T15:00:00.000Z');

  it('counts a blocker posted before this month with no tap this month', () => {
    const blocker = { postedAt: new Date('2026-10-12T12:00:00.000Z'), lastTappedAt: null };
    expect(isAwaitingStatus(blocker, now, monthOf)).toBe(true);
  });

  it('leaves out a blocker posted this month', () => {
    const blocker = { postedAt: new Date('2026-11-02T12:00:00.000Z'), lastTappedAt: null };
    expect(isAwaitingStatus(blocker, now, monthOf)).toBe(false);
  });

  it('leaves out a blocker that was tapped this month', () => {
    const blocker = {
      postedAt: new Date('2026-09-12T12:00:00.000Z'),
      lastTappedAt: new Date('2026-11-03T12:00:00.000Z'),
    };
    expect(isAwaitingStatus(blocker, now, monthOf)).toBe(false);
  });

  it('counts a blocker whose last tap was in an earlier month', () => {
    const blocker = {
      postedAt: new Date('2026-09-12T12:00:00.000Z'),
      lastTappedAt: new Date('2026-10-03T12:00:00.000Z'),
    };
    expect(isAwaitingStatus(blocker, now, monthOf)).toBe(true);
  });

  it('does not start December’s wait until midnight in Halifax (E2)', () => {
    const blocker = { postedAt: new Date('2026-11-10T12:00:00.000Z'), lastTappedAt: null };
    expect(isAwaitingStatus(blocker, LAST_EVENING_OF_NOVEMBER, monthOf)).toBe(false);
    expect(isAwaitingStatus(blocker, new Date('2026-12-01T04:00:00.000Z'), monthOf)).toBe(true);
  });
});
