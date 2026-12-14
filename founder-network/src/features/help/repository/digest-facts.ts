/**
 * SQL for what the weekly email and the daily clean-up need from the help feature (spec 07 A3.6;
 * spec 08 P2, P6; ASSUMPTIONS G10, G13): help received and thank-yous since an instant, the "Did
 * you and … talk?" questions that are due, the askers who became known to a helper, the count of
 * emails a question went out in, and the database's own clean-up of expired words.
 *
 * Every statement here runs as the service, for nobody signed in, and returns ids, instants and
 * counts only: no text table is selected from (privacy rule 4). The clean-up deletes from the two
 * text tables through one database function and reads nothing back.
 *
 * The rules of the whole folder are in `./index.ts`.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import type {
  AskerRevealedFact,
  DidYouTalkDueFact,
  HelpReceivedFact,
  HelpTextCleanupCounts,
  HelpThanksFact,
} from '../types';

import { MAX_DID_YOU_TALK_EMAILS } from './did-you-talk';
import { toDate, type TimestampValue } from './rows';

// ---------------------------------------------------------------------------------------------
// For the weekly email and the clean-up: as the service, facts only
// ---------------------------------------------------------------------------------------------

interface ReceivedFactRow {
  kind: string;
  id: string;
  blocker_id: string;
  asker_id: string;
  helper_id: string;
  sent_at: TimestampValue;
}

/** Reads the replies and call offers sent since `since` on blockers that are still open. */
export async function selectHelpReceivedSince(
  sql: SqlExecutor,
  since: Date,
): Promise<HelpReceivedFact[]> {
  const rows = await sql.query<ReceivedFactRow>(
    `select 'reply' as kind, r.id, r.blocker_id, b.founder_id as asker_id, r.helper_id, r.sent_at
     from network.replies r
     join network.blockers b on b.id = r.blocker_id
     where r.sent_at >= $1::timestamptz and b.status = 'open'
     union all
     select 'call_offer' as kind, o.id, o.blocker_id, b.founder_id, o.helper_id, o.sent_at
     from network.call_offers o
     join network.blockers b on b.id = o.blocker_id
     where o.sent_at >= $1::timestamptz and b.status = 'open'
     order by sent_at, id`,
    [since.toISOString()],
  );
  return rows.map((row) => ({
    kind: row.kind === 'reply' ? 'reply' : 'call_offer',
    id: row.id,
    blockerId: row.blocker_id,
    askerId: row.asker_id,
    helperId: row.helper_id,
    sentAt: toDate(row.sent_at),
  }));
}

interface ThanksFactRow {
  kind: string;
  helper_id: string;
  blocker_id: string;
  thanked_at: TimestampValue;
}

/** Reads the "This helped" taps and the "Yes, it helped" answers made since `since`. */
export async function selectHelpThanksSince(
  sql: SqlExecutor,
  since: Date,
): Promise<HelpThanksFact[]> {
  const rows = await sql.query<ThanksFactRow>(
    `select 'reply_helped' as kind, r.helper_id, r.blocker_id, r.helped_at as thanked_at
     from network.replies r
     where r.helped_at >= $1::timestamptz
     union all
     select 'call_helped' as kind, o.helper_id, o.blocker_id, o.did_talk_answered_at
     from network.call_offers o
     where o.did_talk_answer = 'yes_it_helped' and o.did_talk_answered_at >= $1::timestamptz
     order by thanked_at, blocker_id, helper_id`,
    [since.toISOString()],
  );
  return rows.map((row) => ({
    kind: row.kind === 'reply_helped' ? 'reply_helped' : 'call_helped',
    helperId: row.helper_id,
    blockerId: row.blocker_id,
    thankedAt: toDate(row.thanked_at),
  }));
}

interface DidYouTalkDueRow {
  offer_id: string;
  blocker_id: string;
  asker_id: string;
  helper_id: string;
  booking_tapped_at: TimestampValue;
}

/**
 * Reads the "Did you and … talk?" questions due in the next email (G10): on an open blocker, a
 * booking tap was made, and either the question was never in an email and has no answer, or the
 * answer is "Not yet" and fewer than two emails have carried it.
 */
