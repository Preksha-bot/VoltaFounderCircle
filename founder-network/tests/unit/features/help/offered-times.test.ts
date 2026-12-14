/**
 * Tests for the times a helper offers on a call (ASSUMPTIONS G8; the owner's change of 27 Nov):
 * the half-hour grid, calendar days, the label a time is saved and shown as, and a time while it
 * is being picked.
 *
 * 20 November 2026 is a Friday; 1 December 2026 is a Tuesday.
 */

import { describe, expect, it } from 'vitest';

import {
  addDaysToDay,
  addMonths,
  atlanticDayOf,
  CALL_CLOCK_TIMES,
  completedTime,
  draftOf,
  endTimesAfter,
  formatCalendarMonth,
  formatClockRange,
  formatClockTime,
  formatOfferedTime,
  isOfferableDay,
  isOnTheGrid,
  isRealDay,
  lastOfferableDay,
  START_TIMES,
  WEEKDAYS,
  weekdayOf,
  weeksOfMonth,
  withFrom,
} from '@/features/help/offered-times';

const TODAY = '2026-11-20';

describe('formatOfferedTime', () => {
  it('formats a date as its short weekday, day and month, then the span', () => {
    expect(
      formatOfferedTime({ kind: 'date', date: '2026-12-01', from: '10:00', to: '11:00' }),
    ).toBe('Tue 1 Dec, 10:00–11:00 am');
  });

  it('formats a day of the week in the plural, then the span', () => {
    expect(
      formatOfferedTime({ kind: 'weekday', weekday: 'monday', from: '14:00', to: '15:30' }),
    ).toBe('Mondays, 2:00–3:30 pm');
  });

  it('writes am and pm on both ends of a span that crosses noon', () => {
    expect(formatClockRange('11:30', '12:30')).toBe('11:30 am–12:30 pm');
    expect(formatClockRange('07:00', '21:00')).toBe('7:00 am–9:00 pm');
  });

  it('treats noon as pm and writes it as 12', () => {
    expect(formatClockRange('12:00', '13:30')).toBe('12:00–1:30 pm');
    expect(formatClockTime('12:00')).toBe('12:00 pm');
    expect(formatClockTime('07:30')).toBe('7:30 am');
  });

  it('keeps every label short enough for three to fit the database’s 180 characters', () => {
    const spans = START_TIMES.flatMap((from) =>
      endTimesAfter(from).map((to) => formatClockRange(from, to)),
    );
    const longestSpan = Math.max(...spans.map((span) => span.length));
    const weekdayLabels = WEEKDAYS.map((weekday) =>
      formatOfferedTime({ kind: 'weekday', weekday, from: '11:30', to: '12:30' }),
    );
    const dateLabel = formatOfferedTime({
      kind: 'date',
      date: '2026-12-30',
      from: '11:30',
      to: '12:30',
    });

    expect(longestSpan).toBe('11:30 am–12:30 pm'.length);
    for (const label of [...weekdayLabels, dateLabel]) {
      expect(label.length * 3).toBeLessThanOrEqual(180);
    }
  });
});

describe('the half-hour grid', () => {
  it('runs from 7:00 am to 9:00 pm in steps of 30 minutes', () => {
    expect(CALL_CLOCK_TIMES[0]).toBe('07:00');
    expect(CALL_CLOCK_TIMES[1]).toBe('07:30');
    expect(CALL_CLOCK_TIMES.at(-1)).toBe('21:00');
    expect(CALL_CLOCK_TIMES).toHaveLength(29);
  });

  it.each(['07:15', '06:30', '21:30', '7:00', '24:00', 'noon', ''])(
    'refuses %j as off the grid',
    (time) => {
      expect(isOnTheGrid(time)).toBe(false);
    },
  );

  it('offers a start up to 8:30 pm, and only ends after the start', () => {
    expect(START_TIMES.at(-1)).toBe('20:30');
    expect(endTimesAfter('10:00')[0]).toBe('10:30');
    expect(endTimesAfter('10:00')).not.toContain('10:00');
    expect(endTimesAfter('20:30')).toEqual(['21:00']);
    expect(endTimesAfter(null)[0]).toBe('07:30');
  });
});

