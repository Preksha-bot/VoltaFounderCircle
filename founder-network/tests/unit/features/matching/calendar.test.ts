/**
 * Tests for the week and the month matching counts in (ASSUMPTIONS E2, E3).
 */

import { describe, expect, it } from 'vitest';

import { atlanticMonthOf, isoWeekOf } from '@/features/matching/calendar';

describe('isoWeekOf (E3: the ISO week, Monday to Sunday, in UTC)', () => {
  it('names the week as the database writes it', () => {
    expect(isoWeekOf(new Date('2026-11-20T15:00:00Z'))).toBe('2026-W47');
  });

  it('starts a week on Monday at midnight UTC and ends it on Sunday', () => {
    expect(isoWeekOf(new Date('2026-11-15T23:59:59.999Z'))).toBe('2026-W46');
    expect(isoWeekOf(new Date('2026-11-16T00:00:00Z'))).toBe('2026-W47');
    expect(isoWeekOf(new Date('2026-11-22T23:59:59.999Z'))).toBe('2026-W47');
    expect(isoWeekOf(new Date('2026-11-23T00:00:00Z'))).toBe('2026-W48');
  });

  it('pads a single-digit week to two digits', () => {
    expect(isoWeekOf(new Date('2026-01-05T12:00:00Z'))).toBe('2026-W02');
  });

  it('gives the first days of January to the last week of the year before when ISO does', () => {
    // 1 January 2027 is a Friday: its week's Thursday is 31 December 2026.
    expect(isoWeekOf(new Date('2027-01-01T12:00:00Z'))).toBe('2026-W53');
    expect(isoWeekOf(new Date('2027-01-04T00:00:00Z'))).toBe('2027-W01');
  });

  it('gives the last days of December to week 1 of the next year when ISO does', () => {
    // 29 December 2025 is a Monday: its week's Thursday is 1 January 2026.
    expect(isoWeekOf(new Date('2025-12-29T00:00:00Z'))).toBe('2026-W01');
    expect(isoWeekOf(new Date('2025-12-28T23:00:00Z'))).toBe('2025-W52');
  });

  it('uses UTC, not Atlantic time: Sunday evening in Halifax is already Monday in UTC', () => {
    // 21:30 on Sunday 22 November in Halifax (UTC-4).
    expect(isoWeekOf(new Date('2026-11-23T01:30:00Z'))).toBe('2026-W48');
  });
});

describe('atlanticMonthOf (E2: the calendar month in Atlantic time)', () => {
  it('names the month as YYYY-MM', () => {
    expect(atlanticMonthOf(new Date('2026-11-20T15:00:00Z'))).toBe('2026-11');
  });

  it('keeps the first hours of a month in UTC in the month before (winter, UTC-4)', () => {
    expect(atlanticMonthOf(new Date('2026-12-01T03:59:59Z'))).toBe('2026-11');
    expect(atlanticMonthOf(new Date('2026-12-01T04:00:00Z'))).toBe('2026-12');
  });

  it('follows daylight saving (summer, UTC-3)', () => {
    expect(atlanticMonthOf(new Date('2026-07-01T02:59:59Z'))).toBe('2026-06');
    expect(atlanticMonthOf(new Date('2026-07-01T03:00:00Z'))).toBe('2026-07');
  });

  it('rolls the year over at midnight in Halifax, not in UTC', () => {
    expect(atlanticMonthOf(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12');
    expect(atlanticMonthOf(new Date('2027-01-01T04:00:00Z'))).toBe('2027-01');
  });

  it('refuses a date that is not one', () => {
    expect(() => atlanticMonthOf(new Date('not a date'))).toThrow();
  });
});
