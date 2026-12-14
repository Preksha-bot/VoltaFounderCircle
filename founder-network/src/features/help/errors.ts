/**
 * The help feature's expected failures, and how a database refusal becomes one of them
 * (CONTRACTS section 5, help: "Database tokens"; `docs/database.md`, section 9).
 *
 * Every failure a founder can cause is an `AppError` with a stable `reason`. Its message comes
 * from `copy.ts` and never carries blocker text, reply text, a name or an address (privacy rule
 * 6). A database token that is not listed here is a bug, and is left to rise.
 */

import 'server-only';

import {
  appError,
  databaseRuleBroken,
  isNotPermittedError,
  type AppError,
  type AppErrorCode,
} from '@/lib/errors';

import { helpErrorMessages, type HelpErrorReason } from './copy';

/** The kind of failure each reason is reported as. */
const CODE_BY_REASON: Readonly<Record<HelpErrorReason, AppErrorCode>> = {
  blocker_not_open_for_help: 'not_found',
  cannot_help_own_company: 'conflict',
  helper_contact_details_missing: 'conflict',
  help_text_closed: 'conflict',
  already_replied: 'conflict',
  already_offered_call: 'conflict',
  help_id_taken: 'invalid_input',
  reply_empty: 'invalid_input',
  reply_too_long: 'invalid_input',
  call_needs_a_way_to_book: 'invalid_input',
  call_time_date_invalid: 'invalid_input',
  call_time_date_past: 'invalid_input',
  call_time_date_too_far: 'invalid_input',
  call_time_off_grid: 'invalid_input',
  call_time_ends_before_it_starts: 'invalid_input',
  // 11 Dec: offered times are confirmed by message, so an offer with times shares a contact.
  call_times_need_contact: 'invalid_input',
  booking_url_invalid: 'invalid_input',
  booking_tap_needed: 'conflict',
  did_you_talk_closed: 'conflict',
  reply_not_found: 'not_found',
  // 11 Dec: "Talk more" on a reply whose helper shared nothing would reveal the asker for nothing.
  reply_has_no_contact: 'conflict',
  call_offer_not_found: 'not_found',
  blocker_not_found: 'not_found',
  staff_only: 'not_allowed',
  not_allowed: 'not_allowed',
  invalid_input: 'invalid_input',
};

/**
 * The database's refusals a founder can cause, and the reason each is reported as. A unique or
 * check constraint is named by the constraint; a trigger by the word it raises.
 */
const REASON_BY_DATABASE_RULE: ReadonlyMap<string, HelpErrorReason> = new Map([
  ['blocker_not_open_for_help', 'blocker_not_open_for_help'],
  ['cannot_help_own_company', 'cannot_help_own_company'],
  ['helper_contact_details_missing', 'helper_contact_details_missing'],
  ['help_text_closed', 'help_text_closed'],
  ['replies_one_per_helper_per_blocker', 'already_replied'],
  ['call_offers_one_per_helper_per_blocker', 'already_offered_call'],
  ['call_offer_details_has_a_way_to_book', 'call_needs_a_way_to_book'],
  ['call_offer_details_typed_times_are_not_blank', 'call_needs_a_way_to_book'],
  ['call_offer_details_typed_times_are_few_and_short', 'call_needs_a_way_to_book'],
  ['call_offer_details_booking_url_is_a_web_link', 'booking_url_invalid'],
  ['call_offers_answer_needs_a_booking_tap', 'booking_tap_needed'],
  // Laura 20 Nov, L2: the words are plain text, so the database checks their length itself
  // (B8). `input-rules.ts` refuses the same texts first, with the same reasons. A call offer
  // takes no optional line and no video link since 27 Nov, so their two checks cannot be broken
  // by a founder any more, and are left to rise.
  ['reply_texts_text_length', 'reply_too_long'],
]);

/** Builds the help feature's `AppError` for a reason. */
export function helpError(reason: HelpErrorReason): AppError {
  return appError(CODE_BY_REASON[reason], reason, helpErrorMessages[reason]);
}

/**
 * Translates an error thrown by the database into the failure a founder is shown.
 *
 * A `42501` (a refused row rule, or a missing privilege) is answered politely here and logged by
 * the caller (`refusedOrSaved` in `service/shared.ts`): on a database that is still being
 * connected it usually means a missing `grant` or row rule, and must leave a trace.
 *
 * @returns the `AppError` for a refusal a founder can cause (a named rule, or a `42501`, which
 *   means "not allowed"); `undefined` for anything else, which the caller rethrows.
 */
export function helpErrorFromDatabase(error: unknown): AppError | undefined {
  if (isNotPermittedError(error)) return helpError('not_allowed');
  const rule = databaseRuleBroken(error);
  const reason = rule === undefined ? undefined : REASON_BY_DATABASE_RULE.get(rule);
  return reason === undefined ? undefined : helpError(reason);
}
