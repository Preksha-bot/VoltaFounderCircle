/**
 * Zod schemas for the settings feature's inputs (F8, F13; spec 04 M6; spec 07 A2.4).
 *
 * The limits are the database's own (`network_settings_…` constraints in
 * `supabase/migrations/0004_network_settings.sql`), so the server and the database never
 * disagree. Each check here is at least as strict as the database's, which makes the database
 * the backstop and this file the place a founder's message comes from.
 */

import { z } from 'zod';

import { MAX_WEB_LINK_LENGTH } from '@/lib/limits';

import {
  MAX_CONTACT_FORM_FIELD_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_SLACK_MEMBER_ID_LENGTH,
  MIN_EMAIL_LENGTH,
} from './contact-fields';
import { DIGEST_SWITCH_NAMES } from './digest-switches';
import type {
  DigestPreferencesInput,
  SetDigestSwitchInput,
  SetDirectoryListingInput,
  StopDigestInput,
  UpdateContactDetailsInput,
} from './types';

/**
 * Text either side of one `@`, with no spaces. The contract's rule is "has an `@`"; this is
 * deliberately no stricter than that plus "no spaces", so an address the OS itself holds is
 * never refused when the help form passes it back unchanged.
 *
 * Not in the drafts: a control character (`\p{Cc}`: NUL, BEL, DEL and the like) is refused too.
 * None can be typed into a text box, and the database cannot store NUL at all, so one that was
 * pasted or sent by a forged request gets the field's own message instead of failing the save.
 */
const EMAIL_PATTERN = /^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+$/u;

/** A Slack member ID: `U` or `W`, then capitals and digits. Never a display name (A2.4). */
const SLACK_MEMBER_ID_PATTERN = /^[UW][A-Z0-9]{5,20}$/;

/**
 * A web link: `http://` or `https://`, in lower case as the database's own check has it, and
 * no spaces. Anything else (`javascript:`, `mailto:`, a bare host) is refused, because the link
 * is shown to another founder as something to tap.
 *
 * Not in the drafts: no control character either, for the reason given on `EMAIL_PATTERN`.
 */
const WEB_LINK_PATTERN = /^https?:\/\/[^\s\p{Cc}]+$/u;

/** Trims a text field; a blank one becomes null, which clears the field. */
function blankToNull(value: string | null): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * A person's sign-in id: anything Postgres reads as a uuid. `z.guid()` and not `z.uuid()`,
 * which also checks the version digit: an id the database holds must never be turned away here,
 * because a person who is turned away is answered with "every switch on".
 */
export const personIdSchema = z.guid();

/** The email address: trimmed, 3 to 254 characters, one `@`. It cannot be cleared. */
const emailSchema = z
  .string()
  .trim()
  .min(MIN_EMAIL_LENGTH)
  .max(MAX_EMAIL_LENGTH)
  .regex(EMAIL_PATTERN);

/** The optional Slack member ID: trimmed; blank or null clears it. */
const slackMemberIdSchema = z
  .string()
  .nullable()
  .transform(blankToNull)
  .pipe(z.string().max(MAX_SLACK_MEMBER_ID_LENGTH).regex(SLACK_MEMBER_ID_PATTERN).nullable());

/** An optional booking or video link: trimmed; blank or null clears it. */
const webLinkSchema = z
  .string()
  .nullable()
  .transform(blankToNull)
  .pipe(
    z
      .string()
      .max(MAX_WEB_LINK_LENGTH)
      .regex(WEB_LINK_PATTERN)
      .refine((link) => URL.canParse(link))
      .nullable(),
  );

/** Input of `setDigestSwitch`: one switch of the weekly email and its new position. */
export const setDigestSwitchInputSchema: z.ZodType<SetDigestSwitchInput> = z.object({
  name: z.enum(DIGEST_SWITCH_NAMES),
  isOn: z.boolean(),
});

/** Input of `setDirectoryListing`. */
export const setDirectoryListingInputSchema: z.ZodType<SetDirectoryListingInput> = z.object({
  isListed: z.boolean(),
});

/**
 * Input of `updateContactDetails`, with every rule applied. The service parses with this one
 * itself (other features call it), and turns a failure into the reason for the field at fault.
 *
 * A field that is left out stays as it is. Text is trimmed. A blank or null optional field is
 * cleared; the email address cannot be.
 */
export const updateContactDetailsInputSchema: z.ZodType<UpdateContactDetailsInput> = z.object({
  email: emailSchema.optional(),
  slackMemberId: slackMemberIdSchema.optional(),
  bookingUrl: webLinkSchema.optional(),
  videoUrl: webLinkSchema.optional(),
});

/** One field of the contact form as the browser sends it: text of a bounded length. */
const contactFormFieldSchema = z.string().max(MAX_CONTACT_FORM_FIELD_LENGTH);

/**
 * The contact form's argument as the Server Action accepts it: the same shape as
 * `updateContactDetailsInputSchema`, checked for shape and size only.
 *
 * `action()` answers an argument its schema refuses with one general message and never says
 * which field was at fault (it does not return Zod's issues, which can quote the input). A
 * founder needs to know which link to fix, so the rules themselves are applied by the service,
 * which answers with the field's own reason and message.
 */
export const contactDetailsFormSchema: z.ZodType<UpdateContactDetailsInput> = z.object({
  email: contactFormFieldSchema.optional(),
  slackMemberId: contactFormFieldSchema.nullable().optional(),
  bookingUrl: contactFormFieldSchema.nullable().optional(),
  videoUrl: contactFormFieldSchema.nullable().optional(),
});

/** Input of `stopDigest`: the person a verified "Stop these emails" link names. */
export const stopDigestInputSchema: z.ZodType<StopDigestInput> = z.object({
  personId: personIdSchema,
});

/**
 * Input of `listDigestPreferencesForJob`. The ids are only checked to be text: one that is not
 * a sign-in id can have no settings row, and the service answers it with the defaults.
 */
export const digestPreferencesInputSchema: z.ZodType<DigestPreferencesInput> = z.object({
  personIds: z.array(z.string()),
});
