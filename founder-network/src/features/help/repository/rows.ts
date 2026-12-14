/**
 * What the help feature's repository hands the service, and the row shapes and mappers that more
 * than one of its files uses (F9, F10; `docs/database.md`, sections 5 to 8).
 *
 * Holds: how a driver's values become ours (a `timestamptz`, the answer to "Did you and … talk?");
 * the stored types the service works with; and the columns, row shape and mapper of a reply and
 * of a call offer, which the helper's, the asker's and the staff role's queries all select.
 *
 * No SQL statement is here: only the two column lists a statement is built from. They are
 * constants, never input.
 *
 * Private to `src/features/help/repository/`, except the types `./index.ts` exports again.
 */

import 'server-only';

import type { HelperContact } from '../hand-off';
import {
  DID_TALK_ANSWERS,
  type ContactShare,
  type DidTalkAnswer,
  type SharedBlockerDetail,
} from '../types';

// ---------------------------------------------------------------------------------------------
// Row values
// ---------------------------------------------------------------------------------------------

/** A `timestamptz` as a driver hands it over: PGlite gives a `Date`, some drivers give text. */
export type TimestampValue = Date | string;

/** Reads a `timestamptz` column as a `Date`, whichever of the two the driver handed over. */
export function toDate(value: TimestampValue): Date {
  return new Date(value);
}

/** Reads a `timestamptz` column that may be null. */
export function toDateOrNull(value: TimestampValue | null): Date | null {
  return value === null ? null : toDate(value);
}

/**
 * Reads `call_offers.did_talk_answer` as one of the four answers, or null when there is none.
 * Throws for any other word: the check constraint allows only the four.
 */
export function toDidTalkAnswer(answer: string | null): DidTalkAnswer | null {
  if (answer === null) return null;
  const known = DID_TALK_ANSWERS.find((candidate) => candidate === answer);
  // A check constraint allows only the four, so anything else is a schema that has moved on.
  if (known === undefined)
    throw new Error('network.call_offers holds an answer this code does not know.');
  return known;
}

// ---------------------------------------------------------------------------------------------
// What the service is handed
// ---------------------------------------------------------------------------------------------

/** What `selectSharedBlockerForHelper` found. */
export interface SharedBlockerLookup {
  /** True when the viewer can read the blocker itself: it is their own company's. */
  readonly isOwnCompany: boolean;
  /** The shared part, or null when the row rules show this viewer none. */
  readonly blocker: SharedBlockerDetail | null;
}

/** A reply as stored: the facts, and its words when the reader may have them. */
export interface StoredReply {
  readonly replyId: string;
  readonly sentAt: Date;
  readonly helpedAt: Date | null;
  readonly talkMoreAt: Date | null;
  readonly textDeletedAt: Date | null;
  /**
   * The reply as the helper wrote it, plain text. Null when there is no text row (the clean-up
   * deleted it) or the row rule shows this reader none.
   */
  readonly text: string | null;
}

/** A call offer's details as stored (G7). */
export interface StoredCallOfferDetails {
  readonly bookingUrl: string | null;
  readonly typedTimes: readonly string[];
  readonly videoUrl: string | null;
  /** The optional line as the helper wrote it, plain text, or null when they left it empty. */
  readonly note: string | null;
}

/** A call offer as stored: the facts, and its details when they are still kept. */
export interface StoredCallOffer {
  readonly offerId: string;
  readonly sentAt: Date;
  readonly bookingTappedAt: Date | null;
  readonly didTalkAnswer: DidTalkAnswer | null;
  readonly detailsDeletedAt: Date | null;
  /** Null when there is no details row (it was deleted) or the row rule shows this reader none. */
  readonly details: StoredCallOfferDetails | null;
}

/** A reply as the asker's query returns it: with who sent it and, once allowed, how to reach them. */
export interface StoredReceivedReply extends StoredReply {
  readonly helperId: string;
  /**
   * What the helper shared with this reply (`shares_email`, `shares_slack`; migration 0019). A
   * fact of the reply, readable before any tap: it says whether "Talk more" could open anything.
   */
  readonly shares: ContactShare;
  /**
   * From `network.helper_contact`. Null until "Talk more" was tapped on this reply (M20), and
   * when the database then hands over neither detail (nothing shared, or nothing still held).
   */
  readonly contact: HelperContact | null;
}

