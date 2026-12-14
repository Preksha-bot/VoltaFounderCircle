/**
 * The signed offer of a new topic (F2; CONTRACTS section 0 rule 8 and section 7 position 6;
 * ASSUMPTIONS D2, H2). Pure: a signer made from a fixed test secret, and instants given by hand.
 */

import { describe, expect, it } from 'vitest';

import type { NewTopicProposal } from '@/features/topics';
import { MS_PER_DAY } from '@/lib/clock';
import { createTokenSigner } from '@/lib/signed-token';

import {
  NEW_TOPIC_OFFER_VALID_DAYS,
  signNewTopicOffer,
  verifyNewTopicOffer,
} from '@/features/tidy/new-topic-offer';

const SIGNER = createTokenSigner(Buffer.alloc(32, 7));
const OTHER_SIGNER = createTokenSigner(Buffer.alloc(32, 8));

const PERSON_ID = '0b9f6e0c-6f0e-4c58-9d3e-1f1d3c2b4a59';
const OFFERED_AT = new Date('2026-11-20T15:00:00.000Z');
const PROPOSAL: NewTopicProposal = {
  broadName: 'Talent and team',
  specificName: 'HR, payroll and benefits',
  example: 'Payroll, HR software and staff benefits as the team grows',
};

function daysAfterTheOffer(days: number): Date {
  return new Date(OFFERED_AT.getTime() + days * MS_PER_DAY);
}

describe('the signed offer of a new topic', () => {
  it('carries its purpose, the founder it was made to, and the topic exactly as offered', () => {
    const offerToken = signNewTopicOffer(SIGNER, PERSON_ID, PROPOSAL, OFFERED_AT);
    expect(verifyNewTopicOffer(SIGNER, offerToken, OFFERED_AT)).toEqual({
      ok: true,
      payload: { purpose: 'new_topic_offer', personId: PERSON_ID, proposal: PROPOSAL },
    });
  });

  it('works for 7 days from the preview (CONTRACTS position 6)', () => {
    expect(NEW_TOPIC_OFFER_VALID_DAYS).toBe(7);
    const offerToken = signNewTopicOffer(SIGNER, PERSON_ID, PROPOSAL, OFFERED_AT);
    const justBefore = new Date(daysAfterTheOffer(7).getTime() - 1);
    expect(verifyNewTopicOffer(SIGNER, offerToken, justBefore).ok).toBe(true);
  });

  it('is refused as expired once the 7 days are over', () => {
    const offerToken = signNewTopicOffer(SIGNER, PERSON_ID, PROPOSAL, OFFERED_AT);
    expect(verifyNewTopicOffer(SIGNER, offerToken, daysAfterTheOffer(7))).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('is refused when it was not signed with our secret', () => {
    const offerToken = signNewTopicOffer(OTHER_SIGNER, PERSON_ID, PROPOSAL, OFFERED_AT);
    expect(verifyNewTopicOffer(SIGNER, offerToken, OFFERED_AT)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  it("is refused when it carries another purpose: a weekly email's link is not an offer", () => {
    const emailLink = SIGNER.sign(
      { purpose: 'email_link', action: 'stop', personId: PERSON_ID },
      daysAfterTheOffer(90),
    );
    expect(verifyNewTopicOffer(SIGNER, emailLink, OFFERED_AT)).toEqual({
      ok: false,
      reason: 'malformed',
    });
  });

  it('is refused when the topic in it is not a usable topic', () => {
    const noName = SIGNER.sign(
      {
        purpose: 'new_topic_offer',
        personId: PERSON_ID,
        proposal: { broadName: 'Sales', specificName: '   ', example: null },
      },
      daysAfterTheOffer(7),
    );
    expect(verifyNewTopicOffer(SIGNER, noName, OFFERED_AT).ok).toBe(false);
  });

  it.each(['', 'not-a-token', 'v1.e30.AAAA'])(
    'is refused for %j, which is no code of ours',
    (text) => {
      expect(verifyNewTopicOffer(SIGNER, text, OFFERED_AT).ok).toBe(false);
    },
  );
});
