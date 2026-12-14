/**
 * Counting whole days between two instants (spec 01 L-1; ASSUMPTIONS I2).
 */

import { describe, expect, it } from 'vitest';

import { wholeDaysBetween } from '@/features/staff/days';

const START = new Date('2026-10-21T15:00:00.000Z');

describe('wholeDaysBetween', () => {
  it('counts no days between an instant and itself', () => {
    expect(wholeDaysBetween(START, START)).toBe(0);
  });

  it('counts a day only once 24 hours have passed', () => {
    expect(wholeDaysBetween(START, new Date('2026-10-22T14:59:59.999Z'))).toBe(0);
    expect(wholeDaysBetween(START, new Date('2026-10-22T15:00:00.000Z'))).toBe(1);
  });

  it('counts 30 days exactly 30 times 24 hours later, whatever the calendar says', () => {
    expect(wholeDaysBetween(START, new Date('2026-11-20T14:59:59.000Z'))).toBe(29);
    expect(wholeDaysBetween(START, new Date('2026-11-20T15:00:00.000Z'))).toBe(30);
  });

  it('counts no days for an instant before the start', () => {
    expect(wholeDaysBetween(START, new Date('2026-10-01T00:00:00.000Z'))).toBe(0);
  });
});
