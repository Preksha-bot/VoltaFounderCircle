/**
 * Every call offer on one blocker with what it says, on the blocker's own page (F14;
 * ASSUMPTIONS G7, G8, G15, G17; Laura 20 Nov, L2: Volta staff read a call offer's details).
 *
 * STAFF ONLY (privacy rule 4): the page gives this view to the staff role and to nobody else.
 * Of the call itself Volta learns only the asker's answer to "Did you and … talk?".
 *
 * Each row is shown only when the offer has it: the booking link, the times offered (an offer
 * may carry both since the owner's change of 27 Nov), and the video link and the note, which
 * only an offer made before that change can have.
 *
 * An offer with no details shows one muted line in their place: that the 30-day clean-up deleted
 * them and when, or, for an offer on record with no details although none were deleted (which
 * should not happen; `CallOfferContent` of kind `missing`, 12 Dec), that they are missing. The
 * same two lines as a reply with no words (`StaffHelpWords`), as the help feature's own screens
 * do, so one broken row never takes the page down.
 *
 * Not in the drafts: how staff are shown a helper's booking link and video link. They are
 * written out as text, not as links, because staff are not the ones invited to book or to join.
 */

import type { ReactElement } from 'react';

import type {
  CallBooking,
  CallOfferContent,
  CallOfferInFull,
  HelpTextRetention,
} from '@/features/help';
import { formatDate } from '@/lib/format';
import {
  Card,
  DefinitionList,
  EmptyState,
  SectionHeading,
  Stack,
  Text,
  type DefinitionItem,
} from '@/ui';

import { staffCopy } from '../copy';
import { deletedWordsLine } from '../deleted-words';
import { callOfferTapLabels } from '../help-taps';

import { HelpTapBadges } from './HelpTapBadges';
import { StaffHelpWords } from './StaffHelpWords';

/** Props of `StaffCallOfferList`. */
export interface StaffCallOfferListProps {
  /** The call offers, oldest first. */
  readonly callOffers: readonly CallOfferInFull[];
  /** The two numbers of the deletion wording (G5). */
  readonly retention: HelpTextRetention;
}

const copy = staffCopy.blockerPage;

type AvailableContent = Extract<CallOfferContent, { kind: 'available' }>;
type AbsentContent = Exclude<CallOfferContent, { kind: 'available' }>;

/** The one line in place of details that are not there: deleted on a day, or missing. */
function absentDetailsLine(content: AbsentContent, retention: HelpTextRetention): string {
  return content.kind === 'deleted'
    ? deletedWordsLine(content.deletedAt, retention)
    : copy.textMissing;
}

/** How the offer is booked: the link, the times in the helper's order, or both. */
function bookingItems({ bookingUrl, times }: CallBooking): DefinitionItem[] {
  return [
    ...(bookingUrl === null ? [] : [{ term: copy.bookingLink, description: bookingUrl }]),
    ...(times.length === 0
      ? []
      : [{ term: copy.typedTimes, description: times.join(copy.typedTimesSeparator) }]),
  ];
}

/** What an offer says while it is kept: how to book, then a video link and a note if it has them. */
function detailItems(content: AvailableContent, retention: HelpTextRetention): DefinitionItem[] {
  const { videoUrl, note } = content;
  return [
    ...bookingItems(content.booking),
    ...(videoUrl === null ? [] : [{ term: copy.videoLink, description: videoUrl }]),
    ...(note === null
      ? []
      : [
          {
            term: copy.note,
            description: <StaffHelpWords text={note} retention={retention} />,
          },
        ]),
  ];
}

/** Renders each call offer: who sent it and when, what it says, and the asker's taps. */
export function StaffCallOfferList({
  callOffers,
  retention,
}: StaffCallOfferListProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{copy.callOffersHeading}</SectionHeading>
      {callOffers.length === 0 ? (
        <EmptyState title={copy.noCallOffers} />
      ) : (
        <Stack as="ul" gap="2">
          {callOffers.map((offer) => (
            <Card as="li" variant="item" key={offer.offerId}>
              <Stack gap="2">
                <Text as="span" size="sm" tone="muted">
                  {copy.sentBy(
                    offer.helper.fullName,
                    offer.helper.companyName,
                    formatDate(offer.sentAt),
                  )}
                </Text>
                {offer.content.kind === 'available' ? (
                  <DefinitionList items={detailItems(offer.content, retention)} />
                ) : (
                  <Text size="sm" tone="muted">
                    {absentDetailsLine(offer.content, retention)}
                  </Text>
                )}
                <HelpTapBadges labels={callOfferTapLabels(offer)} />
              </Stack>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
