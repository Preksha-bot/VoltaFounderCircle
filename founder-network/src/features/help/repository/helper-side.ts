/**
 * SQL for the helper's side of help (F9; `docs/database.md`, sections 5 to 8; migrations 0008,
 * 0012, 0018 and 0019): the shared blocker a helper opens, their own reply and call offer on it,
 * their own list of everything they sent ("Help you've given", G19), who asked once the database
 * says they may know (G13), and the inserts of a reply and of a call offer.
 *
 * Another founder's blocker is read from `network.shared_blockers`, never from
 * `network.blockers`, which is used here only as the "is it ours" test (privacy rule 2). The
 * words are read and written as the helper, so the row rules decide (privacy rule 4).
 *
 * The rules of the whole folder are in `./index.ts`.
 */

import 'server-only';

import type { BlockerAuthor } from '@/features/board';
import type { SqlExecutor } from '@/db/types';

import type { ContactShare, HelpGivenBlocker, SharedBlockerDetail } from '../types';

import {
  CALL_OFFER_COLUMNS,
  REPLY_COLUMNS,
  toDate,
  toStoredCallOffer,
  toStoredReply,
  type CallOfferRow,
  type HelpOwner,
  type ReplyRow,
  type RevealedAskerIds,
  type SharedBlockerLookup,
  type StoredCallOffer,
  type StoredCallOfferDetails,
  type StoredReply,
  type TimestampValue,
} from './rows';

// ---------------------------------------------------------------------------------------------
// The helper's side
// ---------------------------------------------------------------------------------------------

interface SharedBlockerRow {
  is_own_company: boolean;
  blocker_id: string | null;
  headline: string | null;
  wording: string | null;
  would_help: string | null;
  topic_id: string | null;
  broad_name: string | null;
  specific_name: string | null;
  shown_name: string | null;
  shown_company: string | null;
  shared_on: string | null;
  is_open: boolean | null;
}

function toAuthor(shownName: string | null, shownCompany: string | null): BlockerAuthor {
  // Name and company always go together, and only for a with-name share (privacy rule 2).
  if (shownName === null || shownCompany === null) return { kind: 'unnamed' };
  return { kind: 'named', fullName: shownName, companyName: shownCompany };
}

function toSharedBlocker(row: SharedBlockerRow): SharedBlockerDetail | null {
  const { blocker_id, headline, wording, topic_id, broad_name, specific_name, shared_on } = row;
  if (
    blocker_id === null ||
    headline === null ||
    wording === null ||
    topic_id === null ||
    broad_name === null ||
    specific_name === null ||
    shared_on === null
  ) {
    return null;
  }
  return {
    blockerId: blocker_id,
    headline,
    wording,
    wouldHelp: row.would_help,
    topic: { id: topic_id, broadName: broad_name, specificName: specific_name },
    author: toAuthor(row.shown_name, row.shown_company),
    sharedOn: shared_on,
    isOpen: row.is_open === true,
  };
}

/**
 * Reads the shared part of one blocker as the helper may see it, and whether the blocker is the
 * viewer's own company's.
 *
 * `network.shared_blockers` is granted column by column, so the columns are named. Its row rule
 * shows an open row to every founder with the network, and a closed one only to a founder who
 * replied or offered a call on it (B13, G2). "Ours" is a hit in `network.blockers`, which a
 * founder can read for their own company only (`docs/database.md`, section 8); nothing is
 * selected from it.
 */
export async function selectSharedBlockerForHelper(
  sql: SqlExecutor,
  blockerId: string,
): Promise<SharedBlockerLookup> {
  const rows = await sql.query<SharedBlockerRow>(
    `select own.is_own_company, s.blocker_id, s.headline, s.wording, s.would_help, s.topic_id,
            t.broad_name, t.specific_name, s.shown_name, s.shown_company,
            s.shared_on::text as shared_on, s.is_open
     from (select exists (select 1 from network.blockers b where b.id = $1::uuid)
             as is_own_company) own
     left join network.shared_blockers s on s.blocker_id = $1::uuid
     left join network.topics t on t.id = s.topic_id`,
    [blockerId],
  );
  const [row] = rows;
  if (row === undefined) return { isOwnCompany: false, blocker: null };
  return { isOwnCompany: row.is_own_company, blocker: toSharedBlocker(row) };
}

