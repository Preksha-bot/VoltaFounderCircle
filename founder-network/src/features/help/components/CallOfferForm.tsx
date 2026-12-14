'use client';

/**
 * The one call offer, "about 30 minutes" (spec 04 screen U4-H, C1 to C7a; spec 08 S9;
 * ASSUMPTIONS G7, G8; the owner's change of 27 Nov).
 *
 * Top to bottom:
 * - How to book (`CallOfferBookingFields`): three time boxes, each picked from a calendar or a
 *   day of the week with a span of time, and the booking link, filled in from the helper's
 *   Settings when they have one (C2, C3). All four are optional; an offer may carry times, a
 *   link, or both.
 * - "How they can reach you", the line "Seen by the founder who asked and by Volta's team. Not
 *   shown to other founders." (C7a; Laura 20 Nov, L2: the reply box's line, because staff read a
 *   call offer's details too), "Send offer" and the two deletion dates (the offer's details are
 *   deleted on the reply's schedule: G7). An emptied contact box is a detail this offer does not
 *   share (the owner's change of 11 Dec). An offer with times needs one of the two shared, since
 *   a time is confirmed by message: the server says so under the times
 *   (`call_times_need_contact`). An offer with only a booking link may share nothing.
 * No video link and no optional line are asked for any more.
 *
 * "Send offer" works once there is at least one time or a booking link, and says so under it
 * until then. That is a courtesy: the server checks the same and every other rule
 * (`input-rules.ts`), and a refused send keeps everything the helper picked and typed and says
 * what to change. The browser's own validation is off (`noValidate`).
 *
 * The link typed here is for THIS offer; it does not change the helper's Settings. The offer's
 * id is made at the first press and kept, so a second press makes no copy (spec 08 S9;
 * `./use-help-send.ts`, shared with the reply form).
 *
 * A Client Component because it holds what is being picked and typed.
 */

import { useState, type ReactElement } from 'react';

import type { ContactDetails } from '@/features/settings';
import { MAX_TYPED_TIMES } from '@/lib/limits';
import { Button, InlineMessage, Notice, SectionHeading, Stack, Text } from '@/ui';

import { offerCallAction } from '../actions';
import { helpCopy } from '../copy';
import {
  contactChange,
  contactShare,
  fieldError,
  formError,
  type ContactFormValues,
} from '../form-state';
import type { FounderIdentity, HelpTextRetention, OfferedTime } from '../types';

import { CallOfferBookingFields } from './CallOfferBookingFields';
import { ContactRow } from './ContactRow';
import { useHelpSend } from './use-help-send';

/** One empty box per time a helper may offer (G8: up to three). */
const NO_TIMES: readonly (OfferedTime | null)[] = Array.from(
  { length: MAX_TYPED_TIMES },
  () => null,
);

/** Props of `CallOfferForm`. */
export interface CallOfferFormProps {
  readonly blockerId: string;
  /** The helper: their own name and company, for "How they can reach you". */
  readonly me: FounderIdentity;
  /** The helper's contact details as saved: the booking link to start from, and what to compare. */
  readonly savedContact: ContactDetails;
  /** What the contact boxes hold; shared with the reply form. */
  readonly contactValues: ContactFormValues;
  readonly onContactChange: (field: keyof ContactFormValues, text: string) => void;
  readonly isSlackLinkAvailable: boolean;
  /** The two numbers of the deletion wording (G5; the offer's details go with the reply: G7). */
  readonly retention: HelpTextRetention;
  /** Today in Atlantic time, `YYYY-MM-DD`, from the app's clock: the calendars start here. */
  readonly today: string;
  /** Called once the offer is saved. */
  readonly onSent: () => void;
}

/** The boxes that hold a time, in order: what is sent. */
function pickedTimes(times: readonly (OfferedTime | null)[]): OfferedTime[] {
  return times.filter((time): time is OfferedTime => time !== null);
}

/** Renders the call-offer form. */
export function CallOfferForm({
  blockerId,
  me,
  savedContact,
  contactValues,
  onContactChange,
  isSlackLinkAvailable,
  retention,
  today,
  onSent,
}: CallOfferFormProps): ReactElement {
  // C3: the helper's booking link from Settings is there to start with; it may be emptied.
  const [bookingUrl, setBookingUrl] = useState(savedContact.bookingUrl ?? '');
  const [times, setTimes] = useState(NO_TIMES);
  const { failure, isSending, send: sendHelp } = useHelpSend(onSent);
  const wholeFormError = formError(failure);
  const hasAWayToBook = pickedTimes(times).length > 0 || bookingUrl.trim() !== '';

  function send(): void {
    if (!hasAWayToBook) return;
    sendHelp((offerId) =>
      offerCallAction({
        offerId,
        blockerId,
        bookingUrl,
        times: pickedTimes(times),
        contact: contactChange(savedContact, contactValues),
        // 11 Dec: a box left empty is a detail this offer does not share.
        share: contactShare(contactValues, isSlackLinkAvailable),
      }),
    );
  }

  function changeTime(index: number, time: OfferedTime | null): void {
    setTimes((current) => current.map((old, place) => (place === index ? time : old)));
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <Stack gap="4">
        <SectionHeading level={3}>{helpCopy.callHeading}</SectionHeading>
        <CallOfferBookingFields
          times={times}
          onTimeChange={changeTime}
          today={today}
          bookingUrl={bookingUrl}
          onBookingUrlChange={setBookingUrl}
          bookingError={fieldError(failure, 'booking')}
          timesError={fieldError(failure, 'times')}
        />
        <ContactRow
          me={me}
          values={contactValues}
          onChange={onContactChange}
          isSlackLinkAvailable={isSlackLinkAvailable}
          emailError={fieldError(failure, 'email')}
          slackMemberIdError={fieldError(failure, 'slackMemberId')}
        />
        <InlineMessage>{helpCopy.callPrivacyLine}</InlineMessage>
        {wholeFormError !== null && <Notice tone="error">{wholeFormError}</Notice>}
        <Stack gap="2" align="start">
          <Button
            variant="primary"
            type="submit"
            disabled={!hasAWayToBook}
            pending={isSending}
            pendingLabel={helpCopy.sending}
          >
            {helpCopy.sendOffer}
          </Button>
          {!hasAWayToBook && <InlineMessage>{helpCopy.sendNeedsAWayToBook}</InlineMessage>}
          {/* Not in the drafts: where the two deletion dates are shown (spec 04 G11). */}
          <Text size="xs" tone="muted">
            {helpCopy.deletion(retention.keptDaysAfterClose, retention.backupRetentionDays)}
          </Text>
        </Stack>
      </Stack>
    </form>
  );
}
