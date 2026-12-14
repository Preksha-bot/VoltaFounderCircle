/**
 * The replies and call offers a founder received on one of their open blockers (spec 04 screens
 * U3-A and U4-A; spec 07 A2; ASSUMPTIONS G9, G13, G15).
 *
 * WHERE IT GOES: the founder's own blocker page, `/network/blockers/[blockerId]`, which the
 * blockers feature owns. That page loads `getRepliesAndOffers(ctx, { blockerId })` and passes
 * the view when the result is ok; for a closed blocker it does not render the panel at all
 * (B13).
 *
 * WHAT IT RENDERS:
 * - For the asker (`view.viewer === 'asker'`): each reply with the helper's name and company
 *   above the text, "This helped" and "Talk more" under it, and the line "Talk more shows you how
 *   to reach …. … will see your name and company." before the tap; after "Talk more", the
 *   hand-off panel (name, address and message as text, each with "Copy"; "Email …" with the
 *   helper's first name; "Message on Slack", with no name, only when `handOff.slackUrl` is set:
 *   CONTRACTS, position 29). The panel shows only what the helper shared; a reply whose helper
 *   shared no contact details has no "Talk more" and says "… did not share contact details."
 *   instead (the owner's change of 11 Dec). Each call offer with "… can talk for about 30
 *   minutes.", the optional line, "Book a time", one button per offered time and "None of these
 *   work", or both (the owner's change of 27 Nov), the line "Booking tells … your name and
 *   company.", and afterwards "Did you and … talk?" with its four answers. The two-date deletion
 *   wording uses `view.retention`.
 * - For a co-founder (`view.viewer === 'co_founder'`): who replied or offered a call and when,
 *   and nothing else. No words and no buttons (G15).
 * - Nothing at all when both lists are empty: the blocker's own card already says it is waiting.
 *
 * A Server Component, with Client Components of the help feature's own for the taps. Every tap
 * calls a Server Action in the help feature's `actions.ts`. A failed tap changes nothing on
 * screen and shows the message.
 */

import type { ReactNode } from 'react';

import { SectionHeading, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import type { RepliesAndOffersView } from '../types';

import { HelpFactList } from './HelpFactList';
import { ReceivedCallOfferItem } from './ReceivedCallOfferItem';
import { ReceivedReplyItem } from './ReceivedReplyItem';

/** Props of `RepliesAndOffersPanel`. */
export interface RepliesAndOffersPanelProps {
  /** From `getRepliesAndOffers(ctx, { blockerId })`. */
  readonly view: RepliesAndOffersView;
}

/** Renders what a founder received on one of their open blockers, by who is looking. */
export function RepliesAndOffersPanel({ view }: RepliesAndOffersPanelProps): ReactNode {
  if (view.replies.length === 0 && view.callOffers.length === 0) return null;
  if (view.viewer === 'co_founder') {
    return <HelpFactList replies={view.replies} callOffers={view.callOffers} />;
  }

  const { keptDaysAfterClose, backupRetentionDays } = view.retention;
  return (
    <Stack gap="5">
      {view.replies.length > 0 && (
        <Stack gap="3">
          <SectionHeading>{helpCopy.repliesHeading}</SectionHeading>
          <Stack as="ul" gap="2h">
            {view.replies.map((reply) => (
              <ReceivedReplyItem key={reply.replyId} reply={reply} />
            ))}
          </Stack>
        </Stack>
      )}
      {view.callOffers.length > 0 && (
        <Stack gap="3">
          <SectionHeading>{helpCopy.callOffersHeading}</SectionHeading>
          <Stack as="ul" gap="2h">
            {view.callOffers.map((offer) => (
              <ReceivedCallOfferItem
                key={offer.offerId}
                offer={offer}
                blockerId={view.blockerId}
                headline={view.headline}
              />
            ))}
          </Stack>
        </Stack>
      )}
      {/* Not in the drafts: where the two deletion dates are shown (spec 04 G11). */}
      <Text size="xs" tone="muted">
        {helpCopy.deletion(keptDaysAfterClose, backupRetentionDays)}
      </Text>
    </Stack>
  );
}
