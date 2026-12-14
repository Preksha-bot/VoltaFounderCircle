/**
 * Tests for the small lines of a board card (spec 03 R24, B2): above all, that a name is written
 * only for a blocker shared with a name (privacy rule 2), and that the age is counted in days.
 */

import { describe, expect, it } from 'vitest';

import { founderLine, sharedAgoLine } from '@/features/board/card-lines';
import { sharedDayAgo } from '@/features/board/shared-day';

describe('founderLine', () => {
  it('writes the fixed without-name wording for a blocker shared without a name', () => {
    expect(founderLine({ kind: 'unnamed' })).toBe('a founder (name not shared)');
  });

  it('writes name and company together for a blocker shared with a name', () => {
    expect(
      founderLine({ kind: 'named', fullName: 'Mei Tanaka', companyName: 'Lumen Health' }),
    ).toBe('Mei Tanaka, Lumen Health');
  });
});

describe('sharedAgoLine', () => {
  const now = new Date('2026-11-20T15:00:00.000Z');

  it('reads "Shared today" on the day it was shared', () => {
    expect(sharedAgoLine({ sharedOn: '2026-11-20' }, now)).toBe('Shared today');
  });

  it('reads "Shared 2 days ago" two days later', () => {
    expect(sharedAgoLine({ sharedOn: '2026-11-18' }, now)).toBe('Shared 2 days ago');
  });
});

describe('sharedDayAgo', () => {
  it('counts whole days on the Atlantic calendar, not 24-hour blocks', () => {
    // 00:30 UTC on the 21st is still the evening of the 20th in Halifax, the card's own day.
    expect(sharedDayAgo('2026-11-20', new Date('2026-11-21T00:30:00.000Z'))).toBe('today');
    // 04:00 UTC is midnight in Halifax in winter: the 21st has begun there.
    expect(sharedDayAgo('2026-11-20', new Date('2026-11-21T03:59:00.000Z'))).toBe('today');
    expect(sharedDayAgo('2026-11-20', new Date('2026-11-21T04:00:00.000Z'))).toBe('yesterday');
  });

  it('keeps to the Atlantic calendar in summer time too', () => {
    // 03:00 UTC is midnight in Halifax in summer.
    expect(sharedDayAgo('2026-07-10', new Date('2026-07-11T02:59:00.000Z'))).toBe('today');
    expect(sharedDayAgo('2026-07-10', new Date('2026-07-11T03:00:00.000Z'))).toBe('yesterday');
  });

  it('switches to weeks after seven days', () => {
    expect(sharedDayAgo('2026-11-06', new Date('2026-11-20T15:00:00.000Z'))).toBe('2 weeks ago');
  });

  it('reads "today" for a day that is ahead of the clock', () => {
    expect(sharedDayAgo('2026-11-25', new Date('2026-11-20T15:00:00.000Z'))).toBe('today');
  });
});
