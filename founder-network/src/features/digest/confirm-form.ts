/**
 * The two hidden fields of a Confirm page's form, and how the Server Action reads them back (F8;
 * spec 07 A1.6, A1.8).
 *
 * The form is a plain `<form>` that works with no script, so what it sends arrives as a
 * `FormData`. It carries the two segments of the page's own address and nothing else. Neither is
 * trusted: the action validates them and the service checks the signed code again.
 *
 * A `'use server'` file may export nothing but actions, which is why these names live here.
 */

import type { EmailLinkInput } from './types';

/**
 * The names of the form's two hidden fields. Not `action`: a control with that name would hide
 * the form's own `action` property from the browser's scripts.
 */
export const CONFIRM_FORM_FIELDS = {
  action: 'linkAction',
  token: 'linkToken',
} as const;

/** A field's text, or an empty text when the form did not send it as text. */
function textField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

/**
 * Reads the two segments back from a submitted Confirm form. A field that is missing, or was
 * sent as a file, reads as empty text, which no schema of ours accepts.
 */
export function readConfirmForm(formData: FormData): EmailLinkInput {
  return {
    action: textField(formData, CONFIRM_FORM_FIELDS.action),
    token: textField(formData, CONFIRM_FORM_FIELDS.token),
  };
}