/** Reads the helper's own reply on a blocker, with its words (G2), or null. */
export async function selectMyReply(
  sql: SqlExecutor,
  blockerId: string,
  helperId: string,
): Promise<StoredReply | null> {
  const rows = await sql.query<ReplyRow>(
    `select ${REPLY_COLUMNS}
     from network.replies r
     left join network.reply_texts t on t.reply_id = r.id
     where r.blocker_id = $1::uuid and r.helper_id = $2::uuid`,
    [blockerId, helperId],
  );
  const [row] = rows;
  return row === undefined ? null : toStoredReply(row);
}

/** Reads the helper's own call offer on a blocker, with its details, or null. */
export async function selectMyCallOffer(
  sql: SqlExecutor,
  blockerId: string,
  helperId: string,
): Promise<StoredCallOffer | null> {
  const rows = await sql.query<CallOfferRow>(
    `select ${CALL_OFFER_COLUMNS}
     from network.call_offers o
     left join network.call_offer_details d on d.call_offer_id = o.id
     where o.blocker_id = $1::uuid and o.helper_id = $2::uuid`,
    [blockerId, helperId],
  );
  const [row] = rows;
  return row === undefined ? null : toStoredCallOffer(row);
}

/** A reply or call offer the helper sent, with the blocker it is on, as `selectHelpGiven` reads it. */
export type StoredHelpGiven =
  | {
      readonly kind: 'reply';
      readonly blocker: HelpGivenBlocker;
      /** True when the blocker's final status names this helper under "Who helped?" (F11). */
      readonly isNamedAsHelper: boolean;
      readonly reply: StoredReply;
    }
  | {
      readonly kind: 'call_offer';
      readonly blocker: HelpGivenBlocker;
      readonly isNamedAsHelper: boolean;
      readonly offer: StoredCallOffer;
    };

/** One row of `selectHelpGiven`: a reply's columns or a call offer's, and the blocker's. */
type HelpGivenRow = ReplyRow &
  Omit<CallOfferRow, 'id' | 'sent_at'> & {
    kind: string;
    blocker_id: string;
    headline: string;
    topic_id: string;
    broad_name: string;
    specific_name: string;
    shown_name: string | null;
    shown_company: string | null;
    is_open: boolean;
    is_named_as_helper: boolean;
  };

function toHelpGivenBlocker(row: HelpGivenRow): HelpGivenBlocker {
  return {
    blockerId: row.blocker_id,
    headline: row.headline,
    topic: { id: row.topic_id, broadName: row.broad_name, specificName: row.specific_name },
    author: toAuthor(row.shown_name, row.shown_company),
    isOpen: row.is_open,
  };
}

function toStoredHelpGiven(row: HelpGivenRow): StoredHelpGiven {
  const blocker = toHelpGivenBlocker(row);
  const isNamedAsHelper = row.is_named_as_helper;
  if (row.kind === 'reply') {
    return { kind: 'reply', blocker, isNamedAsHelper, reply: toStoredReply(row) };
  }
  return { kind: 'call_offer', blocker, isNamedAsHelper, offer: toStoredCallOffer(row) };
}

