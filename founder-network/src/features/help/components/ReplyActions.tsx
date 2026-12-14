'use client';

/**
 * The two buttons under a reply the asker received, "This helped" and "Talk more", and what
 * "Talk more" opens (spec 04 M14 to M20, U3-A; spec 07 A2; ASSUMPTIONS G13, G15).
 *
 * - Neither button is required (M14). Each saves on one tap, with no confirm.
 * - "This helped" thanks the helper (M15). Once tapped, a line says so in its place.
 * - Before "Talk more" is tapped, the line under the card says what the tap does to both
 *   founders: "Talk more shows you how to reach …. … will see your name and company." (M18).
 *   The tap is the asker's opt-in (M20): only then does the server hand over how to reach the
 *   helper, and only then is it rendered, as the hand-off panel.
 * - There is no way to reply back inside the OS (M24) and no way to make the reply public (M10).
 * - The owner's change of 11 Dec: a helper may share no contact details with a reply. Then there
 *   is no "Talk more" button and no line about it; one muted line says "… did not share contact
 *   details." in their place. The same line is shown when a tap opens nothing because the helper
 *   has since removed the detail they shared. "This helped" is unaffected.
 * A failed tap changes nothing on screen and shows the message.
 *
 * A Client Component because it holds the two taps. Before the tap its props carry no contact
 * detail of the helper at all: `handOff` is null until the server recorded "Talk more", and
 * `hasNoContact` says only that there is none to give.
 */

import { useState, useTransition, type ReactElement } from 'react';

import { Button, Inline, InlineMessage, Stack, Text } from '@/ui';

import { markReplyHelpedAction, tapTalkMoreAction } from '../actions';
import { helpCopy } from '../copy';
import type { HandOff } from '../types';

import { sendAction } from './browser-helpers';
import { HandOffPanel } from './HandOffPanel';

/** Props of `ReplyActions`. */
export interface ReplyActionsProps {
  readonly replyId: string;
  /** The helper's first name, for the wording. */
  readonly helperFirstName: string;
  /** True when "This helped" was already tapped when the page was rendered. */
  readonly wasHelped: boolean;
  /** The hand-off, when "Talk more" was already tapped when the page was rendered; else null. */
  readonly handOff: HandOff | null;
  /**
   * True when there is no way to reach the helper through this reply (`TalkMore` of kind
   * `no_contact`): no "Talk more" button is shown, and one line says so instead.
   */
  readonly hasNoContact: boolean;
}

/** Renders the buttons that are still to tap, the line about "Talk more", and the hand-off. */
export function ReplyActions({
  replyId,
  helperFirstName,
  wasHelped,
  handOff,
  hasNoContact,
}: ReplyActionsProps): ReactElement {
  const [hasJustHelped, setHasJustHelped] = useState(false);
  const [openedHandOff, setOpenedHandOff] = useState<HandOff | null>(null);
  // A tap that was recorded and opened nothing: the helper removed the detail they had shared.
  const [hasLostContact, setHasLostContact] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSavingHelped, startSavingHelped] = useTransition();
  const [isSavingTalkMore, startSavingTalkMore] = useTransition();
  const isHelped = wasHelped || hasJustHelped;
  const shownHandOff = handOff ?? openedHandOff;
  const showsNoContact = shownHandOff === null && (hasNoContact || hasLostContact);
  const showsTalkMore = shownHandOff === null && !showsNoContact;

  function tapThisHelped(): void {
    setErrorMessage(null);
    startSavingHelped(async () => {
      const result = await sendAction(() => markReplyHelpedAction({ replyId }));
      if (result.ok) setHasJustHelped(true);
      else setErrorMessage(result.error.message);
    });
  }

  function tapTalkMore(): void {
    setErrorMessage(null);
    startSavingTalkMore(async () => {
      const result = await sendAction(() => tapTalkMoreAction({ replyId }));
      if (!result.ok) setErrorMessage(result.error.message);
      else if (result.value === null) setHasLostContact(true);
      else setOpenedHandOff(result.value);
    });
  }

  return (
    <Stack gap="2h">
      <Inline gap="2">
        {isHelped ? (
          <InlineMessage tone="success">{helpCopy.helpedDone(helperFirstName)}</InlineMessage>
        ) : (
          <Button
            size="sm"
            onClick={tapThisHelped}
            pending={isSavingHelped}
            pendingLabel={helpCopy.saving}
          >
            {helpCopy.thisHelped}
          </Button>
        )}
        {showsTalkMore && (
          <Button
            size="sm"
            onClick={tapTalkMore}
            pending={isSavingTalkMore}
            pendingLabel={helpCopy.saving}
          >
            {helpCopy.talkMore}
          </Button>
        )}
      </Inline>
      {showsTalkMore && (
        <Text size="xs" tone="muted">
          {helpCopy.talkMoreLine(helperFirstName)}
        </Text>
      )}
      {showsNoContact && (
        <Text size="xs" tone="muted">
          {helpCopy.noContactShared(helperFirstName)}
        </Text>
      )}
      {errorMessage !== null && <InlineMessage tone="error">{errorMessage}</InlineMessage>}
      {shownHandOff !== null && <HandOffPanel handOff={shownHandOff} />}
    </Stack>
  );
}
