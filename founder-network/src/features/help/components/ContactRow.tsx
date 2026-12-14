'use client';

/**
 * "How they can reach you" on the reply and call-offer forms (spec 04 M4 to M6, U3-H; ASSUMPTIONS
 * G12, G14, G18).
 *
 * Filled in from the helper's own name, company and the contact details in their Settings: name,
 * company and email (G12). "Change" opens the two details that can be changed here: the email
 * address, and the Slack member ID the founder pastes in once, with a hint on where to find it
 * (G18). A line says when the founder they help also gets a "Message on Slack" button: only when
 * a member ID is held and Volta's workspace ID is set (spec 04 M5; G14).
 *
 * Sharing either detail is the helper's choice, answer by answer (the owner's change of 11 Dec):
 * both boxes are marked optional, a line under the label says that an empty box is not shared,
 * and the value shows only what will be shared: the name and company alone once the email box is
 * empty. With both empty a line says that nothing is shared. Emptying a box changes nothing in
 * Settings (`contactChange`); it only leaves that detail out of this answer (`contactShare`).
 *
 * Controlled: the forms' parent holds what is typed, so switching between the reply and the call
 * offer keeps it. What was changed is saved by the server when the help is sent, not before.
 *
 * A Client Component because "Change" opens the fields. Its props are the helper's own details.
 */

import { useState, type ReactElement } from 'react';

import { Button, Inline, Stack, Text, TextInput } from '@/ui';

import { helpCopy } from '../copy';
import { contactShare, type ContactFormValues } from '../form-state';
import type { FounderIdentity } from '../types';

/** Props of `ContactRow`. */
export interface ContactRowProps {
  /** The helper: their own name and company. */
  readonly me: FounderIdentity;
  /** What the two boxes hold. */
  readonly values: ContactFormValues;
  /** Called with a box's new text as the helper types. */
  readonly onChange: (field: keyof ContactFormValues, text: string) => void;
  /** G14: whether Volta's Slack workspace ID is set. Without it there is no Slack box. */
  readonly isSlackLinkAvailable: boolean;
  /** The server's refusal about the email address, if the last send had one. */
  readonly emailError: string | undefined;
  /** The server's refusal about the Slack member ID, if the last send had one. */
  readonly slackMemberIdError: string | undefined;
}

/** Renders the contact line with "Change", or the fields once "Change" was pressed. */
export function ContactRow({
  me,
  values,
  onChange,
  isSlackLinkAvailable,
  emailError,
  slackMemberIdError,
}: ContactRowProps): ReactElement {
  const [isChanging, setIsChanging] = useState(false);
  // A refusal about one of the two boxes opens them, so the message has a field to sit under.
  const showsFields = isChanging || emailError !== undefined || slackMemberIdError !== undefined;
  // 11 Dec: what this answer shares is what the two boxes hold. An empty box is not shared.
  const share = contactShare(values, isSlackLinkAvailable);
  const sharesNothing = !share.email && !share.slackMemberId;

  return (
    <Stack gap="2">
      <Text size="sm" tone="muted">
        {helpCopy.contactLabel}
      </Text>
      <Text size="xs" tone="muted">
        {helpCopy.contactOptionalLine}
      </Text>
      <Inline gap="3" justify="between">
        <Text>
          {share.email
            ? helpCopy.contactValue(me.fullName, me.companyName, values.email)
            : helpCopy.nameAndCompany(me.fullName, me.companyName)}
        </Text>
        {!showsFields && (
          <Button variant="link" size="sm" onClick={() => setIsChanging(true)}>
            {helpCopy.change}
          </Button>
        )}
      </Inline>
      {share.slackMemberId && (
        <Text size="xs" tone="muted">
          {helpCopy.contactWithSlack}
        </Text>
      )}
      {sharesNothing && (
        <Text size="xs" tone="muted">
          {helpCopy.contactNothingShared}
        </Text>
      )}
      {showsFields && (
        <Stack gap="3">
          <TextInput
            label={helpCopy.emailLabel}
            optionalMark={helpCopy.optionalMark}
            name="contactEmail"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(event) => onChange('email', event.currentTarget.value)}
            error={emailError}
          />
          {isSlackLinkAvailable && (
            <TextInput
              label={helpCopy.slackMemberIdLabel}
              optionalMark={helpCopy.optionalMark}
              hint={helpCopy.slackMemberIdHint}
              name="contactSlackMemberId"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={values.slackMemberId}
              onChange={(event) => onChange('slackMemberId', event.currentTarget.value)}
              error={slackMemberIdError}
            />
          )}
        </Stack>
      )}
    </Stack>
  );
}