/**
 * Reads every reply and call offer `helperId` sent, newest first, each with the shared part of
 * its blocker, in ONE statement (G19).
 *
 * Run as the helper, so the row rules decide what comes back (privacy rules 2 and 4):
 * - `helper_id = $1` keeps it to the helper's own rows. The row rules on `replies` and
 *   `call_offers` would also show a founder the FACTS of help on their own company's blockers;
 *   the filter leaves those out, so a co-founder's help is never listed.
 * - The words come from `reply_texts` and `call_offer_details`, whose rules let the helper read
 *   their own (G2, G7). A deleted text has no row: the deletion date says so (spec 08 P2).
 * - The blocker comes from `network.shared_blockers` only, which a helper may read open or closed
 *   (B13, G2) and which names the founder only for a blocker shared with a name. Never
 *   `network.blockers`: neither its original text nor who posted an unnamed blocker is read.
 * - "Who helped?" is read through `network.blockers_naming_me_as_helper()` (migration 0018), which
 *   gives the helper the ids of the blockers that name them and nothing else of the outcome.
 *
 * The SQL fragments are constants of `./rows.ts`; the helper's id is the only value, as `$1`.
 */
export async function selectHelpGiven(
  sql: SqlExecutor,
  helperId: string,
): Promise<StoredHelpGiven[]> {
  const rows = await sql.query<HelpGivenRow>(
    `select h.kind, h.id, h.sent_at, h.helped_at, h.talk_more_at, h.text_deleted_at, h.text,
            h.booking_tapped_at, h.did_talk_answer, h.details_deleted_at, h.has_details,
            h.booking_url, h.typed_times, h.video_url, h.note,
            s.blocker_id, s.headline, s.topic_id, t.broad_name, t.specific_name,
            s.shown_name, s.shown_company, s.is_open,
            (n.blocker_id is not null) as is_named_as_helper
     from (
       select 'reply' as kind, ${REPLY_COLUMNS}, r.blocker_id,
              null::timestamptz as booking_tapped_at, null::text as did_talk_answer,
              null::timestamptz as details_deleted_at, false as has_details,
              null::text as booking_url, null::text[] as typed_times, null::text as video_url,
              null::text as note
       from network.replies r
       left join network.reply_texts t on t.reply_id = r.id
       where r.helper_id = $1::uuid
       union all
       select 'call_offer' as kind, o.id, o.sent_at, null, null, null, null, o.blocker_id,
              o.booking_tapped_at, o.did_talk_answer, o.details_deleted_at,
              d.call_offer_id is not null, d.booking_url, d.typed_times, d.video_url, d.note
       from network.call_offers o
       left join network.call_offer_details d on d.call_offer_id = o.id
       where o.helper_id = $1::uuid
     ) h
     join network.shared_blockers s on s.blocker_id = h.blocker_id
     join network.topics t on t.id = s.topic_id
     left join network.blockers_naming_me_as_helper() n on n.blocker_id = h.blocker_id
     order by h.sent_at desc, h.kind desc, h.id`,
    [helperId],
  );
  return rows.map(toStoredHelpGiven);
}

interface RevealedAskerRow {
  person_id: string;
  company_id: string;
  revealed_at: TimestampValue;
}

/**
 * Asks the database who posted a blocker, for the helper who is calling (G13). It answers only
 * once the asker tapped "Talk more" or tapped to book on this helper's reply or offer; before
 * that, and for anyone else, there is no row (`network.revealed_asker`).
 */
export async function selectRevealedAsker(
  sql: SqlExecutor,
  blockerId: string,
): Promise<RevealedAskerIds | null> {
  const rows = await sql.query<RevealedAskerRow>(
    `select ra.person_id, ra.company_id, ra.revealed_at
     from network.revealed_asker($1::uuid) ra`,
    [blockerId],
  );
  const [row] = rows;
  if (row === undefined) return null;
  return {
    personId: row.person_id,
    companyId: row.company_id,
    revealedAt: toDate(row.revealed_at),
  };
}

/**
 * Makes sure the caller has a settings row with their email address, so the database lets them
 * send help (`helper_contact_details_missing` otherwise). Called first in the sending
 * transaction (`docs/database.md`, section 7).
 */
export async function ensureMySettings(sql: SqlExecutor): Promise<void> {
  await sql.query(`select s.person_id from network.ensure_my_settings() s`);
}

