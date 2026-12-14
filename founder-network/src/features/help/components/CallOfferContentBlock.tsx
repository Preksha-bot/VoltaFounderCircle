/**
 * What a call offer says, as the helper who sent it reads it again (spec 04 C2 to C5; ASSUMPTIONS
 * G2, G7, G8, G17; the owner's change of 27 Nov): on the helper's page under "Your call offer",
 * and on their "Help you've given" list (G19).
 *
 * While the details are kept: how to book (the booking link and the times, each on its own line,
 * whichever the offer has: G8); how to talk and the optional line in quotation marks, only for an
 * offer made before 27 Nov that has them (the form no longer asks for either). Once the clean-up
 * has run, only the line saying when the details were deleted (spec 08 P2; G7); for an offer on
 * record with no details at all, the line saying they are missing (`./CallOfferDetailsGone.tsx`).
 *
 * A Server Component. Everything on it is the helper's own.
 */

import type { ReactElement } from 'react';

import { DefinitionList, Stack, Text, type DefinitionItem } from '@/ui';

import { helpCopy } from '../copy';
import type { CallBooking, CallOfferContent } from '../types';

import { CallOfferDetailsGone } from './CallOfferDetailsGone';
import { HelpTextBlock } from './HelpTextBlock';

/** Props of `CallOfferContentBlock`. */
export interface CallOfferContentBlockProps {
  readonly content: CallOfferContent;
}

/** How the offer is booked: the link on one line and the times on the next, whichever it has. */
function bookingLines(booking: CallBooking): ReactElement {
  return (
    <Stack gap="1">
      {booking.bookingUrl !== null && <Text>{booking.bookingUrl}</Text>}
      {booking.times.length > 0 && <Text>{helpCopy.typedTimesList(booking.times)}</Text>}
    </Stack>
  );
}

/** The rows of the offer: how to book, and how to talk when an older offer has a video link. */
function detailItems(content: Extract<CallOfferContent, { kind: 'available' }>): DefinitionItem[] {
  const howToBook = { term: helpCopy.howToBook, description: bookingLines(content.booking) };
  if (content.videoUrl === null) return [howToBook];
  return [howToBook, { term: helpCopy.howToTalk, description: content.videoUrl }];
}

/** Renders what the offer says, or the line saying its details were deleted or are missing. */
export function CallOfferContentBlock({ content }: CallOfferContentBlockProps): ReactElement {
  if (content.kind !== 'available') return <CallOfferDetailsGone content={content} />;
  return (
    <>
      <DefinitionList items={detailItems(content)} />
      {content.note !== null && <HelpTextBlock text={content.note} isQuoted />}
    </>
  );
}
