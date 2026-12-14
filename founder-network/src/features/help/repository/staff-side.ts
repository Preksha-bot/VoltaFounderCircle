/**
 * SQL for Volta staff's side of help (F14; Laura 20 Nov, L2; `docs/database.md`, section 8):
 * whether a blocker exists for the caller, and every reply and call offer on it with its words.
 *
 * Both reads of the words MUST run as the person, never as the service: the row rules on
 * `network.reply_texts` and `network.call_offer_details` are what give them to the staff role
 * and refuse a coach (privacy rule 4). No contact detail is read here.
 *
 * The rules of the whole folder are in `./index.ts`.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import {
  CALL_OFFER_COLUMNS,
  REPLY_COLUMNS,
  toStoredCallOffer,
  toStoredReply,
  type CallOfferRow,
  type ReplyRow,
  type StoredCallOffer,
  type StoredReply,
} from './rows';

// ---------------------------------------------------------------------------------------------
// Volta staff's side (Laura 20 Nov, L2)
// ---------------------------------------------------------------------------------------------

/**
 * Says whether there is a blocker with this id that the caller can read. For the staff role the
 * row rule on `network.blockers` shows every blocker of the programme, open or closed, whatever
 * its sharing choice (B14). Nothing of the blocker is selected.
 */
export async function selectBlockerExists(sql: SqlExecutor, blockerId: string): Promise<boolean> {
  const rows = await sql.query<{ is_there: boolean }>(
    `select exists (select 1 from network.blockers b where b.id = $1::uuid) as is_there`,
    [blockerId],
  );
  return rows[0]?.is_there === true;
}

/** A reply as a member of staff reads it: the facts, who sent it, and the words. */
export interface StoredReplyInFull extends StoredReply {
  readonly helperId: string;
}

/** A call offer as a member of staff reads it: the facts, who sent it, and what it says. */
export interface StoredCallOfferInFull extends StoredCallOffer {
  readonly helperId: string;
}

/**
 * Reads every reply on one blocker with its words, for the staff role (`docs/database.md`,
 * section 8: "Staff read a blocker's reply and call offer in full"). Oldest first.
 *
 * MUST run as the person, never as the service: the row rule on `network.reply_texts` is what
 * gives the words to staff and refuses a coach (privacy rule 4). Run as a coach, the left join
 * finds no text. No contact detail is read: `network.helper_contact` answers the asker only.
 */
export async function selectRepliesInFull(
  sql: SqlExecutor,
  blockerId: string,
): Promise<StoredReplyInFull[]> {
  const rows = await sql.query<ReplyRow & { helper_id: string }>(
    `select ${REPLY_COLUMNS}, r.helper_id
     from network.replies r
     left join network.reply_texts t on t.reply_id = r.id
     where r.blocker_id = $1::uuid
     order by r.sent_at, r.id`,
    [blockerId],
  );
  return rows.map((row) => ({ ...toStoredReply(row), helperId: row.helper_id }));
}

/**
 * Reads every call offer on one blocker with its details, for the staff role. Oldest first.
 * The same rule as `selectRepliesInFull`: as the person, never as the service.
 */
export async function selectCallOffersInFull(
  sql: SqlExecutor,
  blockerId: string,
): Promise<StoredCallOfferInFull[]> {
  const rows = await sql.query<CallOfferRow & { helper_id: string }>(
    `select ${CALL_OFFER_COLUMNS}, o.helper_id
     from network.call_offers o
     left join network.call_offer_details d on d.call_offer_id = o.id
     where o.blocker_id = $1::uuid
     order by o.sent_at, o.id`,
    [blockerId],
  );
  return rows.map((row) => ({ ...toStoredCallOffer(row), helperId: row.helper_id }));
}
