/**
 * The rules a reply and a call offer must pass before they are saved, each with a reason of its
 * own (spec 04 M2, C3; ASSUMPTIONS B8, G8; the owner's change of 27 Nov to the call offer; the
 * owner's change of 11 Dec to what an answer shares; `docs/database.md`, sections 9 and 10).
 *
 * Pure: no database, no clock ("today" is passed in). Every check is at least as strict as the
 * database's own constraint, so the database is the backstop and this file is where a founder's
 * message comes from. What comes back is what is saved: text trimmed, a blank link as null,
 * picked times as their labels.
 */

import 'server-only';

import { MAX_REPLY_LENGTH, MAX_WEB_LINK_LENGTH } from '@/lib/limits';
import { err, ok, type Result } from '@/lib/result';

import type { HelpErrorReason } from './copy';
import { helpError } from './errors';
import {
  endsAfterItStarts,
  formatOfferedTime,
  isOnTheGrid,
  isRealDay,
  lastOfferableDay,
} from './offered-times';
import type { CallBooking, ContactShare, OfferCallInput, OfferedTime } from './types';

/**
 * A web link: `http://` or `https://`, in lower case as the database's own check has it, and no
 * spaces. Anything else (`javascript:`, `mailto:`, a bare host) is refused, because the link is
 * shown to another founder as something to tap.
 */
const WEB_LINK_PATTERN = /^https?:\/\/\S+$/;

/** The reasons a picked time can be refused with. Each belongs to one check below. */
type OfferedTimeReason = Extract<
  HelpErrorReason,
  | 'call_time_date_invalid'
  | 'call_time_date_past'
  | 'call_time_date_too_far'
  | 'call_time_off_grid'
  | 'call_time_ends_before_it_starts'
>;

/** Trims a text field; a blank one becomes null. */
function blankToNull(value: string | null): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

function isWebLink(value: string): boolean {
  return value.length <= MAX_WEB_LINK_LENGTH && WEB_LINK_PATTERN.test(value);
}

/**
 * Checks a reply's text (B8): 1 to 600 characters after trimming. Line breaks inside it are
 * kept as typed.
 *
 * @returns the text to save. Reasons: `reply_empty`, `reply_too_long`.
 */
export function checkReplyText(text: string): Result<string> {
  const trimmed = text.trim();
  if (trimmed === '') return err(helpError('reply_empty'));
  if (trimmed.length > MAX_REPLY_LENGTH) return err(helpError('reply_too_long'));
  return ok(trimmed);
}

/** Checks the booking link. Blank is "none"; anything else must be a web link. */
function checkBookingUrl(value: string | null): Result<string | null> {
  const link = blankToNull(value);
  if (link !== null && !isWebLink(link)) return err(helpError('booking_url_invalid'));
  return ok(link);
}

/**
 * Says why a picked date cannot be offered, for one "today" (Atlantic time, `YYYY-MM-DD`): it
 * must be a real calendar day, not before today and not more than 60 days after it. Days written
 * `YYYY-MM-DD` compare as text, so the last two checks only make sense after the first.
 *
 * @returns the reason of the first check the date fails, or null when it can be offered.
 */
function dateRefusal(date: string, today: string): OfferedTimeReason | null {
  if (!isRealDay(date)) return 'call_time_date_invalid';
  if (date < today) return 'call_time_date_past';
  if (date > lastOfferableDay(today)) return 'call_time_date_too_far';
  return null;
}

/**
 * Says why one picked time cannot be offered (G8; the owner's change of 27 Nov). The checks, in
 * the order a time is picked on the form, which is the order they are reported in:
 * 1. a date is a real calendar day, not before today and not more than 60 days after it;
 * 2. both ends of the span are on the half hour, from 07:00 to 21:00;
 * 3. the span ends after it starts.
 *
 * The time's SHAPE (a date or a day of the week, two texts for the span) is the schema's job
 * (`offeredTimeSchema`), done before this is reached.
 *
 * @returns the reason of the first check the time fails, or null when it passes them all.
 */
function offeredTimeRefusal(time: OfferedTime, today: string): OfferedTimeReason | null {
  const refusedDate = time.kind === 'date' ? dateRefusal(time.date, today) : null;
  if (refusedDate !== null) return refusedDate;
  if (!isOnTheGrid(time.from) || !isOnTheGrid(time.to)) return 'call_time_off_grid';
  if (!endsAfterItStarts(time.from, time.to)) return 'call_time_ends_before_it_starts';
  return null;
}

/**
 * Checks one picked time and writes it as its label.
 *
 * @returns the label to save, or the reason of the first check it fails.
 */
function checkOfferedTime(time: OfferedTime, today: string): Result<string> {
  const reason = offeredTimeRefusal(time, today);
  return reason === null ? ok(formatOfferedTime(time)) : err(helpError(reason));
}

/** Checks every picked time, in the helper's order, and gives back their labels. */
function checkOfferedTimes(times: readonly OfferedTime[], today: string): Result<string[]> {
  const labels: string[] = [];
  for (const time of times) {
    const label = checkOfferedTime(time, today);
    if (!label.ok) return label;
    labels.push(label.value);
  }
  return ok(labels);
}

/**
 * Checks how a call offer is booked (spec 04 C3; G8; the owner's change of 27 Nov): a booking
 * link, one to three picked times, or both. Every part is optional, but not all of them.
 *
 * @param today today in Atlantic time, `YYYY-MM-DD`, from `ctx.clock.now()`: a date before it,
 *   or more than 60 days after it, is refused.
 * @returns the booking as it is saved: the trimmed link or null, and each time's label
 *   ("Tue 1 Dec, 10:00–11:00 am"). Reasons, the first at fault in the form's order: one of the
 *   five `call_time_…` reasons (the times come first on the form), `booking_url_invalid`, then
 *   `call_needs_a_way_to_book` when there is neither a link nor a time.
 */
export function checkCallOffer(
  input: Pick<OfferCallInput, 'bookingUrl' | 'times'>,
  today: string,
): Result<CallBooking> {
  const times = checkOfferedTimes(input.times, today);
  if (!times.ok) return times;
  const bookingUrl = checkBookingUrl(input.bookingUrl);
  if (!bookingUrl.ok) return bookingUrl;
  if (bookingUrl.value === null && times.value.length === 0) {
    return err(helpError('call_needs_a_way_to_book'));
  }
  return ok({ bookingUrl: bookingUrl.value, times: times.value });
}

/**
 * Checks that offered times can be confirmed (the owner's change of 11 Dec). The asker takes a
 * time up by sending the helper a ready-written message (spec 04 C12 to C14), so an offer with
 * times must share somewhere to send it: the email address or the Slack member ID. An offer with
 * only a booking link may share nothing: the helper's own booking tool confirms.
 *
 * The database does not keep this rule: whether a Slack member ID can be used depends on a
 * setting of the app (`docs/database.md`, section 10).
 *
 * @param shares what the offer will be SAVED as sharing: Slack only when a member ID is really
 *   held and Volta's Slack workspace ID is set (G14).
 * @returns the booking, unchanged. Reason: `call_times_need_contact`.
 */
export function checkTimesCanBeConfirmed(
  booking: CallBooking,
  shares: ContactShare,
): Result<CallBooking> {
  const sharesNothing = !shares.email && !shares.slackMemberId;
  if (booking.times.length > 0 && sharesNothing) {
    return err(helpError('call_times_need_contact'));
  }
  return ok(booking);
}
