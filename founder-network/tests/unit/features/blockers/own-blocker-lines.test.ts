/**
 * The small lines on a founder's own open blocker (spec 01 P-2, b.1; spec 03 B4, R44; E9, E11).
 */

import { describe, expect, it } from 'vitest';

import {
  isAnswersFolded,
  postedAgoLine,
  standingLine,
} from '@/features/blockers/own-blocker-lines';

const NOW = new Date('2026-11-20T15:00:00.000Z');

describe('where a blocker stands', () => {
  it('waits for a founder who has been through this until an ask goes out', () => {
    expect(standingLine({ kind: 'waiting' })).toBe("Waiting for a founder who's been through this");
  });

  it('says "Asked 1 founder" after the first ask of the month', () => {
    // E1, E11 (Laura 20 Nov, L3): one founder is asked at a time, so the first count is 1.
    expect(standingLine({ kind: 'asked', askedCount: 1 })).toBe(
      "Asked 1 founder who's been through this. Waiting for a reply.",
    );
  });

  it('says "Asked 2 founders" once the second founder was asked', () => {
    // E4: two founders per blocker over the month. Spec 03 B4 gives this line word for word.
    expect(standingLine({ kind: 'asked', askedCount: 2 })).toBe(
      "Asked 2 founders who've been through this. Waiting for a reply.",
    );
  });

  it('keeps counting when a blocker stays open into another month', () => {
    expect(standingLine({ kind: 'asked', askedCount: 3 })).toBe(
      "Asked 3 founders who've been through this. Waiting for a reply.",
    );
  });

  it('counts the replies and call offers once help has come in', () => {
    expect(standingLine({ kind: 'has_help', replyCount: 2, callOfferCount: 1 })).toBe(
      '2 replies and 1 call offer',
    );
    expect(standingLine({ kind: 'has_help', replyCount: 1, callOfferCount: 0 })).toBe('1 reply');
  });

  it('says of an Only Volta blocker that nobody is asked', () => {
    expect(standingLine({ kind: 'only_volta' })).toBe(
      'Not shared with founders, so nobody is asked.',
    );
  });
});

describe('when a blocker was shared', () => {
  it('reads "Shared today" on the day, and counts the days after it', () => {
    const today = { sharingChoice: 'without_name' as const, postedAt: NOW };
    const earlier = {
      sharingChoice: 'with_name' as const,
      postedAt: new Date('2026-11-18T15:00:00.000Z'),
    };

    expect(postedAgoLine(today, NOW)).toBe('Shared today');
    expect(postedAgoLine(earlier, NOW)).toBe('Shared 2 days ago');
  });

  it('does not call an Only Volta blocker shared', () => {
    expect(postedAgoLine({ sharingChoice: 'volta_only', postedAt: NOW }, NOW)).toBe('Added today');
  });
});

describe('the answers on a card', () => {
  it('fold on all but the newest card once there are three or four cards', () => {
    expect([0, 1, 2, 3].map((index) => isAnswersFolded(index, 4))).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect([0, 1, 2].map((index) => isAnswersFolded(index, 3))).toEqual([false, true, true]);
  });

  it('stay open on every card while there are one or two cards', () => {
    expect([0, 1].map((index) => isAnswersFolded(index, 2))).toEqual([false, false]);
  });
});
