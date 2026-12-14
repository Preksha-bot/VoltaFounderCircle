'use client';

/**
 * How the asker takes a call offer up (spec 04 C10 to C16, U4-A, D3; spec 07 A2.5; ASSUMPTIONS
 * G8, G9, G13).
 *
 * - "Booking tells … your name and company." comes first, before anything is tapped (C10).
 * - An offer may carry a booking link, times, or both (the owner's change of 27 Nov); each part
 *   that is there is shown, the link first.
 * - With a booking link: "Book a time" opens the helper's own booking tool in a new tab and
 *   records the tap. The helper's tool confirms and fills both calendars; the OS does neither
 *   (C11).
 * - With times: each time is its own button (C12). A tap records the booking tap, copies
 *   the ready-written message, and opens Slack when a Slack link is held, otherwise email with
 *   the message ready to send (C13; spec 04 D3). In Slack the asker pastes, then presses send;
 *   in email they only press send (C14). The OS sends nothing itself (C16).
 * - "None of these work" copies and opens the same message without a time (C15). It is NOT a
 *   booking tap: it records nothing and does not lead to "Did you and … talk?" (G9).
 * - After a time or "None of these work" was tapped, the hand-off panel shows the same details
 *   as text, each with its own "Copy", in case the copy or the app link was blocked (spec 07
 *   A2.2, A2.5).
 * - The owner's change of 11 Dec: a message goes by what the helper shared, Slack first, else
 *   email. When nothing they shared can be used any more (they removed the Slack member ID that
 *   was all they shared), the times are shown as text with "… did not share contact details.",
 *   and there is no button that could only open nothing. "Book a time" is unaffected: it needs
 *   no contact detail.
 * A failed booking tap shows the message; the email or Slack still opened, so nothing is lost.
 *
 * A Client Component because it holds the taps, the clipboard and the opened link. Its props are
 * the asker's own view of one offer (G15).
 */

import { useState, useTransition, type ReactElement } from 'react';

import { Button, Inline, InlineMessage, Stack, Text } from '@/ui';

import { recordBookingTapAction } from '../actions';
import { helpCopy } from '../copy';
import type { CallBookingForAsker, HandOff } from '../types';

import { copyText, openInNewTab, openOwnTool, sendAction } from './browser-helpers';
import { HandOffPanel } from './HandOffPanel';

/** Props of `CallOfferBooking`. */
export interface CallOfferBookingProps {
  readonly offerId: string;
  /** The helper's first name, for the line that comes first. */
  readonly helperFirstName: string;
  readonly booking: CallBookingForAsker;
}

/** What the last tap on a time, or on "None of these work", did. */
type OpenedTool =
  | { readonly kind: 'none' }
  | { readonly kind: 'email' }
  | { readonly kind: 'slack'; readonly wasCopied: boolean | null };

const NOTHING_OPENED: OpenedTool = { kind: 'none' };

/** Renders the line that comes first, the booking buttons, and what the last tap opened. */
export function CallOfferBooking({
  offerId,
  helperFirstName,
  booking,
}: CallOfferBookingProps): ReactElement {
  const { bookingUrl, times } = booking;
  const [chosenHandOff, setChosenHandOff] = useState<HandOff | null>(null);
  const [openedTool, setOpenedTool] = useState<OpenedTool>(NOTHING_OPENED);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  function recordBookingTap(): void {
    setErrorMessage(null);
    startSaving(async () => {
      const result = await sendAction(() => recordBookingTapAction({ offerId }));
      if (!result.ok) setErrorMessage(result.error.message);
    });
  }

  function bookATime(bookingUrl: string): void {
    openInNewTab(bookingUrl);
    recordBookingTap();
  }

  /** Copies the message and opens Slack or email, inside the tap itself (spec 07 D4.3). */
  function copyAndOpen(handOff: HandOff): void {
    const opensSlack = handOff.slackUrl !== null;
    setChosenHandOff(handOff);
    setOpenedTool(opensSlack ? { kind: 'slack', wasCopied: null } : { kind: 'email' });
    void copyText(handOff.message).then((wasCopied) => {
      // Only Slack needs the copy: the email already carries the message (spec 04 C14).
      if (opensSlack) setOpenedTool({ kind: 'slack', wasCopied });
    });
    // A hand-off holds at least one of the two (`HandOff`): Slack when shared, otherwise email.
    const ownTool = handOff.slackUrl ?? handOff.mailtoUrl;
    if (ownTool !== null) openOwnTool(ownTool);
  }

  function pickTime(handOff: HandOff): void {
    recordBookingTap();
    copyAndOpen(handOff);
  }

  return (
    <Stack gap="2h">
      <Text size="sm" tone="soft">
        {helpCopy.bookingTells(helperFirstName)}
      </Text>
      {bookingUrl !== null && (
        <Inline gap="2">
          <Button variant="primary" size="sm" onClick={() => bookATime(bookingUrl)}>
            {helpCopy.bookATime}
          </Button>
        </Inline>
      )}
      {times?.kind === 'no_contact' && (
        <Stack gap="1">
          <Text size="sm">{helpCopy.typedTimesList(times.labels)}</Text>
          <Text size="xs" tone="muted">
            {helpCopy.noContactShared(helperFirstName)}
          </Text>
        </Stack>
      )}
      {times?.kind === 'reachable' && (
        <Stack gap="2" align="start">
          <Inline gap="2">
            {times.options.map((time, position) => (
              // Two times may be alike, so the key is the position in the helper's list.
              <Button key={position} size="sm" onClick={() => pickTime(time.handOff)}>
                {time.label}
              </Button>
            ))}
          </Inline>
          <Button variant="link" size="sm" onClick={() => copyAndOpen(times.noneOfTheseWork)}>
            {helpCopy.noneOfTheseWork}
          </Button>
        </Stack>
      )}
      {isSaving && <InlineMessage>{helpCopy.saving}</InlineMessage>}
      {errorMessage !== null && <InlineMessage tone="error">{errorMessage}</InlineMessage>}
      {openedTool.kind === 'email' && <InlineMessage>{helpCopy.emailOpened}</InlineMessage>}
      {openedTool.kind === 'slack' && openedTool.wasCopied === true && (
        <InlineMessage tone="success">{helpCopy.slackCopied}</InlineMessage>
      )}
      {openedTool.kind === 'slack' && openedTool.wasCopied === false && (
        <InlineMessage tone="warning">{helpCopy.slackCopyFailed}</InlineMessage>
      )}
      {chosenHandOff !== null && <HandOffPanel handOff={chosenHandOff} />}
    </Stack>
  );
}
