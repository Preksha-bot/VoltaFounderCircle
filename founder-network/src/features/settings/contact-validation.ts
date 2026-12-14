/**
 * Turns a refused contact detail into an error a founder can act on (spec 04 M6; spec 07 A2.4;
 * `phase2-build-kit/CONTRACTS.md`, section 5, settings).
 *
 * Two things can refuse a contact detail: our own schema, before anything is saved, and the
 * database's constraints, as the backstop. Both end in the same four reasons, each with the
 * message for its field, and neither ever repeats what the founder typed (privacy rule 6).
 */

import { appError, databaseRuleBroken, isNotPermittedError, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { CONTACT_FIELDS, REASON_BY_CONTACT_FIELD, type ContactField } from './contact-fields';
import { settingsCopy } from './copy';
import { updateContactDetailsInputSchema } from './schemas';
import type { UpdateContactDetailsInput } from './types';

/** The database constraint that guards each field (`docs/database.md`, section 9). */
const FIELD_BY_DATABASE_RULE: ReadonlyMap<string, ContactField> = new Map([
  ['network_settings_email_looks_valid', 'email'],
  ['network_settings_slack_member_id_format', 'slackMemberId'],
  ['network_settings_booking_url_is_a_web_link', 'bookingUrl'],
  ['network_settings_video_url_is_a_web_link', 'videoUrl'],
]);

const INVALID_INPUT = appError('invalid_input', 'invalid_input', settingsCopy.invalidInput);

/** The error for one field at fault: its reason token and the message for that field. */
function contactFieldError(field: ContactField): AppError {
  const reason = REASON_BY_CONTACT_FIELD[field];
  return appError('invalid_input', reason, settingsCopy.contact.errors[reason]);
}

/**
 * Checks and tidies the input of `updateContactDetails`.
 *
 * @returns the input with text trimmed and blank optional fields turned to null, or the error
 *   for the first field at fault in the form's order: `email_invalid`,
 *   `slack_member_id_invalid`, `booking_url_invalid` or `video_url_invalid`. Input that is not
 *   shaped as contact details at all gets the general `invalid_input`.
 */
export function parseContactDetailsInput(input: unknown): Result<UpdateContactDetailsInput> {
  const parsed = updateContactDetailsInputSchema.safeParse(input);
  if (parsed.success) return ok(parsed.data);

  // Only the path of each issue is read: an issue's message can quote the input.
  const pathsAtFault = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  const field = CONTACT_FIELDS.find((candidate) => pathsAtFault.has(candidate));
  return err(field === undefined ? INVALID_INPUT : contactFieldError(field));
}

/**
 * Translates an error thrown while saving contact details.
 *
 * @returns the field's error when the database refused the value: one of the four
 *   `network_settings_…` constraints, or the row rule that refuses a row without an email
 *   address (a `42501`, which on this update can mean nothing else: the person's own row is
 *   the only one the statement can reach). Undefined for anything else, which the caller
 *   rethrows.
 */
export function contactDetailsErrorFromDatabase(error: unknown): AppError | undefined {
  if (isNotPermittedError(error)) return contactFieldError('email');
  const rule = databaseRuleBroken(error);
  const field = rule === undefined ? undefined : FIELD_BY_DATABASE_RULE.get(rule);
  return field === undefined ? undefined : contactFieldError(field);
}
