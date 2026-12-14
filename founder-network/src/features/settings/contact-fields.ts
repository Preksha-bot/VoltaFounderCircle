/**
 * The four contact details a founder keeps in Settings, as plain data: their order on the form,
 * their limits, and the reason token each one is refused with (spec 04 M4 to M6, C3, C4;
 * ASSUMPTIONS G12, G17, G18).
 *
 * Pure and client-safe. The Zod schemas, the service and the form all read the same lists, so
 * a field cannot be validated one way and shown another.
 */

import type { UpdateContactDetailsInput } from './types';

/** One of the four contact details. There is no phone number (G17). */
export type ContactField = keyof UpdateContactDetailsInput;

/** The reason a contact detail is refused with. Each is code `invalid_input`. */
export type ContactDetailsReason =
  'email_invalid' | 'slack_member_id_invalid' | 'booking_url_invalid' | 'video_url_invalid';

/** The fields in the order the form shows them. The first one at fault is the one reported. */
export const CONTACT_FIELDS: readonly ContactField[] = [
  'email',
  'slackMemberId',
  'bookingUrl',
  'videoUrl',
];

/** The reason each field is refused with. */
export const REASON_BY_CONTACT_FIELD: Readonly<Record<ContactField, ContactDetailsReason>> = {
  email: 'email_invalid',
  slackMemberId: 'slack_member_id_invalid',
  bookingUrl: 'booking_url_invalid',
  videoUrl: 'video_url_invalid',
};

/** The shortest email address the database accepts (`network_settings_email_looks_valid`). */
export const MIN_EMAIL_LENGTH = 3;

/** The longest email address the database accepts (`network_settings_email_looks_valid`). */
export const MAX_EMAIL_LENGTH = 254;

/**
 * The longest Slack member ID the database accepts: `U` or `W` and up to 20 more characters
 * (`network_settings_slack_member_id_format`).
 */
export const MAX_SLACK_MEMBER_ID_LENGTH = 21;

/**
 * The most characters the contact form's Server Action accepts in one field. Well above every
 * real limit, so that a value that is only too long still reaches the service and gets the
 * message for its own field; it exists so that an endless string is turned away at the door.
 *
 * Not in the drafts: the drafts give no such limit. The limits that count are the database's
 * (254 for the email address, 21 for the Slack member ID, 500 for a link).
 */
export const MAX_CONTACT_FORM_FIELD_LENGTH = 2000;

/**
 * Finds the field a refusal is about, so the form can show the message under that field.
 *
 * @returns undefined for a reason that is not about one field (not allowed, unavailable).
 */
export function contactFieldForReason(reason: string): ContactField | undefined {
  return CONTACT_FIELDS.find((field) => REASON_BY_CONTACT_FIELD[field] === reason);
}
