/**
 * Unit tests for the display helpers in `format.ts`.
 *
 * Every date is fixed and `now` is always passed in: the helpers never read the clock.
 */

import { describe, expect, it } from 'vitest';

import {
  firstName,
  formatDate,
  formatMonth,
  formatShortMonth,
  onOneLine,
  pluralise,
  timeAgo,
} from '@/lib/format';

describe('formatDate', () => {
  it('writes the day first, a short month and the year', () => {
    expect(formatDate(new Date('2026-11-20T15:00:00Z'))).toBe('20 Nov 2026');
  });

  it('does not pad a one-digit day', () => {
    expect(formatDate(new Date('2026-03-05T15:00:00Z'))).toBe('5 Mar 2026');
  });

  it('uses the Halifax calendar day by default, not the UTC one', () => {
    // 02:30 UTC on the 21st is 10:30 pm on the 20th in Halifax (UTC-4 in winter).
    expect(formatDate(new Date('2026-11-21T02:30:00Z'))).toBe('20 Nov 2026');
  });

  it('follows daylight saving time in Halifax', () => {
    // 02:30 UTC on 2 July is 11:30 pm on 1 July in Halifax (UTC-3 in summer).
    expect(formatDate(new Date('2026-07-02T02:30:00Z'))).toBe('1 Jul 2026');
  });

  it('uses the time zone it is given', () => {
    expect(formatDate(new Date('2026-11-21T02:30:00Z'), 'UTC')).toBe('21 Nov 2026');
  });

  it('writes September as "Sep"', () => {
    expect(formatDate(new Date('2026-09-15T15:00:00Z'))).toBe('15 Sep 2026');
  });
});

describe('formatShortMonth', () => {
  it('gives the short month name', () => {
    expect(formatShortMonth(new Date('2026-10-12T15:00:00Z'))).toBe('Oct');
  });

  it('uses the Halifax calendar month by default', () => {
    // 01:00 UTC on 1 November is still 31 October in Halifax.
    expect(formatShortMonth(new Date('2026-11-01T01:00:00Z'))).toBe('Oct');
  });
});

describe('formatMonth', () => {
  it('writes a stored month as the month name and the year', () => {
    expect(formatMonth('2026-11')).toBe('November 2026');
  });

  it('handles the first and last months of a year', () => {
    expect(formatMonth('2026-01')).toBe('January 2026');
    expect(formatMonth('2026-12')).toBe('December 2026');
  });

  it.each(['2026-13', '2026-00', '2026-1', 'November 2026', '2026-11-20', ''])(
    'refuses %j, which is not a YYYY-MM month',
    (input) => {
      expect(() => formatMonth(input)).toThrow(RangeError);
    },
  );
});

describe('timeAgo', () => {
  const now = new Date('2026-11-20T16:00:00Z'); // noon on 20 Nov in Halifax

  it('says "today" for the same calendar day', () => {
    expect(timeAgo(new Date('2026-11-20T12:30:00Z'), now)).toBe('today');
  });

  it('says "yesterday" for the calendar day before, even when under 24 hours ago', () => {
    // 11 pm on 19 Nov in Halifax, 13 hours before `now`.
    expect(timeAgo(new Date('2026-11-20T03:00:00Z'), now)).toBe('yesterday');
  });

  it('counts days up to six', () => {
    expect(timeAgo(new Date('2026-11-18T16:00:00Z'), now)).toBe('2 days ago');
    expect(timeAgo(new Date('2026-11-14T16:00:00Z'), now)).toBe('6 days ago');
  });

  it('counts whole weeks from seven days', () => {
    expect(timeAgo(new Date('2026-11-13T16:00:00Z'), now)).toBe('1 week ago');
    expect(timeAgo(new Date('2026-10-30T16:00:00Z'), now)).toBe('3 weeks ago');
    expect(timeAgo(new Date('2026-10-22T16:00:00Z'), now)).toBe('4 weeks ago');
  });

  it('counts months of 30 days from thirty days', () => {
    expect(timeAgo(new Date('2026-10-21T16:00:00Z'), now)).toBe('1 month ago');
    expect(timeAgo(new Date('2026-08-20T16:00:00Z'), now)).toBe('3 months ago');
  });

  it('counts years from 365 days', () => {
    expect(timeAgo(new Date('2025-11-20T16:00:00Z'), now)).toBe('1 year ago');
    expect(timeAgo(new Date('2024-06-01T16:00:00Z'), now)).toBe('2 years ago');
  });

  it('says "today" for an instant after now', () => {
    expect(timeAgo(new Date('2026-11-25T16:00:00Z'), now)).toBe('today');
  });

  it('is not thrown off by the clocks changing between the two dates', () => {
    // Clocks went back in Halifax on 1 Nov 2026; these are 5 calendar days apart.
    expect(timeAgo(new Date('2026-10-30T15:00:00Z'), new Date('2026-11-04T16:00:00Z'))).toBe(
      '5 days ago',
    );
  });

  it('counts days in the time zone it is given', () => {
    // 03:00 UTC on the 20th is the 20th in UTC and the 19th in Halifax.
    expect(timeAgo(new Date('2026-11-20T03:00:00Z'), now, 'UTC')).toBe('today');
  });
});

describe('pluralise', () => {
  it('gives the singular for exactly one', () => {
    expect(pluralise(1, 'reply', 'replies')).toBe('reply');
  });

  it('gives the plural for zero and for more than one', () => {
    expect(pluralise(0, 'reply', 'replies')).toBe('replies');
    expect(pluralise(2, 'reply', 'replies')).toBe('replies');
  });

  it('returns the word without the count', () => {
    expect(`${3} ${pluralise(3, 'call offer', 'call offers')}`).toBe('3 call offers');
  });
});

describe('firstName', () => {
  it('gives the first word of a full name', () => {
    expect(firstName('Mei Tanaka')).toBe('Mei');
  });

  it('gives a one-word name back unchanged', () => {
    expect(firstName('Leah')).toBe('Leah');
  });

  it('ignores space around the name and between its parts', () => {
    expect(firstName('  Sofia   Martel ')).toBe('Sofia');
  });

  it('keeps a hyphenated first name whole', () => {
    expect(firstName('Jean-Luc Roy')).toBe('Jean-Luc');
  });

  it('gives an empty string for an empty or blank name', () => {
    expect(firstName('')).toBe('');
    expect(firstName('   ')).toBe('');
  });
});

describe('onOneLine', () => {
  it('turns every run of spaces, line breaks and control characters into one space', () => {
    expect(onOneLine('  one\r\n two\t\tthree\u2028four\u0085five\u0000six  ')).toBe(
      'one two three four five six',
    );
  });

  it('leaves a text that is already one line as it is', () => {
    expect(onOneLine('Pricing for a multi-site customer')).toBe(
      'Pricing for a multi-site customer',
    );
  });
});
