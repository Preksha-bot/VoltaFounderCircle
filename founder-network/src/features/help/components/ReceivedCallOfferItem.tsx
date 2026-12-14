/**
 * One call offer as the founder who posted the blocker reads it (spec 04 U4-A, C8 to C25;
 * ASSUMPTIONS G7, G9, G10, G15, G17).
 *
 * Top to bottom: "… can talk for about 30 minutes." with the helper's name and company; the
 * helper's optional line in quotation marks and how to talk (the helper's video link), only for
 * an offer made before 27 Nov that has them (the form no longer asks for either); how to book
 * (`./CallOfferBooking.tsx`: "Book a time", the time buttons, or both); and, once the asker tapped to
 * book, "Did you and … talk?" (`./CallOfferQuestion.tsx`; G10). "None of these work" is not a
 * booking tap, so it never brings the question (G9). An offer whose details were deleted, or are
 * missing, shows one line saying so in their place (`./CallOfferDetailsGone.tsx`).
 *
 * A Server Component. It is rendered for the asker only (G15).
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import { firstName, formatDate } from '@/lib/format';
import { Card, Divider, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import type { ReceivedCallOffer } from '../types';

import { CallOfferBooking } from './CallOfferBooking';
import { CallOfferDetailsGone } from './CallOfferDetailsGone';
import { CallOfferQuestion } from './CallOfferQuestion';
import { HelpTextBlock } from './HelpTextBlock';

/** Props of `ReceivedCallOfferItem`. */
export interface ReceivedCallOfferItemProps {
  readonly offer: ReceivedCallOffer;
  /** The offer's blocker, for the question it may bring. */
  readonly blockerId: string;
  /** The asker's own blocker's headline, for the question's context line. */
  readonly headline: string;
}

/** Renders one received call offer as a list item. */
export function ReceivedCallOfferItem(props: ReceivedCallOfferItemProps): ReactElement {
  const { offer, blockerId, headline } = props;
  const { helper, content } = offer;
  return (
    <Card
      as="li"
      variant="item"
      heading={helpCopy.canTalk(helper.fullName, helper.companyName)}
      headingLevel={3}
    >
      <Stack gap="3">
        {content.kind !== 'available' ? (
          <CallOfferDetailsGone content={content} />
        ) : (
          <>
            {content.note !== null && <HelpTextBlock text={content.note} isQuoted />}
            {content.videoUrl !== null && (
              <Text size="sm" tone="soft">
                {helpCopy.howToTalk}{' '}
                <Link href={content.videoUrl} target="_blank" rel="noopener noreferrer">
                  {content.videoUrl}
                </Link>
              </Text>
            )}
            <CallOfferBooking
              offerId={offer.offerId}
              helperFirstName={firstName(helper.fullName)}
              booking={content.booking}
            />
          </>
        )}
        <Text size="xs" tone="faint">
          {helpCopy.sentOn(formatDate(offer.sentAt))}
        </Text>
        {offer.bookingTappedAt !== null && (
          <>
            <Divider />
            <CallOfferQuestion offer={offer} blockerId={blockerId} headline={headline} />
          </>
        )}
      </Stack>
    </Card>
  );
}
