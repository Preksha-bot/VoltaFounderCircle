/**
 * "Did you and … talk?" under a call offer the asker tapped to book on (spec 04 C21 to C23;
 * ASSUMPTIONS G10, H4).
 *
 * While the question is open (no answer yet, or "Not yet") it is the public `DidYouTalkPrompt`,
 * built from the offer and the blocker's headline. A final answer is shown as one line that the
 * signed-in asker may change (H4).
 *
 * A Server Component. Rendered only once `offer.bookingTappedAt` is set: there is no question
 * without a booking tap (G9).
 */

import type { ReactElement } from 'react';

import { firstName } from '@/lib/format';

import type { ReceivedCallOffer } from '../types';

import { DidYouTalkButtons } from './DidYouTalkButtons';
import { DidYouTalkPrompt } from './DidYouTalkPrompt';

/** Props of `CallOfferQuestion`. */
export interface CallOfferQuestionProps {
  readonly offer: ReceivedCallOffer;
  /** The offer's blocker. */
  readonly blockerId: string;
  /** The asker's own blocker's headline, for the question's context line. */
  readonly headline: string;
}

/** Renders the open question, or the answer on record with "Change". */
export function CallOfferQuestion({
  offer,
  blockerId,
  headline,
}: CallOfferQuestionProps): ReactElement {
  const helperFirstName = firstName(offer.helper.fullName);
  const { didTalkAnswer } = offer;
  if (didTalkAnswer !== null && didTalkAnswer !== 'not_yet') {
    return (
      <DidYouTalkButtons
        offerId={offer.offerId}
        helperFirstName={helperFirstName}
        answer={didTalkAnswer}
      />
    );
  }
  return (
    <DidYouTalkPrompt
      question={{
        offerId: offer.offerId,
        blockerId,
        headline,
        helperFirstName,
        currentAnswer: didTalkAnswer,
      }}
    />
  );
}
