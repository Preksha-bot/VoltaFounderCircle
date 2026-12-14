'use client';

/**
 * The contact details form: how a founder this person helped can reach them (spec 04 M4 to M6,
 * C3, C4; ASSUMPTIONS G12, G17, G18).
 *
 * Four text fields and ONE Save: the email address (from the OS, changeable, never empty), the
 * Slack member ID the founder pastes in once, with a hint on where to find it (G18), the booking
 * link and the video link. There is no phone number (G17).
 *
 * The rules are the server's. A refused field comes back with its own reason, and its message
 * is shown under that field; everything the founder typed stays in the form (phase2-code-
 * standards, section 5). The browser's own validation is switched off (`noValidate`) so that
 * every refusal is said in the section's words, in one place.
 *
 * What is typed, the Save and what it came back with are held by `useContactDetailsForm`
 * (`./use-contact-details-form.ts`); this file is what the form looks like.
 *
 * A Client Component because it holds what is being typed. Its props are the founder's own
 * contact details.
 */

import type { ReactNode } from 'react';

import { Button, Inline, Stack, TextInput } from '@/ui';

import { settingsCopy } from '../copy';
import type { ContactDetails } from '../types';

import { SaveStatusLine } from './SaveStatusLine';
import { useContactDetailsForm } from './use-contact-details-form';

const copy = settingsCopy.contact;

/** Props of `ContactDetailsForm`. */
export interface ContactDetailsFormProps {
  /** The contact details as saved, from `getNetworkSettingsSection`. */
  readonly contact: ContactDetails;
  /**
   * G14: whether Volta's Slack workspace ID is set. Without it no Slack button can be shown to
   * anyone, and the Slack field says so.
   */
  readonly isSlackLinkAvailable: boolean;
}

/** Renders the four contact fields and their one Save button. */
export function ContactDetailsForm({
  contact,
  isSlackLinkAvailable,
}: ContactDetailsFormProps): ReactNode {
  const { fieldProps, statusBesideSave, isSaving, save } = useContactDetailsForm(contact);
  const slackHint = isSlackLinkAvailable
    ? copy.slackMemberId.hint
    : `${copy.slackMemberId.hint} ${copy.slackMemberId.linkNotAvailableNote}`;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Stack gap="4">
        <TextInput
          {...fieldProps('email')}
          type="email"
          label={copy.email.label}
          hint={copy.email.hint}
          autoComplete="email"
          required
        />
        <TextInput
          {...fieldProps('slackMemberId')}
          label={copy.slackMemberId.label}
          optionalMark={copy.optionalMark}
          hint={slackHint}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <TextInput
          {...fieldProps('bookingUrl')}
          type="url"
          label={copy.bookingUrl.label}
          optionalMark={copy.optionalMark}
          hint={copy.bookingUrl.hint}
          autoComplete="off"
        />
        <TextInput
          {...fieldProps('videoUrl')}
          type="url"
          label={copy.videoUrl.label}
          optionalMark={copy.optionalMark}
          hint={copy.videoUrl.hint}
          autoComplete="off"
        />
        <Inline gap="3">
          <Button variant="primary" type="submit" pending={isSaving} pendingLabel={copy.saving}>
            {copy.save}
          </Button>
          <SaveStatusLine status={statusBesideSave} />
        </Inline>
      </Stack>
    </form>
  );
}