interface HelpOwnerRow {
  blocker_id: string;
  helper_id: string;
}

function toHelpOwner(row: HelpOwnerRow | undefined): HelpOwner | null {
  return row === undefined ? null : { blockerId: row.blocker_id, helperId: row.helper_id };
}

/** Reads who sent the reply with this id and on which blocker, or null when the caller sees none. */
export async function selectReplyOwner(
  sql: SqlExecutor,
  replyId: string,
): Promise<HelpOwner | null> {
  const rows = await sql.query<HelpOwnerRow>(
    `select r.blocker_id, r.helper_id from network.replies r where r.id = $1::uuid`,
    [replyId],
  );
  return toHelpOwner(rows[0]);
}

/** What a new reply or call offer is saved with: the six columns a helper may set. */
export interface NewHelpFact {
  readonly id: string;
  readonly blockerId: string;
  readonly helperId: string;
  readonly sentAt: Date;
  /** What this answer shares of the helper's contact details (migration 0019). Never changed. */
  readonly shares: ContactShare;
}

/**
 * Inserts the fact of a reply. An id that already exists is skipped (spec 08 S9).
 *
 * @returns true when a row was written, false when that id was already there.
 */
export async function insertReply(sql: SqlExecutor, reply: NewHelpFact): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `insert into network.replies (id, blocker_id, helper_id, sent_at, shares_email, shares_slack)
     values ($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, $5::boolean, $6::boolean)
     on conflict (id) do nothing
     returning id`,
    [
      reply.id,
      reply.blockerId,
      reply.helperId,
      reply.sentAt.toISOString(),
      reply.shares.email,
      reply.shares.slackMemberId,
    ],
  );
  return rows.length > 0;
}

/**
 * Inserts a reply's words, as the helper wrote them: plain text (G3; Laura 20 Nov, L2). They
 * travel as a parameter only. The database's own backstop for B8 is the check
 * `reply_texts_text_length` (1 to 600 characters, not only spaces).
 */
export async function insertReplyText(
  sql: SqlExecutor,
  replyId: string,
  text: string,
): Promise<void> {
  await sql.query(`insert into network.reply_texts (reply_id, text) values ($1::uuid, $2)`, [
    replyId,
    text,
  ]);
}

/** Reads who sent the call offer with this id and on which blocker, or null. */
export async function selectCallOfferOwner(
  sql: SqlExecutor,
  offerId: string,
): Promise<HelpOwner | null> {
  const rows = await sql.query<HelpOwnerRow>(
    `select o.blocker_id, o.helper_id from network.call_offers o where o.id = $1::uuid`,
    [offerId],
  );
  return toHelpOwner(rows[0]);
}

/**
 * Inserts the fact of a call offer. An id that already exists is skipped (spec 08 S9).
 *
 * @returns true when a row was written, false when that id was already there.
 */
export async function insertCallOffer(sql: SqlExecutor, offer: NewHelpFact): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `insert into network.call_offers
       (id, blocker_id, helper_id, sent_at, shares_email, shares_slack)
     values ($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, $5::boolean, $6::boolean)
     on conflict (id) do nothing
     returning id`,
    [
      offer.id,
      offer.blockerId,
      offer.helperId,
      offer.sentAt.toISOString(),
      offer.shares.email,
      offer.shares.slackMemberId,
    ],
  );
  return rows.length > 0;
}

/**
 * Inserts what a call offer says. The optional line is plain text, like a reply (G7; L2); the
 * database's backstop for its length is `call_offer_details_note_length`.
 */
export async function insertCallOfferDetails(
  sql: SqlExecutor,
  offerId: string,
  details: StoredCallOfferDetails,
): Promise<void> {
  await sql.query(
    `insert into network.call_offer_details
       (call_offer_id, booking_url, typed_times, video_url, note)
     values ($1::uuid, $2, $3::text[], $4, $5)`,
    [offerId, details.bookingUrl, [...details.typedTimes], details.videoUrl, details.note],
  );
}
