/**
 * SQL for the asker's side of help (F10; `docs/database.md`, sections 5 to 8; migration 0019):
 * the viewer's own company's blocker, the replies and call offers on it with their words (for
 * the founder who posted it) or as facts only (for a co-founder and for the blockers feature:
 * G15, B14), how to reach a helper, and the asker's three taps.
 *
 * A helper's contact details come from `network.helper_contact` only, never from
 * `network.network_settings`. A tap sets a time and nothing else: the database notes who tapped.
 *
 * The rules of the whole folder are in `./index.ts`.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import type { HelperContact } from '../hand-off';
import type { ContactShare } from '../types';

import {
  CALL_OFFER_COLUMNS,
  REPLY_COLUMNS,
  toDate,
  toStoredCallOffer,
  toStoredReply,
  type CallOfferRow,
  type OwnBlocker,
  type ReplyRow,
  type StoredHelpFact,
  type StoredReceivedCallOffer,
  type StoredReceivedReply,
  type TalkMoreTap,
  type TimestampValue,
} from './rows';

// ---------------------------------------------------------------------------------------------
// The asker's side
// ---------------------------------------------------------------------------------------------

interface OwnBlockerRow {
  founder_id: string;
  headline: string;
  status: string;
}

/**
 * Reads one blocker of the viewer's own company: who posted it, its headline and whether it is
 * open. The row rule on `network.blockers` returns nothing for another company's.
 */
export async function selectOwnBlocker(
  sql: SqlExecutor,
  blockerId: string,
): Promise<OwnBlocker | null> {
  const rows = await sql.query<OwnBlockerRow>(
    `select b.founder_id, b.headline, b.status from network.blockers b where b.id = $1::uuid`,
    [blockerId],
  );
  const [row] = rows;
  if (row === undefined) return null;
  return { founderId: row.founder_id, headline: row.headline, isOpen: row.status === 'open' };
}

interface ContactColumns {
  email: string | null;
  slack_member_id: string | null;
}

/**
 * What `network.helper_contact` handed over, or null when it handed over neither detail: no row
 * at all (contact is not open yet), or a row of two nulls (the helper shared nothing, or no
 * longer holds what they shared: migration 0019). Either way there is nothing to reach them by.
 */
function toHelperContact(row: ContactColumns): HelperContact | null {
  if (row.email === null && row.slack_member_id === null) return null;
  return { emailAddress: row.email, slackMemberId: row.slack_member_id };
}

interface ShareColumns {
  shares_email: boolean;
  shares_slack: boolean;
}

function toContactShare(row: ShareColumns): ContactShare {
  return { email: row.shares_email, slackMemberId: row.shares_slack };
}

/**
 * Reads the replies on one blocker as the ASKER: the facts (what each shares among them), the
 * words, and how to reach the helper once "Talk more" was tapped on that reply (spec 04 M20).
 * Newest first.
 *
 * `network.helper_contact` also answers for a helper who offered a call, so the join asks for
 * it only when this reply carries the tap: a reply never shows contact details before it.
 */
export async function selectReceivedReplies(
  sql: SqlExecutor,
  blockerId: string,
): Promise<StoredReceivedReply[]> {
  const rows = await sql.query<ReplyRow & ContactColumns & ShareColumns & { helper_id: string }>(
    `select ${REPLY_COLUMNS}, r.helper_id, r.shares_email, r.shares_slack,
            hc.email, hc.slack_member_id
     from network.replies r
     left join network.reply_texts t on t.reply_id = r.id
     left join lateral network.helper_contact(r.blocker_id, r.helper_id) hc
       on r.talk_more_at is not null
     where r.blocker_id = $1::uuid
     order by r.sent_at desc, r.id`,
    [blockerId],
  );
  return rows.map((row) => ({
    ...toStoredReply(row),
    helperId: row.helper_id,
    shares: toContactShare(row),
    contact: toHelperContact(row),
  }));
}

/** Reads the call offers on one blocker as the ASKER, with their details. Newest first. */
export async function selectReceivedCallOffers(
  sql: SqlExecutor,
  blockerId: string,
): Promise<StoredReceivedCallOffer[]> {
  const rows = await sql.query<CallOfferRow & ContactColumns & { helper_id: string }>(
    `select ${CALL_OFFER_COLUMNS}, o.helper_id, hc.email, hc.slack_member_id
     from network.call_offers o
     left join network.call_offer_details d on d.call_offer_id = o.id
     left join lateral network.helper_contact(o.blocker_id, o.helper_id) hc on true
     where o.blocker_id = $1::uuid
     order by o.sent_at desc, o.id`,
    [blockerId],
  );
  return rows.map((row) => ({
    ...toStoredCallOffer(row),
    helperId: row.helper_id,
    contact: toHelperContact(row),
  }));
}

interface HelpFactRow {
  id: string;
  blocker_id: string;
  helper_id: string;
  sent_at: TimestampValue;
}

function toStoredHelpFact(row: HelpFactRow): StoredHelpFact {
  return {
    id: row.id,
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    sentAt: toDate(row.sent_at),
  };
}

/**
 * Reads the FACT of every reply on several blockers, in one statement: who, on which, when.
 * Never the words (G15). Newest first.
 *
 * Only for blockers the caller can read, which for a founder is their own company's (B14): the
 * row rule on `network.replies` also shows a helper their own reply on somebody else's blocker,
 * and that is not a fact about the caller's company. Nothing is selected from `network.blockers`.
 */