/** A call offer as the asker's query returns it. */
export interface StoredReceivedCallOffer extends StoredCallOffer {
  readonly helperId: string;
  /**
   * From `network.helper_contact`, from the start (the helper opted in by offering). Null when
   * the database hands over neither detail: the helper shared nothing, or no longer holds it.
   */
  readonly contact: HelperContact | null;
}

/** The fact of a reply or a call offer: no words. */
export interface StoredHelpFact {
  readonly id: string;
  readonly blockerId: string;
  readonly helperId: string;
  readonly sentAt: Date;
}

/** Who sent a reply or a call offer, and on which blocker: for telling a second press apart. */
export interface HelpOwner {
  readonly blockerId: string;
  readonly helperId: string;
}

/** The viewer's own company's blocker, as far as this feature needs it. */
export interface OwnBlocker {
  /** The founder who posted it: the asker (G15). */
  readonly founderId: string;
  readonly headline: string;
  readonly isOpen: boolean;
}

/** Who asked, as `network.revealed_asker` gives it: two ids and a time (G13). */
export interface RevealedAskerIds {
  readonly personId: string;
  readonly companyId: string;
  readonly revealedAt: Date;
}

/** What a recorded "Talk more" tap gives back. */
export interface TalkMoreTap {
  readonly blockerId: string;
  readonly helperId: string;
  readonly tappedAt: Date;
}

/** A "Did you and … talk?" question that is waiting, before the helper's name is added. */
export interface WaitingDidYouTalk {
  readonly offerId: string;
  readonly blockerId: string;
  readonly helperId: string;
  readonly headline: string;
  readonly currentAnswer: DidTalkAnswer | null;
}

/** The call offer a "Did you and … talk?" answer is about. */
export interface DidYouTalkTarget {
  readonly offerId: string;
  readonly helperId: string;
  readonly currentAnswer: DidTalkAnswer | null;
  readonly wasBookingTapped: boolean;
  readonly isBlockerOpen: boolean;
}

// ---------------------------------------------------------------------------------------------
// A reply and a call offer, as every side's query selects them
// ---------------------------------------------------------------------------------------------

/** The columns of `REPLY_COLUMNS`, as a driver hands them over. */
export interface ReplyRow {
  id: string;
  sent_at: TimestampValue;
  helped_at: TimestampValue | null;
  talk_more_at: TimestampValue | null;
  text_deleted_at: TimestampValue | null;
  text: string | null;
}

/** Maps one reply row to what the service is handed. */
export function toStoredReply(row: ReplyRow): StoredReply {
  return {
    replyId: row.id,
    sentAt: toDate(row.sent_at),
    helpedAt: toDateOrNull(row.helped_at),
    talkMoreAt: toDateOrNull(row.talk_more_at),
    textDeletedAt: toDateOrNull(row.text_deleted_at),
    text: row.text,
  };
}

/** The columns of `CALL_OFFER_COLUMNS`, as a driver hands them over. */
export interface CallOfferRow {
  id: string;
  sent_at: TimestampValue;
  booking_tapped_at: TimestampValue | null;
  did_talk_answer: string | null;
  details_deleted_at: TimestampValue | null;
  has_details: boolean;
  booking_url: string | null;
  typed_times: string[] | null;
  video_url: string | null;
  note: string | null;
}

/** Maps one call-offer row to what the service is handed: no details row means `details: null`. */
export function toStoredCallOffer(row: CallOfferRow): StoredCallOffer {
  return {
    offerId: row.id,
    sentAt: toDate(row.sent_at),
    bookingTappedAt: toDateOrNull(row.booking_tapped_at),
    didTalkAnswer: toDidTalkAnswer(row.did_talk_answer),
    detailsDeletedAt: toDateOrNull(row.details_deleted_at),
    details: row.has_details
      ? {
          bookingUrl: row.booking_url,
          typedTimes: row.typed_times ?? [],
          videoUrl: row.video_url,
          note: row.note,
        }
      : null,
  };
}

// The SQL fragments below are constants of this folder, never input: every value a caller
// supplies is passed as a parameter.

/** A reply's facts and its text, from `replies r` left-joined to `reply_texts t`. */
export const REPLY_COLUMNS = `r.id, r.sent_at, r.helped_at, r.talk_more_at, r.text_deleted_at,
                       t.text`;

/** A call offer's facts and its details, from `call_offers o` left-joined to `call_offer_details d`. */
export const CALL_OFFER_COLUMNS = `o.id, o.sent_at, o.booking_tapped_at, o.did_talk_answer,
                            o.details_deleted_at, d.call_offer_id is not null as has_details,
                            d.booking_url, d.typed_times, d.video_url, d.note`;
