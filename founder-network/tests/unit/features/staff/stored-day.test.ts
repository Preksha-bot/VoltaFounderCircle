/**
 * Tests of `src/features/staff/stored-day.ts`: a stored day is written out as the day stored (ASSUMPTIONS D4,
 * G16).
 */

import { describe, expect, it } from 'vitest';

import { formatDate } from '@/lib/format';

import { formatStoredDay } from '@/features/staff/stored-day';

describe('formatStoredDay', () => {
  it('writes a stored day out day first, as the other dates of the page are written', () => {
    expect(formatStoredDay('2026-11-20')).toBe('20 Nov 2026');
  });

  it('shows the day that was stored, not the day before it', () => {
    // Read as an instant, a stored day is midnight UTC, which is still the evening before in
    // Halifax: formatting it in the default time zone would show the wrong day.
    expect(formatDate(new Date('2026-11-01T00:00:00.000Z'))).toBe('31 Oct 2026');
    expect(formatStoredDay('2026-11-01')).toBe('1 Nov 2026');
  });

  it('keeps the first and the last day of a year in their own year', () => {
    expect(formatStoredDay('2027-01-01')).toBe('1 Jan 2027');
    expect(formatStoredDay('2026-12-31')).toBe('31 Dec 2026');
  });
});