export async function selectReplyFacts(
  sql: SqlExecutor,
  blockerIds: readonly string[],
): Promise<StoredHelpFact[]> {
  if (blockerIds.length === 0) return [];
  const rows = await sql.query<HelpFactRow>(
    `select r.id, r.blocker_id, r.helper_id, r.sent_at
     from network.replies r
     where r.blocker_id = any($1::uuid[])
       and exists (select 1 from network.blockers b where b.id = r.blocker_id)
     order by r.sent_at desc, r.id`,
    [blockerIds],
  );
  return rows.map(toStoredHelpFact);
}

/**
 * Reads the FACT of every call offer on several blockers, in one statement. Newest first. Only
 * for blockers the caller can read, as `selectReplyFacts`.
 */
export async function selectCallOfferFacts(
  sql: SqlExecutor,
  blockerIds: readonly string[],
): Promise<StoredHelpFact[]> {
  if (blockerIds.length === 0) return [];
  const rows = await sql.query<HelpFactRow>(
    `select o.id, o.blocker_id, o.helper_id, o.sent_at
     from network.call_offers o
     where o.blocker_id = any($1::uuid[])
       and exists (select 1 from network.blockers b where b.id = o.blocker_id)
     order by o.sent_at desc, o.id`,
    [blockerIds],
  );
  return rows.map(toStoredHelpFact);
}

/**
 * Records "This helped" on a reply. The row rule lets only the asker change it; a second tap
 * keeps the first time (a trigger).
 *
 * @returns the time on record, or null when the caller may not tap this reply (no row changed).
 */
export async function updateReplyHelped(
  sql: SqlExecutor,
  replyId: string,
  tappedAt: Date,
): Promise<Date | null> {
  const rows = await sql.query<{ helped_at: TimestampValue }>(
    `update network.replies set helped_at = $2::timestamptz where id = $1::uuid
     returning helped_at`,
    [replyId, tappedAt.toISOString()],
  );
  const [row] = rows;
  return row === undefined ? null : toDate(row.helped_at);
}

interface TalkMoreRow {
  blocker_id: string;
  helper_id: string;
  talk_more_at: TimestampValue;
}

/**
 * Records "Talk more" on a reply. Only the asker can; a second tap keeps the first time, and
 * the database notes who tapped from `auth.uid()` (never set here).
 *
 * @returns the reply's blocker, helper and the time on record, or null when no row changed.
 */
export async function updateReplyTalkMore(
  sql: SqlExecutor,
  replyId: string,
  tappedAt: Date,
): Promise<TalkMoreTap | null> {
  const rows = await sql.query<TalkMoreRow>(
    `update network.replies set talk_more_at = $2::timestamptz where id = $1::uuid
     returning blocker_id, helper_id, talk_more_at`,
    [replyId, tappedAt.toISOString()],
  );
  const [row] = rows;
  if (row === undefined) return null;
  return {
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    tappedAt: toDate(row.talk_more_at),
  };
}

/**
 * Reads what one reply shares of its helper's contact details (migration 0019), when the reply
 * is on a blocker that `askerId` posted (G15). Read before "Talk more" is recorded, so that a
 * tap that could open nothing is refused first.
 *
 * @returns null when there is no such reply, or it is not on a blocker `askerId` posted.
 */
export async function selectReplyShare(
  sql: SqlExecutor,
  replyId: string,
  askerId: string,
): Promise<ContactShare | null> {
  const rows = await sql.query<ShareColumns>(
    `select r.shares_email, r.shares_slack
     from network.replies r
     join network.blockers b on b.id = r.blocker_id
     where r.id = $1::uuid and b.founder_id = $2::uuid`,
    [replyId, askerId],
  );
  const [row] = rows;
  return row === undefined ? null : toContactShare(row);
}

/**
 * Asks the database how to reach a helper (G12). It answers the asker only, and only once the
 * helper has a call offer on the blocker or a reply on which "Talk more" was tapped
 * (`network.helper_contact`; spec 04 M20), and then only with what the helper shared (migration
 * 0019).
 *
 * @returns null when it hands over neither an email address nor a Slack member ID.
 */
export async function selectHelperContact(
  sql: SqlExecutor,
  blockerId: string,
  helperId: string,
): Promise<HelperContact | null> {
  const rows = await sql.query<ContactColumns>(
    `select hc.email, hc.slack_member_id
     from network.helper_contact($1::uuid, $2::uuid) hc`,
    [blockerId, helperId],
  );
  const [row] = rows;
  return row === undefined ? null : toHelperContact(row);
}

/**
 * Records a booking tap on a call offer. Only the asker can; a second tap keeps the first time.
 *
 * @returns the time on record, or null when no row changed.
 */
export async function updateBookingTapped(
  sql: SqlExecutor,
  offerId: string,
  tappedAt: Date,
): Promise<Date | null> {
  const rows = await sql.query<{ booking_tapped_at: TimestampValue }>(
    `update network.call_offers set booking_tapped_at = $2::timestamptz where id = $1::uuid
     returning booking_tapped_at`,
    [offerId, tappedAt.toISOString()],
  );
  const [row] = rows;
  return row === undefined ? null : toDate(row.booking_tapped_at);
}
