/**
 * The helper's own call offer on a blocker, as they see it again after sending (spec 04 C2 to C5,
 * C25; ASSUMPTIONS G1, G7, G8, G13, G17; the owner's change of 27 Nov).
 *
 * It takes the place of the call-offer form: one offer per helper per blocker (G1). Top to
 * bottom: what the offer says, or when its details were deleted (`./CallOfferContentBlock.tsx`);
 * when it was sent; that the asker tapped to book (the card above then says who asked: G13); and
 * the thank-you once the asker answered "Yes, it helped" (C25).
 *
 * A Server Component. Everything on it is the helper's own.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Card, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import type { SentCallOffer } from '../types';

import { CallOfferContentBlock } from './CallOfferContentBlock';

/** Props of `SentCallOfferCard`. */
export interface SentCallOfferCardProps {
  readonly offer: SentCallOffer;
}

/** Renders the helper's own call offer. */
export function SentCallOfferCard({ offer }: SentCallOfferCardProps): ReactElement {
  return (
    <Card as="section" variant="item" heading={helpCopy.yourCallOffer} headingLevel={2}>
      <Stack gap="2h">
        <CallOfferContentBlock content={offer.content} />
        <Text size="xs" tone="faint">
          {helpCopy.sentOn(formatDate(offer.sentAt))}
        </Text>
        {offer.bookingTappedAt !== null && (
          <Text size="sm" tone="soft">
            {helpCopy.bookingTapped}
          </Text>
        )}
        {offer.wasThanked && (
          <Text size="sm" tone="soft">
            {helpCopy.callThanked}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
