/**
 * What the asker tapped after a reply or a call offer, as the short labels Volta's pages show
 * beside it (F14; spec 01 L-1; spec 08 P3).
 *
 * Pure. The dashboard row and the blocker's own page both use it, so a tap reads the same on
 * the two pages. A tap is a fact: nothing here holds what was written (privacy rule 4).
 */

import type { DidTalkAnswer } from '@/features/help';

import { staffCopy } from './copy';

const copy = staffCopy.table;

/** The asker's two taps on a reply: "This helped" and "Talk more". */
export function replyTapLabels(reply: {
  readonly helpedAt: Date | null;
  readonly talkMoreAt: Date | null;
}): string[] {
  return [
    ...(reply.helpedAt === null ? [] : [copy.replyHelped]),
    ...(reply.talkMoreAt === null ? [] : [copy.replyTalkMore]),
  ];
}

/** The asker's booking tap on a call offer, and their answer to "Did you and … talk?". */
export function callOfferTapLabels(offer: {
  readonly bookingTappedAt: Date | null;
  readonly didTalkAnswer: DidTalkAnswer | null;
}): string[] {
  return [
    ...(offer.bookingTappedAt === null ? [] : [copy.callBookingTapped]),
    ...(offer.didTalkAnswer === null
      ? []
      : [copy.didTalkAnswered(staffCopy.didTalkAnswerLabels[offer.didTalkAnswer])]),
  ];
}
