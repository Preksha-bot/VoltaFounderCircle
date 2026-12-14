/**
 * Tests of `src/features/staff/help-taps.ts`: what the asker tapped after a reply or a call offer, as the labels
 * Volta's two pages show (spec 01 L-1; spec 04 C23; ASSUMPTIONS G9, G10).
 */

import { describe, expect, it } from 'vitest';

import { callOfferTapLabels, replyTapLabels } from '@/features/staff/help-taps';

const TAPPED_AT = new Date('2026-11-18T15:00:00.000Z');

describe('replyTapLabels', () => {
  it('says nothing for a reply the asker has not tapped on', () => {
    expect(replyTapLabels({ helpedAt: null, talkMoreAt: null })).toEqual([]);
  });

  it('names "This helped" and "Talk more" as the drafts name them, in that order', () => {
    expect(replyTapLabels({ helpedAt: TAPPED_AT, talkMoreAt: TAPPED_AT })).toEqual([
      'This helped',
      'Talk more',
    ]);
  });

  it('names only the tap that was made', () => {
    expect(replyTapLabels({ helpedAt: null, talkMoreAt: TAPPED_AT })).toEqual(['Talk more']);
  });
});

describe('callOfferTapLabels', () => {
  it('says nothing for a call offer the asker has not tapped on', () => {
    expect(callOfferTapLabels({ bookingTappedAt: null, didTalkAnswer: null })).toEqual([]);
  });

  it('says that the asker tapped to book, before any answer to "Did you talk?"', () => {
    expect(callOfferTapLabels({ bookingTappedAt: TAPPED_AT, didTalkAnswer: null })).toEqual([
      'Tapped to book',
    ]);
  });

  it.each([
    ['yes_it_helped', 'Did you talk? Yes, it helped'],
    ['yes', 'Did you talk? Yes'],
    ['not_yet', 'Did you talk? Not yet'],
    ['did_not_happen', "Did you talk? It didn't happen"],
  ] as const)('writes the answer %s out in the drafts’ words', (didTalkAnswer, label) => {
    expect(callOfferTapLabels({ bookingTappedAt: TAPPED_AT, didTalkAnswer })).toEqual([
      'Tapped to book',
      label,
    ]);
  });
});
