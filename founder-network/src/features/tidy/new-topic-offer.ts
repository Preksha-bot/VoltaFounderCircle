/**
 * The signed offer of a new topic (F2; CONTRACTS section 0 rule 8 and section 7 position 6;
 * spec 02 A3.9, A4.5; spec 06 C14; ASSUMPTIONS D2, H2).
 *
 * Nothing of a preview is stored (privacy rule 5), so the open page holds the tidy step's
 * result and sends it back with the final save. A new topic is the one part of a card every
 * other founder will see, so the save accepts one only with proof that the tidy step offered
 * exactly that topic to exactly this founder. The proof is a code signed with `ctx.linkSigner`:
 * it carries the purpose, the founder's id and the proposal, and works for 7 days.
 *
 * The code is signed, not encrypted: what it carries can be read by whoever holds it. That is
 * the founder's own page, and the names in it are topic names that passed the layer 3 checks.
 */

import { MS_PER_DAY } from '@/lib/clock';
import type { TokenSigner, TokenVerification } from '@/lib/signed-token';
import type { NewTopicProposal } from '@/features/topics';

import { newTopicOfferPayloadSchema, type NewTopicOfferPayload } from './schemas';

/**
 * How long an offer works after the preview: long enough for a page left open (spec 08 S10).
 * CONTRACTS section 7, position 6.
 */
export const NEW_TOPIC_OFFER_VALID_DAYS = 7;

/**
 * Signs the offer of one new topic to one founder.
 *
 * @param personId the founder the card is shown to: nobody else can use the offer.
 * @param offeredAt when the preview was made, from `ctx.clock.now()`.
 * @returns the code to put on the card as `offerToken`.
 */
export function signNewTopicOffer(
  signer: TokenSigner,
  personId: string,
  proposal: NewTopicProposal,
  offeredAt: Date,
): string {
  const payload: NewTopicOfferPayload = { purpose: 'new_topic_offer', personId, proposal };
  const expiresAt = new Date(offeredAt.getTime() + NEW_TOPIC_OFFER_VALID_DAYS * MS_PER_DAY);
  return signer.sign(payload, expiresAt);
}

/**
 * Checks a code a page sent back: our signature, not expired at `now`, and a new-topic offer
 * (the purpose is part of the schema, so a weekly email's link is refused as malformed).
 *
 * Whose offer it is, is NOT checked here: the service compares `personId` with who is asking.
 */
export function verifyNewTopicOffer(
  signer: TokenSigner,
  offerToken: string,
  now: Date,
): TokenVerification<NewTopicOfferPayload> {
  return signer.verify(offerToken, newTopicOfferPayloadSchema, now);
}
