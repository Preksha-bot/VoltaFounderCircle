/**
 * What the contact details form holds and does: the text of its four boxes, its ONE Save, and
 * what the last Save came back with (spec 04 M4 to M6; phase2-code-standards, section 5: "a
 * failed save keeps what the founder entered").
 *
 * Used by `ContactDetailsForm` and by nothing else; that file says what the four fields are. All
 * of it is React state: nothing typed is stored or sent before Save is pressed.
 *
 * The rules are the server's. A refused field comes back with its own reason: its message is
 * handed to that field's box, and to that box only, so it is announced once.
 *
 * A hook, so it runs in Client Components only.
 */

import { useState, useTransition, type ChangeEvent } from 'react';

import { updateContactDetailsAction } from '../actions';
import { contactFieldForReason, type ContactField } from '../contact-fields';
import type { ContactDetails } from '../types';

import { NOTHING_TO_REPORT, SAVED, sendSave, type SaveStatus } from './save-request';

/** What the four boxes hold while the founder types: text only, empty for "none". */
type ContactFormValues = Readonly<Record<ContactField, string>>;

/** The props every one of the four boxes shares: its text, and the refusal if it is about it. */
export interface ContactFieldProps {
  readonly name: ContactField;
  readonly value: string;
  readonly onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /** The message of the last Save's refusal when it was about this field. */
  readonly error: string | undefined;
}

/** What `useContactDetailsForm` hands the form. */
export interface ContactDetailsFormState {
  /** The props to spread on one of the four boxes. */
  readonly fieldProps: (field: ContactField) => ContactFieldProps;
  /** What to say beside Save: nothing while a refusal is shown under its own field. */
  readonly statusBesideSave: SaveStatus;
  /** True while a Save is running. */
  readonly isSaving: boolean;
  /** Sends the four boxes as they stand. A refusal keeps everything that was typed. */
  readonly save: () => void;
}

function toFormValues(contact: ContactDetails): ContactFormValues {
  return {
    email: contact.email,
    slackMemberId: contact.slackMemberId ?? '',
    bookingUrl: contact.bookingUrl ?? '',
    videoUrl: contact.videoUrl ?? '',
  };
}

/**
 * Holds the contact details form and runs its Save.
 *
 * @param contact the contact details as saved: what the boxes start with.
 */
export function useContactDetailsForm(contact: ContactDetails): ContactDetailsFormState {
  const [values, setValues] = useState(() => toFormValues(contact));
  const [status, setStatus] = useState<SaveStatus>(NOTHING_TO_REPORT);
  const [fieldAtFault, setFieldAtFault] = useState<ContactField | undefined>(undefined);
  const [isSaving, startSaving] = useTransition();

  function changeField(field: ContactField, text: string): void {
    setValues((current) => ({ ...current, [field]: text }));
    // "Saved." is no longer true once something is edited. A refusal stays until the next Save,
    // so the founder can read what to change while changing it.
    if (status.kind === 'saved') setStatus(NOTHING_TO_REPORT);
  }

  function save(): void {
    startSaving(async () => {
      const result = await sendSave(() => updateContactDetailsAction(values));
      if (result.ok) {
        setValues(toFormValues(result.value));
        setFieldAtFault(undefined);
        setStatus(SAVED);
        return;
      }
      setFieldAtFault(contactFieldForReason(result.error.reason));
      setStatus({ kind: 'failed', message: result.error.message });
    });
  }

  function fieldProps(field: ContactField): ContactFieldProps {
    return {
      name: field,
      value: values[field],
      onChange: (event) => changeField(field, event.currentTarget.value),
      error: status.kind === 'failed' && fieldAtFault === field ? status.message : undefined,
    };
  }

  return {
    fieldProps,
    // A refusal about one field is shown under that field only, so it is announced once.
    statusBesideSave: fieldAtFault === undefined ? status : NOTHING_TO_REPORT,
    isSaving,
    save,
  };
}
