/**
 * SQL for the help feature, and the mapping from rows to what the service works with (F9, F10;
 * `docs/database.md`, sections 5 to 8; migrations 0008, 0012 and 0019).
 *
 * The repository is a folder (phase2-code-standards, section 2). Its files follow who is asking,
 * as the service's do, and this file exports again everything the service uses:
 * - `rows.ts`: what the service is handed, and the row shapes and mappers more than one file uses;
 * - `helper-side.ts`: the shared blocker, the helper's own reply, call offer and list, the inserts;
 * - `asker-side.ts`: the asker's company's view of one blocker, the facts, the asker's taps;
 * - `staff-side.ts`: a blocker's replies and call offers in full, for the staff role (L2);
 * - `did-you-talk.ts`: the questions that wait, the offer an answer is about, saving the answer;
 * - `digest-facts.ts`: facts for the weekly email and the daily clean-up, as the service.
 *
 * This feature is the only writer of `network.replies`, `network.reply_texts`,
 * `network.call_offers` and `network.call_offer_details`.
 *
 * What this folder must keep (privacy rules 2 and 4; spec 08 P6, P10, P12; Laura 20 Nov, L2):
 * - Another founder's blocker is read from `network.shared_blockers`, never from
 *   `network.blockers`. `network.blockers` is read here only for the viewer's own company's
 *   blocker, as the "is it ours" test; for the staff role, as the "is there such a blocker" test;
 *   and by the service-role functions for ids and status.
 * - `network.reply_texts` and `network.call_offer_details` are named by exactly seven reads
 *   (`selectMyReply`, `selectMyCallOffer`, `selectHelpGiven`, `selectReceivedReplies`,
 *   `selectReceivedCallOffers`, `selectRepliesInFull`, `selectCallOffersInFull`) and two inserts.
 *   All nine run as the signed-in person (the helper, the asker, or a member of staff), never as
 *   the service: the row rules on the two tables decide who gets a word. The words are plain
 *   text; nothing is encrypted and there is no key (G3, G7).
 * - Every value is a parameter. The reply's words reach the database only as `$2` of
 *   `insertReplyText` (spec 08 P10), and are never joined into a statement.
 * - Every business time is passed in (`ctx.clock.now()`), never SQL `now()`.
 * - A helper's contact details are never read from `network.network_settings`: only through
 *   `network.helper_contact`, which gives the asker what the helper shared and nothing else
 *   (migration 0019). What an answer shares (`shares_email`, `shares_slack`) is a fact of the
 *   reply or the call offer, written once with it.
 *
 * No rule lives here: which rows a person may see is the row rules', and what a use case does
 * with them is the service's.
 */

import 'server-only';

export {
  selectCallOfferFacts,
  selectHelperContact,
  selectOwnBlocker,
  selectReceivedCallOffers,
  selectReceivedReplies,
  selectReplyFacts,
  selectReplyShare,
  updateBookingTapped,
  updateReplyHelped,
  updateReplyTalkMore,
} from './asker-side';
export {
  selectDidYouTalkTarget,
  selectWaitingDidYouTalk,
  updateDidTalkAnswer,
} from './did-you-talk';
export {
  deleteExpiredHelpTexts,
  incrementDidYouTalkAsked,
  selectAskersRevealedSince,
  selectDidYouTalkDue,
  selectHelpReceivedSince,
  selectHelpThanksSince,
} from './digest-facts';
export {
  ensureMySettings,
  insertCallOffer,
  insertCallOfferDetails,
  insertReply,
  insertReplyText,
  selectCallOfferOwner,
  selectHelpGiven,
  selectMyCallOffer,
  selectMyReply,
  selectReplyOwner,
  selectRevealedAsker,
  selectSharedBlockerForHelper,
} from './helper-side';
export type { NewHelpFact, StoredHelpGiven } from './helper-side';
export type {
  DidYouTalkTarget,
  HelpOwner,
  OwnBlocker,
  RevealedAskerIds,
  SharedBlockerLookup,
  StoredCallOffer,
  StoredCallOfferDetails,
  StoredHelpFact,
  StoredReceivedCallOffer,
  StoredReceivedReply,
  StoredReply,
  TalkMoreTap,
  WaitingDidYouTalk,
} from './rows';
export { selectBlockerExists, selectCallOffersInFull, selectRepliesInFull } from './staff-side';
export type { StoredCallOfferInFull, StoredReplyInFull } from './staff-side';