export async function selectDidYouTalkDue(sql: SqlExecutor): Promise<DidYouTalkDueFact[]> {
  const rows = await sql.query<DidYouTalkDueRow>(
    `select o.id as offer_id, o.blocker_id, b.founder_id as asker_id, o.helper_id,
            o.booking_tapped_at
     from network.call_offers o
     join network.blockers b on b.id = o.blocker_id
     where b.status = 'open'
       and o.booking_tapped_at is not null
       and ((o.did_talk_asked_count = 0 and o.did_talk_answer is null)
         or (o.did_talk_asked_count < $1::integer and o.did_talk_answer = 'not_yet'))
     order by o.booking_tapped_at, o.id`,
    [MAX_DID_YOU_TALK_EMAILS],
  );
  return rows.map((row) => ({
    offerId: row.offer_id,
    blockerId: row.blocker_id,
    askerId: row.asker_id,
    helperId: row.helper_id,
    bookingTappedAt: toDate(row.booking_tapped_at),
  }));
}

interface AskerRevealedRow {
  helper_id: string;
  blocker_id: string;
  asker_id: string;
  revealed_at: TimestampValue;
}

/**
 * Reads the askers who became known to a helper since `since` (G13): the first "Talk more" or
 * booking tap for each helper and blocker, when it was made by the asker in person (the same
 * test `network.revealed_asker` makes, so the email and the page agree).
 */
export async function selectAskersRevealedSince(
  sql: SqlExecutor,
  since: Date,
): Promise<AskerRevealedFact[]> {
  const rows = await sql.query<AskerRevealedRow>(
    `select taps.helper_id, taps.blocker_id, taps.asker_id, min(taps.tapped_at) as revealed_at
     from (
       select r.helper_id, r.blocker_id, b.founder_id as asker_id, r.talk_more_at as tapped_at
       from network.replies r
       join network.blockers b on b.id = r.blocker_id
       where r.talk_more_at is not null and r.talk_more_by_person_id = b.founder_id
       union all
       select o.helper_id, o.blocker_id, b.founder_id, o.booking_tapped_at
       from network.call_offers o
       join network.blockers b on b.id = o.blocker_id
       where o.booking_tapped_at is not null and o.booking_tapped_by_person_id = b.founder_id
     ) taps
     group by taps.helper_id, taps.blocker_id, taps.asker_id
     having min(taps.tapped_at) >= $1::timestamptz
     order by revealed_at, taps.blocker_id, taps.helper_id`,
    [since.toISOString()],
  );
  return rows.map((row) => ({
    helperId: row.helper_id,
    blockerId: row.blocker_id,
    askerId: row.asker_id,
    revealedAt: toDate(row.revealed_at),
  }));
}

/**
 * Adds one to `did_talk_asked_count` of each offer whose question went out in an email (G10).
 *
 * @returns how many offers were updated.
 */
export async function incrementDidYouTalkAsked(
  sql: SqlExecutor,
  offerIds: readonly string[],
): Promise<number> {
  if (offerIds.length === 0) return 0;
  const rows = await sql.query<{ id: string }>(
    `update network.call_offers
     set did_talk_asked_count = did_talk_asked_count + 1
     where id = any($1::uuid[])
     returning id`,
    [offerIds],
  );
  return rows.length;
}

interface CleanupRow {
  counts: { reply_texts_deleted: number; call_offer_details_deleted: number };
}

/**
 * Runs the database's own clean-up: deletes the text of every reply and the details of every
 * call offer whose blocker closed `daysAfterClose` or more days before `now` (spec 08 P2).
 * Nothing is selected first, so no text passes through the server.
 */
export async function deleteExpiredHelpTexts(
  sql: SqlExecutor,
  now: Date,
  daysAfterClose: number,
): Promise<HelpTextCleanupCounts> {
  const rows = await sql.query<CleanupRow>(
    `select network.delete_expired_help_texts($1::timestamptz, $2::integer) as counts`,
    [now.toISOString(), daysAfterClose],
  );
  const [row] = rows;
  if (row === undefined) throw new Error('network.delete_expired_help_texts returned no row.');
  return {
    replyTextsDeleted: row.counts.reply_texts_deleted,
    callOfferDetailsDeleted: row.counts.call_offer_details_deleted,
  };
}
