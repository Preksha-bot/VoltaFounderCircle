/**
 * "Where it stands" and the "Who helped?" choices (E9, E11, F11).
 */

import { describe, expect, it } from 'vitest';

import type { BlockerHelpSummary, HelpFact } from '@/features/help';

import { helpersOf, standingOf } from '@/features/blockers/standing';

function fact(id: string, personId: string, fullName: string): HelpFact {
  return {
    id,
    helper: { personId, fullName, companyName: 'Tidewrack Labs' },
    sentAt: new Date('2026-11-18T12:00:00.000Z'),
  };
}

const NO_HELP: BlockerHelpSummary = { blockerId: 'b', replies: [], callOffers: [] };

describe('where an open blocker stands', () => {
  it('says an Only Volta blocker is not shared, whatever else is true of it', () => {
    const help = { ...NO_HELP, replies: [fact('r1', 'p1', 'Mei Tanaka')] };
    expect(standingOf({ sharingChoice: 'volta_only', asksSentCount: 2 }, help)).toEqual({
      kind: 'only_volta',
    });
  });

  it('waits for a founder until an ask goes out', () => {
    expect(standingOf({ sharingChoice: 'without_name', asksSentCount: 0 }, NO_HELP)).toEqual({
      kind: 'waiting',
    });
    expect(standingOf({ sharingChoice: 'with_name', asksSentCount: 0 }, undefined)).toEqual({
      kind: 'waiting',
    });
  });

  it('says how many founders were asked with the real count: 1, then 2', () => {
    // E1, E4 (Laura 20 Nov, L3): one founder is asked at a time, two over the month.
    expect(standingOf({ sharingChoice: 'without_name', asksSentCount: 1 }, NO_HELP)).toEqual({
      kind: 'asked',
      askedCount: 1,
    });
    expect(standingOf({ sharingChoice: 'with_name', asksSentCount: 2 }, NO_HELP)).toEqual({
      kind: 'asked',
      askedCount: 2,
    });
  });

  it('counts replies and call offers as soon as there is one', () => {
    const help = {
      ...NO_HELP,
      replies: [fact('r1', 'p1', 'Mei Tanaka')],
      callOffers: [fact('c1', 'p2', 'Sam Oduya')],
    };
    expect(standingOf({ sharingChoice: 'without_name', asksSentCount: 2 }, help)).toEqual({
      kind: 'has_help',
      replyCount: 1,
      callOfferCount: 1,
    });
  });
});

describe('the "Who helped?" choices', () => {
  it('lists every founder who replied or offered a call, each once', () => {
    const help = {
      ...NO_HELP,
      replies: [fact('r1', 'p1', 'Mei Tanaka'), fact('r2', 'p2', 'Sam Oduya')],
      callOffers: [fact('c1', 'p1', 'Mei Tanaka')],
    };
    expect(helpersOf(help).map((helper) => helper.fullName)).toEqual(['Mei Tanaka', 'Sam Oduya']);
  });

  it('is empty when nobody has helped', () => {
    expect(helpersOf(NO_HELP)).toEqual([]);
    expect(helpersOf(undefined)).toEqual([]);
  });
});
