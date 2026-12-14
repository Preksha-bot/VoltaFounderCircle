'use client';

/**
 * The one short reply (spec 04 screen U3-H, M2 to M10; spec 08 P1, P14, S9; ASSUMPTIONS B8, G2,
 * G6).
 *
 * Top to bottom: the hint, which stays above the box at all times (M3); the box, sized for about
 * five lines and limited to 600 characters (M2, B8); the line on the box itself, "Seen by the
 * founder who asked and by Volta's team. Not shown to other founders." (M7, G2; Laura 20 Nov, L2:
 * it names every reader, and promises nothing about encryption, because nothing is encrypted:
 * M8, G6); "How they can reach you" with "Change" (M4 to M6), where an emptied box is a detail
 * this reply does not share (the owner's change of 11 Dec; a reply may share nothing); "Send
 * reply"; and the two deletion dates.
 *
 * There is no option to make the reply public (M10).
 *
 * The reply's id is made at the first press and kept: a second press, or a press after a failed
 * send, sends the same id, so it can never make a second reply (spec 08 S9; `./use-help-send.ts`,
 * shared with the call-offer form). A refused send keeps everything the helper typed and says
 * what to change (phase2-code-standards, section 5). The browser's own validation is off
 * (`noValidate`): every refusal is the server's, in one place.
 *
 * A Client Component because it holds what is being typed. The text leaves the browser only in
 * the Server Action's request body (spec 08 P11): never in an address, never in browser storage.
 */

import { useState, type ReactElement } from 'react';

import type { ContactDetails } from '@/features/settings';
import { MAX_REPLY_LENGTH } from '@/lib/limits';
import { Button, InlineMessage, Notice, Stack, Text, TextArea } from '@/ui';

import { sendReplyAction } from '../actions';
import { helpCopy } from '../copy';
import {
  contactChange,
  contactShare,
  fieldError,
  formError,
  type ContactFormValues,
} from '../form-state';
import type { FounderIdentity, HelpTextRetention } from '../types';

import { ContactRow } from './ContactRow';
import { useHelpSend } from './use-help-send';

/** The rows the box shows before it scrolls: "about 3-5 lines" (spec 04 M2). */
const REPLY_BOX_ROWS = 5;

/** Props of `ReplyForm`. */
export interface ReplyFormProps {
  readonly blockerId: string;
  /** The helper: their own name and company, for "How they can reach you". */
  readonly me: FounderIdentity;
  /** The helper's contact details as saved, to tell what they changed. */
  readonly savedContact: ContactDetails;
  /** What the contact boxes hold; shared with the call-offer form. */
  readonly contactValues: ContactFormValues;
  readonly onContactChange: (field: keyof ContactFormValues, text: string) => void;
  readonly isSlackLinkAvailable: boolean;
  /** The two numbers of the deletion wording (G5). */
  readonly retention: HelpTextRetention;
  /** Called once the reply is saved. */
  readonly onSent: () => void;
}

/** Renders the reply form. */
export function ReplyForm({
  blockerId,
  me,
  savedContact,
  contactValues,
  onContactChange,
  isSlackLinkAvailable,
  retention,
  onSent,
}: ReplyFormProps): ReactElement {
  const [text, setText] = useState('');
  const { failure, isSending, send: sendHelp } = useHelpSend(onSent);
  const wholeFormError = formError(failure);

  function send(): void {
    sendHelp((replyId) =>
      sendReplyAction({
        replyId,
        blockerId,
        text,
        contact: contactChange(savedContact, contactValues),
        // 11 Dec: a box left empty is a detail this reply does not share.
        share: contactShare(contactValues, isSlackLinkAvailable),
      }),
    );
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
        <Stack gap="1h">
          <TextArea
            label={helpCopy.replyLabel}
            labelHidden
            hint={helpCopy.replyHint}
            name="text"
            rows={REPLY_BOX_ROWS}
            maxLength={MAX_REPLY_LENGTH}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            error={fieldError(failure, 'text')}
          />
          <InlineMessage>{helpCopy.replyPrivacyLine}</InlineMessage>
        </Stack>
        <ContactRow
          me={me}
          values={contactValues}
          onChange={onContactChange}
          isSlackLinkAvailable={isSlackLinkAvailable}
          emailError={fieldError(failure, 'email')}
          slackMemberIdError={fieldError(failure, 'slackMemberId')}
        />
        {wholeFormError !== null && <Notice tone="error">{wholeFormError}</Notice>}
        <Stack gap="2" align="start">
          <Button
            variant="primary"
            type="submit"
            pending={isSending}
            pendingLabel={helpCopy.sending}
          >
            {helpCopy.sendReply}
          </Button>
          {/* Not in the drafts: where the two deletion dates are shown (spec 04 G11). */}
          <Text size="xs" tone="muted">
            {helpCopy.deletion(retention.keptDaysAfterClose, retention.backupRetentionDays)}
          </Text>
        </Stack>
      </Stack>
    </form>
  );
}
