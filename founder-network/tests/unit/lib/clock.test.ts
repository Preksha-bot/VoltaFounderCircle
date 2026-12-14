/**
 * `addMonths`: the calendar-month arithmetic behind "a closed blocker is kept for 6 months"
 * (ASSUMPTIONS B19).
 */

import { describe, expect, it } from 'vitest';

import { addMonths } from '@/lib/clock';

describe('addMonths', () => {
  it('goes back whole calendar months, keeping the day and the time of day', () => {
    expect(addMonths(new Date('2026-12-11T15:30:45.123Z'), -6)).toEqual(
      new Date('2026-06-11T15:30:45.123Z'),
    );
  });

  it('crosses a year end', () => {
    expect(addMonths(new Date('2027-02-10T08:00:00.000Z'), -6)).toEqual(
      new Date('2026-08-10T08:00:00.000Z'),
    );
  });

  it('uses the last day of a month that has no such day', () => {
    expect(addMonths(new Date('2026-08-31T12:00:00.000Z'), -6)).toEqual(
      new Date('2026-02-28T12:00:00.000Z'),
    );
    expect(addMonths(new Date('2028-08-31T12:00:00.000Z'), -6)).toEqual(
      new Date('2028-02-29T12:00:00.000Z'),
    );
  });

  it('goes forward too, and leaves the date it was given untouched', () => {
    const from = new Date('2026-01-31T00:00:00.000Z');

    expect(addMonths(from, 1)).toEqual(new Date('2026-02-28T00:00:00.000Z'));
    expect(from).toEqual(new Date('2026-01-31T00:00:00.000Z'));
  });
});
