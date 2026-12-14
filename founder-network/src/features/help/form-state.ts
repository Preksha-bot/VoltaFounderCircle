/**
 * What the reply and call-offer forms work out in the browser before and after they call a
 * Server Action (spec 04 M6, C7; ASSUMPTIONS G12; the owner's change of 11 Dec): which contact
 * details the helper changed, which of them this answer shares, and which field a refusal is
 * about.
 *
 * Pure and client-safe: no `server-only` line, types only from elsewhere. The RULES are the
 * server's (`./input-rules.ts`, `settings.updateContactDetails`); nothing here decides whether a
 * value is acceptable.
 */

import type { ContactDetails } from '@/features/settings';
import type { ActionError } from '@/lib/action-result';

import type { HelpErrorReason } from './copy';
import type { ContactShare, HelpContactChange } from './types';

/**
 * What the two boxes behind "Change" hold while the helper types: text. An empty box is a detail
 * not shared on this answer (the owner's change of 11 Dec).
 */
export interface ContactFormValues {
  readonly email: string;
  readonly slackMemberId: string;
}

/** A field of the reply or call-offer form that a refusal can be shown under. */
export type HelpFormField = 'text' | 'booking' | 'times' | 'email' | 'slackMemberId';

/**
 * A refusal a help form can meet: one of this feature's own reasons, or one of the two reasons
 * of `settings.updateContactDetails` about a detail the forms can change.
 */
type HelpFormReason = HelpErrorReason | 'email_invalid' | 'slack_member_id_invalid';

/** The field each refusal is about. A reason that is not here is about the whole form. */
const FIELD_BY_REASON: ReadonlyMap<HelpFormReason, HelpFormField> = new Map([
  ['reply_empty', 'text'],
  ['reply_too_long', 'text'],
  ['booking_url_invalid', 'booking'],
  // The owner's change of 27 Nov: "no way to book" and every refused time show under the times.
  ['call_needs_a_way_to_book', 'times'],
  ['call_time_date_invalid', 'times'],
  ['call_time_date_past', 'times'],
  ['call_time_date_too_far', 'times'],
  ['call_time_off_grid', 'times'],
  ['call_time_ends_before_it_starts', 'times'],
  // 11 Dec: offered times with nothing shared. Under the times, which are what needs a contact.
  ['call_times_need_contact', 'times'],
  // The two reasons of `settings.updateContactDetails` a help form can meet.
  ['email_invalid', 'email'],
  ['slack_member_id_invalid', 'slackMemberId'],
]);

/** The contact details as saved, as the two boxes show them. */
export function toContactFormValues(contact: ContactDetails): ContactFormValues {
  return { email: contact.email, slackMemberId: contact.slackMemberId ?? '' };
}

/**
 * Works out what the helper changed under "How they can reach you" (spec 04 M6), to be saved in
 * their Settings before the help is sent.
 *
 * Only a box that holds text, and whose text differs from what is saved, is a change. So sending
 * help changes nothing in Settings unless the helper typed a new detail here; the new detail is
 * also shared (`contactShare`). The text is sent as typed: the settings feature says whether it
 * is an email address or a member ID.
 *
 * An EMPTY box is never a change (the owner's change of 11 Dec). It means "do not share this on
 * this answer", and Settings keep what they hold:
 * - an empty email address is never sent to `settings.updateContactDetails`, which would refuse
 *   it (the address cannot be cleared);
 * - an empty Slack box NO LONGER clears the Slack member ID in Settings. That is a deliberate
 *   change from spec 04 M6, under which emptying the box here cleared it. A member ID is now
 *   cleared on the Settings page only.
 *
 * @returns null when nothing was changed.
 */
export function contactChange(
  saved: ContactDetails,
  values: ContactFormValues,
): HelpContactChange | null {
  const email = values.email.trim();
  const slackMemberId = values.slackMemberId.trim();
  const isEmailChanged = email !== '' && email !== saved.email;
  const isSlackChanged = slackMemberId !== '' && slackMemberId !== (saved.slackMemberId ?? '');
  if (!isEmailChanged && !isSlackChanged) return null;
  return {
    ...(isEmailChanged ? { email } : {}),
    ...(isSlackChanged ? { slackMemberId } : {}),
  };
}

/**
 * Works out which contact details this one answer shares, from what the two boxes hold when the
 * helper presses send (the owner's change of 11 Dec): a box with text in it is shared, an empty
 * one is not. Both, one or neither.
 *
 * @param isSlackLinkAvailable G14: whether Volta's Slack workspace ID is set. Without it there
 *   is no Slack box and no Slack button for anyone, so a member ID held in Settings is not
 *   shared: the helper was never shown a box to empty.
 * @returns what to send as `share` with the reply or the call offer. The server decides what is
 *   saved: it shares a Slack member ID only when one is really held.
 */
export function contactShare(
  values: ContactFormValues,
  isSlackLinkAvailable: boolean,
): ContactShare {
  return {
    email: values.email.trim() !== '',
    slackMemberId: isSlackLinkAvailable && values.slackMemberId.trim() !== '',
  };
}

/**
 * Finds the field a refusal is about, so the form can show the message under that field.
 *
 * @returns undefined for a reason that is about the whole form (not allowed, the blocker has
 *   closed, already sent, unavailable).
 */
export function helpFormFieldForReason(reason: string): HelpFormField | undefined {
  // A refusal's reason arrives as any text (`ActionError`). One that is not a key finds nothing.
  const fieldByAnyReason: ReadonlyMap<string, HelpFormField> = FIELD_BY_REASON;
  return fieldByAnyReason.get(reason);
}

/**
 * The message to show under one field: the last refusal's, when it is about that field.
 *
 * @param failure the last send's refusal, or null when there is none.
 * @returns undefined when there is nothing to show there (what the UI kit's `error` prop takes).
 */
export function fieldError(failure: ActionError | null, field: HelpFormField): string | undefined {
  if (failure === null || helpFormFieldForReason(failure.reason) !== field) return undefined;
  return failure.message;
}

/**
 * The message to show for the whole form: the last refusal's, when it is about no one field.
 * A refusal about a field is shown under that field only, so it is announced once.
 */
export function formError(failure: ActionError | null): string | null {
  if (failure === null || helpFormFieldForReason(failure.reason) !== undefined) return null;
  return failure.message;
}
