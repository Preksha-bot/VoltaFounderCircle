/**
 * SQL for "Did you and … talk?" (F10; spec 04 C21 to C25; ASSUMPTIONS G9, G10, G15): the
 * questions waiting for one asker, the call offer an answer is about, and saving the answer.
 *
 * Also the most weekly emails one question goes out in, which `./digest-facts.ts` passes to its
 * own query, so the dashboard card and the email count the same way.
 *
 * No text table is named here. The rules of the whole folder are in `./index.ts`.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import type { DidTalkAnswer } from '../types';

import { toDidTalkAnswer, type DidYouTalkTarget, type WaitingDidYouTalk } from './rows';

// ---------------------------------------------------------------------------------------------
// "Did you and … talk?"
// ---------------------------------------------------------------------------------------------

/**
 * G10: the most weekly emails that carry one "Did you and … talk?" question: the first after
 * the booking tap, and one more after "Not yet". Passed as a parameter to the two queries that
 * count them: `selectWaitingDidYouTalk` here and `selectDidYouTalkDue` in `./digest-facts.ts`.
 */
export const MAX_DID_YOU_TALK_EMAILS = 2;

interface WaitingDidYouTalkRow {
  id: string;
  blocker_id: string;
  helper_id: string;
  headline: string;
  did_talk_answer: string | null;
}

/**
 * Reads the questions waiting for one asker: a booking tap was made on an offer on an open
 * blocker THEY posted, and the answer is missing, or it is "Not yet" and the question has not
 * yet gone out a second time (G10: asked once more after "Not yet", then dropped). Oldest tap
 * first.
 */
export async function selectWaitingDidYouTalk(
  sql: SqlExecutor,
  askerId: string,
): Promise<WaitingDidYouTalk[]> {
  const rows = await sql.query<WaitingDidYouTalkRow>(
    `select o.id, o.blocker_id, o.helper_id, b.headline, o.did_talk_answer
     from network.call_offers o
     join network.blockers b on b.id = o.blocker_id
     where b.founder_id = $1::uuid
       and b.status = 'open'
       and o.booking_tapped_at is not null
       and (o.did_talk_answer is null
         or (o.did_talk_answer = 'not_yet' and o.did_talk_asked_count < $2::integer))
     order by o.booking_tapped_at, o.id`,
    [askerId, MAX_DID_YOU_TALK_EMAILS],
  );
  return rows.map((row) => ({
    offerId: row.id,
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    headline: row.headline,
    currentAnswer: toDidTalkAnswer(row.did_talk_answer),
  }));
}

interface DidYouTalkTargetRow {
  id: string;
  helper_id: string;
  did_talk_answer: string | null;
  was_booking_tapped: boolean;
  is_blocker_open: boolean;
}

/**
 * Reads the call offer an answer is about, when it is on a blocker that `askerId` posted (G15).
 * Run as the asker, or as the service for a verified email link.
 */
export async function selectDidYouTalkTarget(
  sql: SqlExecutor,
  offerId: string,
  askerId: string,
): Promise<DidYouTalkTarget | null> {
  const rows = await sql.query<DidYouTalkTargetRow>(
    `select o.id, o.helper_id, o.did_talk_answer,
            o.booking_tapped_at is not null as was_booking_tapped,
            b.status = 'open' as is_blocker_open
     from network.call_offers o
     join network.blockers b on b.id = o.blocker_id
     where o.id = $1::uuid and b.founder_id = $2::uuid`,
    [offerId, askerId],
  );
  const [row] = rows;
  if (row === undefined) return null;
  return {
    offerId: row.id,
    helperId: row.helper_id,
    currentAnswer: toDidTalkAnswer(row.did_talk_answer),
    wasBookingTapped: row.was_booking_tapped,
    isBlockerOpen: row.is_blocker_open,
  };
}

/**
 * Saves an answer to "Did you and … talk?".
 *
 * @returns true when a row changed; false when the caller may not answer for this offer.
 */
export async function updateDidTalkAnswer(
  sql: SqlExecutor,
  offerId: string,
  answer: DidTalkAnswer,
  answeredAt: Date,
): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `update network.call_offers
     set did_talk_answer = $2, did_talk_answered_at = $3::timestamptz
     where id = $1::uuid
     returning id`,
    [offerId, answer, answeredAt.toISOString()],
  );
  return rows.length > 0;
}
