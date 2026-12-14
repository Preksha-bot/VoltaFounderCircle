/**
 * Tests for the help feature's input schemas, where their SHAPE is a rule of its own (spec 04 M6,
 * C23; spec 08 S11; ASSUMPTIONS G10).
 *
 * A Server Action can be reached by a POST made by hand, so what a schema lets through is what a
 * stranger to the forms can send. The reply and call-offer forms change two contact details at
 * most, the email address and the Slack member ID; "Send reply" must never be a way to change the
 * booking or video link in the sender's Settings.
 */

import { describe, expect, it } from 'vitest';

import {
  answerDidYouTalkInputSchema,
  didYouTalkAskedInputSchema,
  isId,
  offerCallInputSchema,
  sendReplyInputSchema,
} from '@/features/help/schemas';
import { DID_TALK_ANSWERS } from '@/features/help/types';

const REPLY_ID = '5c0f6a0e-0000-4000-8000-0000000000c1';
const OFFER_ID = '5c0f6a0e-0000-4000-8000-0000000000d1';
const BLOCKER_ID = '5c0f6a0e-0000-4000-8000-0000000000b1';
const SHARE = { email: true, slackMemberId: false };

/** A contact change as a request made by hand could carry it: every field Settings can save. */
const EVERY_SETTINGS_FIELD = {
  email: 'mei@lumen.example',
  slackMemberId: 'U1H63D8SZ',
  bookingUrl: 'https://book.example/somewhere-else',
  videoUrl: 'https://video.example/somewhere-else',
};
const WHAT_THE_FORMS_SEND = { email: 'mei@lumen.example', slackMemberId: 'U1H63D8SZ' };

describe('the contact change of a reply and of a call offer', () => {
  it('keeps the email address and the Slack member ID of a reply, and drops a booking or video link', () => {
    const parsed = sendReplyInputSchema.parse({
      replyId: REPLY_ID,
      blockerId: BLOCKER_ID,
      text: 'We asked our champion to book 15 minutes.',
      contact: EVERY_SETTINGS_FIELD,
      share: SHARE,
    });

    expect(parsed.contact).toEqual(WHAT_THE_FORMS_SEND);
  });

  it('does the same for a call offer, whose own booking link is a field of the offer', () => {
    const parsed = offerCallInputSchema.parse({
      offerId: OFFER_ID,
      blockerId: BLOCKER_ID,
      bookingUrl: 'https://book.example/mei',
      times: [],
      contact: EVERY_SETTINGS_FIELD,
      share: SHARE,
    });

    expect(parsed.contact).toEqual(WHAT_THE_FORMS_SEND);
    expect(parsed.bookingUrl).toBe('https://book.example/mei');
  });

  it('still takes no change at all, and a change of one detail', () => {
    const reply = { replyId: REPLY_ID, blockerId: BLOCKER_ID, text: 'A few lines.', share: SHARE };

    expect(sendReplyInputSchema.parse({ ...reply, contact: null }).contact).toBeNull();
    expect(
      sendReplyInputSchema.parse({ ...reply, contact: { slackMemberId: 'U1H63D8SZ' } }).contact,
    ).toEqual({ slackMemberId: 'U1H63D8SZ' });
  });
});

describe('the answer to "Did you and … talk?"', () => {
  it.each(DID_TALK_ANSWERS)('takes %s, one of the four', (answer) => {
    expect(answerDidYouTalkInputSchema.safeParse({ offerId: OFFER_ID, answer }).success).toBe(true);
  });

  it('takes no fifth answer', () => {
    expect(
      answerDidYouTalkInputSchema.safeParse({ offerId: OFFER_ID, answer: 'maybe' }).success,
    ).toBe(false);
  });
});

describe('ids', () => {
  it('knows an id from text that is not one', () => {
    expect(isId(OFFER_ID)).toBe(true);
    expect(isId('not-an-id')).toBe(false);
    expect(isId('')).toBe(false);
  });

  it('keeps each offer id once, in the order first given, and drops what is not an id', () => {
    const parsed = didYouTalkAskedInputSchema.parse({
      offerIds: [OFFER_ID, 'not-an-id', REPLY_ID, OFFER_ID],
    });

    expect(parsed.offerIds).toEqual([OFFER_ID, REPLY_ID]);
  });
});