describe('calendar days', () => {
  it.each(['2026-02-30', '2026-13-01', '2026-11-31', '26-11-20', 'tomorrow', ''])(
    'refuses %j as not a real day',
    (day) => {
      expect(isRealDay(day)).toBe(false);
    },
  );

  it('accepts a leap day only in a leap year', () => {
    expect(isRealDay('2028-02-29')).toBe(true);
    expect(isRealDay('2027-02-29')).toBe(false);
  });

  it('adds days across a month and a year', () => {
    expect(addDaysToDay('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDaysToDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDay('2026-12-01', -1)).toBe('2026-11-30');
  });

  it('offers a date from today to 60 days after it', () => {
    expect(lastOfferableDay(TODAY)).toBe('2027-01-19');
    expect(isOfferableDay(TODAY, TODAY)).toBe(true);
    expect(isOfferableDay('2027-01-19', TODAY)).toBe(true);
    expect(isOfferableDay('2026-11-19', TODAY)).toBe(false);
    expect(isOfferableDay('2027-01-20', TODAY)).toBe(false);
  });

  it('knows the day of the week', () => {
    expect(weekdayOf('2026-11-20')).toBe('friday');
    expect(weekdayOf('2026-12-01')).toBe('tuesday');
    expect(weekdayOf('2026-12-06')).toBe('sunday');
  });

  it('lays a month out in weeks, Monday first, with blanks for other months', () => {
    const weeks = weeksOfMonth('2026-12');

    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(weeks[4]).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      null,
      null,
      null,
    ]);
  });

  it('moves between months across a year and names them', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(formatCalendarMonth('2026-12')).toBe('December 2026');
  });

  it('reads today in Atlantic time, not in UTC', () => {
    expect(atlanticDayOf(new Date('2026-11-20T15:00:00.000Z'))).toBe('2026-11-20');
    expect(atlanticDayOf(new Date('2026-12-01T02:00:00.000Z'))).toBe('2026-11-30');
  });
});

describe('a time being picked', () => {
  const complete = { kind: 'date', date: '2026-12-01', from: '10:00', to: '11:00' } as const;

  it('starts from the box’s time, or from "A date" with nothing picked', () => {
    expect(draftOf(complete)).toEqual({
      kind: 'date',
      date: '2026-12-01',
      weekday: null,
      from: '10:00',
      to: '11:00',
    });
    expect(draftOf(null)).toEqual({
      kind: 'date',
      date: null,
      weekday: null,
      from: null,
      to: null,
    });
  });

  it('is complete once it has a day and a span that would be accepted', () => {
    expect(completedTime(draftOf(complete), TODAY)).toEqual(complete);
    expect(
      completedTime(
        { ...draftOf(null), kind: 'weekday', weekday: 'monday', from: '14:00', to: '15:30' },
        TODAY,
      ),
    ).toEqual({ kind: 'weekday', weekday: 'monday', from: '14:00', to: '15:30' });
  });

  it('is not complete while a part is missing or would be refused', () => {
    expect(completedTime(draftOf(null), TODAY)).toBeNull();
    expect(completedTime({ ...draftOf(complete), to: null }, TODAY)).toBeNull();
    expect(completedTime({ ...draftOf(complete), kind: 'weekday' }, TODAY)).toBeNull();
    expect(completedTime({ ...draftOf(complete), date: '2026-11-19' }, TODAY)).toBeNull();
    expect(completedTime({ ...draftOf(complete), date: '2027-01-20' }, TODAY)).toBeNull();
    expect(completedTime({ ...draftOf(complete), from: '11:00', to: '10:00' }, TODAY)).toBeNull();
  });

  it('clears "To" when a new "From" is not before it, and keeps it otherwise', () => {
    const draft = draftOf(complete);

    expect(withFrom(draft, '09:30').to).toBe('11:00');
    expect(withFrom(draft, '11:00').to).toBeNull();
    expect(withFrom(draft, '12:00').to).toBeNull();
    expect(withFrom(draft, null).to).toBeNull();
  });
});
