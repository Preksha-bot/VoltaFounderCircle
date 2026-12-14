/**
 * When the weekly digest was last due (ASSUMPTIONS H8; spec 07 A4.2, A4.7).
 */

import { describe, expect, it } from 'vitest';

import { lastDigestDueAt } from '@/features/digest/schedule';

function dueAt(instant: string): string {
  return lastDigestDueAt(new Date(instant)).toISOString();
}

describe('lastDigestDueAt', () => {
  it('names the Tuesday 13:00 UTC of the same week for a later day of that week', () => {
    // Friday 20 November 2026.
    expect(dueAt('2026-11-20T15:00:00.000Z')).toBe('2026-11-17T13:00:00.000Z');
  });

  it('gives a Tuesday 13:00 UTC itself', () => {
    expect(dueAt('2026-11-17T13:00:00.000Z')).toBe('2026-11-17T13:00:00.000Z');
  });

  it('goes back a week on a Tuesday before 13:00 UTC, when the digest of that day is not due yet', () => {
    expect(dueAt('2026-11-17T12:59:59.999Z')).toBe('2026-11-10T13:00:00.000Z');
  });

  it('names the same day on a Tuesday after 13:00 UTC', () => {
    expect(dueAt('2026-11-17T23:30:00.000Z')).toBe('2026-11-17T13:00:00.000Z');
  });

  it('goes back to the Tuesday of the week before on a Monday', () => {
    expect(dueAt('2026-11-23T09:00:00.000Z')).toBe('2026-11-17T13:00:00.000Z');
  });

  it('crosses a year end', () => {
    // Friday 1 January 2027: the last Tuesday was 29 December 2026.
    expect(dueAt('2027-01-01T00:00:00.000Z')).toBe('2026-12-29T13:00:00.000Z');
  });

  it('does not move with daylight saving: the hour is fixed in UTC', () => {
    // Wednesday 15 July 2026, when Halifax is three hours behind UTC, not four.
    expect(dueAt('2026-07-15T08:00:00.000Z')).toBe('2026-07-14T13:00:00.000Z');
  });
});
