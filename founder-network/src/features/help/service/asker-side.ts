/**
 * The asker's side of help (F10; spec 04 screens U3-A and U4-A; spec 07 A2): the replies and call
 * offers on one of the viewer's company's blockers, the asker's taps, and "Did you and … talk?".
 *
 * "The asker" is the founder who posted the blocker, never a co-founder (G15). Rules that hold
 * for every function here:
 * - Everything runs as the signed-in person, so the row rules decide what comes back (spec 08
 *   P12). A reply's words are read from `network.reply_texts` only in the asker's branch of
 *   `getRepliesAndOffers`. They are plain text (Laura 20 Nov, L2); a co-founder's branch never
 *   reads them, and the row rules would return nothing if it tried.
 * - A helper's contact details come from `network.helper_contact()` only: the database gives
 *   them to the asker, for a reply only after "Talk more" (spec 04 M20), and only the ones the
 *   helper shared with that answer (the owner's change of 11 Dec). A helper who shared nothing
 *   that can be used is never an error here: the screen says "… did not share contact details."
 * - A tap is made as the person, never as the service: the database notes who tapped, and that
 *   is what later tells the helper who asked (G13).
 * - Every business time is `ctx.clock.now()`.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import type { SqlExecutor } from '@/db/types';
import { firstName } from '@/lib/format';
import { err, ok, type Result } from '@/lib/result';

import { helpError } from '../errors';
import {
  noTimeWorksHandOff,
  talkMoreHandOff,
  typedTimeHandOff,
  type HandOffContext,
  type HelperContact,
} from '../hand-off';
import {
  selectHelperContact,
  selectOwnBlocker,
  selectReceivedCallOffers,
  selectReceivedReplies,
  selectReplyOwner,
  selectReplyShare,
  selectWaitingDidYouTalk,
  updateBookingTapped,
  updateReplyHelped,
  updateReplyTalkMore,
  type OwnBlocker,
  type StoredCallOfferDetails,
  type StoredHelpFact,
  type StoredReceivedCallOffer,
  type StoredReceivedReply,
  type WaitingDidYouTalk,
} from '../repository';
import {
  answerDidYouTalkInputSchema,
  callOfferTapInputSchema,
  getRepliesAndOffersInputSchema,
  replyTapInputSchema,
} from '../schemas';
import type {
  AnswerDidYouTalkInput,
  CallBookingForAsker,
  CallOfferTapInput,
  ContactShare,
  DidTalkAnswer,
  DidYouTalkQuestion,
  FounderIdentity,
  GetRepliesAndOffersInput,
  HandOff,
  HelpFact,
  OfferedTimesForAsker,
  ReceivedCallOffer,
  ReceivedCallOfferContent,
  ReceivedReply,
  RepliesAndOffersView,
  ReplyTapInput,
  TalkMore,
  TapRecorded,
  TypedTimeOption,
} from '../types';

import {
  helpRefusal,
  helpTextRetention,
  readAbsentCallOfferDetails,
  readFounderIdentities,
  readHelpFacts,
  readHelpText,
  refusedOrSaved,
  saveDidTalkAnswer,
  toCallBooking,
  withKnownHelper,
  type HelpFactRows,
} from './shared';

// ---------------------------------------------------------------------------------------------
// What the asker's company sees on one blocker
// ---------------------------------------------------------------------------------------------

/** Everything read for the asker, still as stored: helpers as ids, contact details as rows. */
interface AskerRows {
  readonly replies: readonly StoredReceivedReply[];
  readonly callOffers: readonly StoredReceivedCallOffer[];
  readonly helpers: ReadonlyMap<string, FounderIdentity>;
}

/**
 * What was read about one blocker, by who is looking. A co-founder's rows are facts only
 * (`readHelpFacts`): no query behind them names a text table (G15).
 */
type BlockerHelpRows =
  | { readonly kind: 'not_found' }
  | { readonly kind: 'closed' }
  | { readonly kind: 'asker'; readonly blocker: OwnBlocker; readonly rows: AskerRows }
  | { readonly kind: 'co_founder'; readonly rows: HelpFactRows };

async function readAskerRows(sql: SqlExecutor, blockerId: string): Promise<AskerRows> {
  const replies = await selectReceivedReplies(sql, blockerId);
  const callOffers = await selectReceivedCallOffers(sql, blockerId);
  const helperIds = [...replies, ...callOffers].map((help) => help.helperId);
  return { replies, callOffers, helpers: await readFounderIdentities(sql, helperIds) };
}

async function readBlockerHelp(
  sql: SqlExecutor,
  blockerId: string,
  viewerId: string,
): Promise<BlockerHelpRows> {
  const blocker = await selectOwnBlocker(sql, blockerId);
  if (blocker === null) return { kind: 'not_found' };
  if (!blocker.isOpen) return { kind: 'closed' };
  // G15: the words and the buttons are for the founder who posted the blocker, by person.
  if (blocker.founderId !== viewerId) {
    return { kind: 'co_founder', rows: await readHelpFacts(sql, [blockerId]) };
  }
  return { kind: 'asker', blocker, rows: await readAskerRows(sql, blockerId) };
}

/** What every hand-off about one helper is built from: who, how, and who is asking. */
function handOffContext(
  ctx: PersonContext,
  helper: FounderIdentity,
  contact: HelperContact,
): HandOffContext {
  return {
    helper,
    contact,
    slackTeamId: ctx.config.slackTeamId,
    asker: { fullName: ctx.person.fullName, companyName: ctx.person.companyName ?? '' },
  };
}

/**
 * Says whether what an answer shares can reach its helper at all (the owner's change of 11 Dec):
 * an email address always can; a Slack member ID only while Volta's Slack workspace ID is set,
 * because the link is built from both (G14; spec 07 A2.3).
 */
function sharesUsableContact(ctx: PersonContext, shares: ContactShare): boolean {
  return shares.email || (shares.slackMemberId && ctx.config.slackTeamId !== null);
}

function toTalkMore(
  ctx: PersonContext,
  reply: StoredReceivedReply,
  helper: FounderIdentity,
): TalkMore {
  if (reply.talkMoreAt === null) {
    // What a reply shares is a fact of it, so the page knows before any tap that "Talk more"
    // would open nothing, and shows no button for it.
    return sharesUsableContact(ctx, reply.shares) ? { kind: 'not_tapped' } : { kind: 'no_contact' };
  }
  // The database hands over, with the tap, only what the helper shared (`network.helper_contact`).
  // Nothing usable comes back when they have since removed the one detail they shared.
  const handOff =
    reply.contact === null ? null : talkMoreHandOff(handOffContext(ctx, helper, reply.contact));
  if (handOff === null) return { kind: 'no_contact' };
  return { kind: 'tapped', tappedAt: reply.talkMoreAt, handOff };
}

function toReceivedReply(
  ctx: PersonContext,
  reply: StoredReceivedReply,
  helper: FounderIdentity,
): ReceivedReply {
  return {
    replyId: reply.replyId,
    helper,
    sentAt: reply.sentAt,
    text: readHelpText(ctx, reply.text, reply.replyId, reply.textDeletedAt),
    helpedAt: reply.helpedAt,
    talkMore: toTalkMore(ctx, reply, helper),
  };
}

/**
 * One ready-written message per offered time.
 *
 * @returns null when no message can be sent. Every hand-off about one helper is built from the
 *   same contact details, so when one cannot be built, none can.
 */
function toTypedTimeOptions(
  context: HandOffContext,
  times: readonly string[],
): TypedTimeOption[] | null {
  const options: TypedTimeOption[] = [];
  for (const time of times) {
    const handOff = typedTimeHandOff(context, time);
    if (handOff === null) return null;
    options.push({ label: time, handOff });
  }
  return options;
}

/**
 * A button and a ready-written message per offered time, and "None of these work" (C12 to C15).
 *
 * Offering a call is the helper's opt-in, so the database gives the asker what the offer shares
 * from the start (`network.helper_contact`). `offerCall` refuses times with nothing shared, but
 * a helper may later remove the one detail they shared: the times are then given as text, with
 * no message to send (`no_contact`), and nothing throws.
 */
function toOfferedTimesForAsker(
  ctx: PersonContext,
  times: readonly string[],
  contact: HelperContact | null,
  helper: FounderIdentity,
): OfferedTimesForAsker | null {
  if (times.length === 0) return null;
  const context = contact === null ? null : handOffContext(ctx, helper, contact);
  const options = context === null ? null : toTypedTimeOptions(context, times);
  const noneOfTheseWork = context === null ? null : noTimeWorksHandOff(context);
  if (options === null || noneOfTheseWork === null) return { kind: 'no_contact', labels: times };
  return { kind: 'reachable', options, noneOfTheseWork };
}

/**
 * How the asker takes an offer up: "Book a time" when it has a booking link, the time buttons
 * when it has times, both when it has both (the owner's change of 27 Nov).
 */
function toBookingForAsker(
  ctx: PersonContext,
  details: StoredCallOfferDetails,
  contact: HelperContact | null,
  helper: FounderIdentity,
): CallBookingForAsker {
  const booking = toCallBooking(details);
  return {
    bookingUrl: booking.bookingUrl,
    times: toOfferedTimesForAsker(ctx, booking.times, contact, helper),
  };
}

function toReceivedContent(
  ctx: PersonContext,
  offer: StoredReceivedCallOffer,
  helper: FounderIdentity,
): ReceivedCallOfferContent {
  // No details: deleted by the clean-up, or (a broken record) simply missing. Nothing throws.
  if (offer.details === null) return readAbsentCallOfferDetails(ctx, offer);
  const { note, videoUrl } = offer.details;
  return {
    kind: 'available',
    booking: toBookingForAsker(ctx, offer.details, offer.contact, helper),
    videoUrl,
    note: note === null ? null : readHelpText(ctx, note, offer.offerId, offer.detailsDeletedAt),
  };
}

function toReceivedCallOffer(
  ctx: PersonContext,
  offer: StoredReceivedCallOffer,
  helper: FounderIdentity,
): ReceivedCallOffer {
  return {
    offerId: offer.offerId,
    helper,
    sentAt: offer.sentAt,
    content: toReceivedContent(ctx, offer, helper),
    bookingTappedAt: offer.bookingTappedAt,
    didTalkAnswer: offer.didTalkAnswer,
  };
}

function toHelpFacts(
  ctx: PersonContext,
  facts: readonly StoredHelpFact[],
  helpers: ReadonlyMap<string, FounderIdentity>,
): HelpFact[] {
  return withKnownHelper(ctx, facts, helpers).map(({ help, helper }) => ({
    id: help.id,
    helper,
    sentAt: help.sentAt,
  }));
}

/**
 * Loads the replies and call offers on one OPEN blocker of the viewer's own company, for the
 * panel on `/network/blockers/[blockerId]` (spec 04 screens U3-A and U4-A; spec 07 A2).
 *
 * WHO: a founder who has the network, about a blocker of their own company.
 *
 * Rules:
 * - G15: the founder who posted the blocker gets `viewer: 'asker'`: every reply with its words,
 *   every call offer with what it says, and the buttons. A
 *   co-founder gets `viewer: 'co_founder'`: who replied or offered a call and when, and nothing
 *   else. The co-founder's branch reads no text table at all.
 * - Spec 04 M20: a reply carries how to reach its helper only once "Talk more" was tapped on
 *   it. A call offer with times carries it from the start (offering is the helper's opt-in),
 *   as one ready-written message per time and one for "None of these work" (C12 to C15; G9).
 *   An offer may carry a booking link and times together (the owner's change of 27 Nov).
 * - The owner's change of 11 Dec: every hand-off holds only what the helper shared with that
 *   answer. A reply that shares nothing usable is `talkMore: { kind: 'no_contact' }` from the
 *   start, read from the reply's own facts (`shares_email`, `shares_slack`), so no "Talk more"
 *   is offered on it; a shared Slack member ID counts only while `ctx.config.slackTeamId` is
 *   set. The same kind, and `times: { kind: 'no_contact' }` on a call offer, when nothing usable
 *   comes back later (the helper removed the detail they shared). Nothing throws for it.
 * - Spec 07 A2.3, A2.4: a Slack link is built only when the helper's member ID and
 *   `ctx.config.slackTeamId` are both held, from the two ids.
 * - `retention` holds the two numbers of the deletion wording (G5).
 * - Newest first.
 *
 * Reasons: `blocker_not_found` (code `not_found`): not a blocker of the viewer's company, or not
 * an id. `blocker_not_open_for_help` (code `not_found`): the blocker has closed, and a past
 * blocker never shows its conversations (B13). A person who is not a founder with the network
 * gets the access reason (code `not_allowed`).
 *
 * Uses: `network.blockers`, `network.replies`, `network.call_offers`; for the asker only
 * `network.reply_texts`, `network.call_offer_details`, `network.helper_contact()`; the
 * connection views.
 */
export async function getRepliesAndOffers(
  ctx: PersonContext,
  input: GetRepliesAndOffersInput,
): Promise<Result<RepliesAndOffersView>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = getRepliesAndOffersInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('blocker_not_found'));

  const { blockerId } = parsed.data;
  const found = await asPerson(ctx, (sql) => readBlockerHelp(sql, blockerId, ctx.person.personId));
  if (found.kind === 'not_found') return err(helpError('blocker_not_found'));
  if (found.kind === 'closed') return err(helpError('blocker_not_open_for_help'));
  if (found.kind === 'co_founder') {
    return ok({
      viewer: 'co_founder',
      blockerId,
      replies: toHelpFacts(ctx, found.rows.replies, found.rows.helpers),
      callOffers: toHelpFacts(ctx, found.rows.callOffers, found.rows.helpers),
    });
  }
  const { replies, callOffers, helpers } = found.rows;
  return ok({
    viewer: 'asker',
    blockerId,
    headline: found.blocker.headline,
    replies: withKnownHelper(ctx, replies, helpers).map(({ help, helper }) =>
      toReceivedReply(ctx, help, helper),
    ),
    callOffers: withKnownHelper(ctx, callOffers, helpers).map(({ help, helper }) =>
      toReceivedCallOffer(ctx, help, helper),
    ),
    retention: helpTextRetention(ctx),
  });
}

// ---------------------------------------------------------------------------------------------
// The asker's taps
// ---------------------------------------------------------------------------------------------

/**
 * Records "This helped" on a reply: one tap that thanks the helper (spec 04 M14, M15).
 *
 * WHO: the asker only (G15). The database's row rule lets nobody else change the reply, so for
 * a co-founder, a helper, staff or a stranger no row changes and the answer is `reply_not_found`.
 *
 * Rules: the time is `ctx.clock.now()`. A second tap keeps the first time and is not an error.
 * The helper is thanked on their page for the blocker and in their next weekly email, through
 * `collectHelpDigestFacts`; nothing is sent here.
 *
 * Reasons: `reply_not_found` (code `not_found`); the access reason (code `not_allowed`).
 *
 * Writes: `network.replies (helped_at)`.
 */
export async function markReplyHelped(
  ctx: PersonContext,
  input: ReplyTapInput,
): Promise<Result<TapRecorded>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = replyTapInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('reply_not_found'));

  const now = ctx.clock.now();
  return refusedOrSaved(ctx, 'mark_reply_helped', async () => {
    const tappedAt = await asPerson(ctx, (sql) => updateReplyHelped(sql, parsed.data.replyId, now));
    return tappedAt === null ? err(helpError('reply_not_found')) : ok({ tappedAt });
  });
}

/**
 * Reads who sent a reply, with their name and company, before "Talk more" is recorded on it.
 *
 * @returns null when there is no helper to name: the caller sees no such reply, or the OS no
 *   longer knows its helper as a founder with a company. The second is logged by id, as
 *   `withKnownHelper` logs the same state when it leaves such a reply off the page.
 */
async function readReplyHelper(
  ctx: PersonContext,
  sql: SqlExecutor,
  replyId: string,
): Promise<FounderIdentity | null> {
  const owner = await selectReplyOwner(sql, replyId);
  if (owner === null) return null;
  const helper = (await readFounderIdentities(sql, [owner.helperId])).get(owner.helperId);
  if (helper === undefined) ctx.logger.warn('help.helper_unknown', { helperId: owner.helperId });
  return helper ?? null;
}

/**
 * Records the tap and reads what it opened, in one transaction.
 *
 * What the reply shares is read first (the owner's change of 11 Dec): a tap that could open
 * nothing is refused before it is recorded, because recording it tells the helper who asked
 * (G13), and that would be for nothing. For the same reason the helper is read before the tap:
 * a reply whose helper the OS no longer knows is not on the asker's page (`withKnownHelper`), so
 * a tap on it is answered `reply_not_found` and nothing is recorded. It does not throw.
 */
async function tapAndReadHandOff(
  ctx: PersonContext,
  sql: SqlExecutor,
  replyId: string,
  now: Date,
): Promise<Result<HandOff | null>> {
  const shares = await selectReplyShare(sql, replyId, ctx.person.personId);
  if (shares === null) return err(helpError('reply_not_found'));
  if (!sharesUsableContact(ctx, shares)) return err(helpError('reply_has_no_contact'));
  const helper = await readReplyHelper(ctx, sql, replyId);
  if (helper === null) return err(helpError('reply_not_found'));
  const tap = await updateReplyTalkMore(sql, replyId, now);
  if (tap === null) return err(helpError('reply_not_found'));
  // The tap is the asker's opt-in, and with it the database hands over what the helper shared.
  const contact = await selectHelperContact(sql, tap.blockerId, tap.helperId);
  return ok(contact === null ? null : talkMoreHandOff(handOffContext(ctx, helper, contact)));
}

/**
 * Records "Talk more" on a reply and returns how to reach the helper (spec 04 M16 to M20; spec
 * 07 A2; G11, G12, G13).
 *
 * WHO: the asker only, signed in. Always as the person, never as the service: the database
 * notes who tapped from `auth.uid()`, and `network.revealed_asker()` tells the helper who asked
 * only for a tap the asker made in person (G13).
 *
 * Rules:
 * - The tap is both founders' opt-in completed (M20): from now on the asker is shown the
 *   helper's name, company and email, and the helper is shown the asker's name and company.
 * - The hand-off is the helper's details as text, a `mailto:` link with the subject and the
 *   opening line filled in (spec 07 A2.6), and a Slack link only when the helper's member ID and
 *   `ctx.config.slackTeamId` are both held (spec 07 A2.3). Since 11 Dec it holds only what the
 *   helper shared with this reply: the email parts only with an address, the Slack link only
 *   with a shared member ID.
 * - The owner's change of 11 Dec: a reply that shares nothing usable has no "Talk more". The
 *   tap is refused and NOT recorded (`reply_has_no_contact`), so the asker's name and company
 *   are not shown to the helper (G13) for nothing. What a reply shares is read from the reply's
 *   own facts, as the founder who posted its blocker; a shared Slack member ID counts only while
 *   `ctx.config.slackTeamId` is set.
 * - A second tap keeps the first time and returns the same hand-off.
 *
 * Reasons: `reply_not_found` (code `not_found`): no such reply, the caller is not its asker, or
 * the OS no longer knows its helper (nothing is recorded then); `reply_has_no_contact` (code
 * `conflict`); the access reason (code `not_allowed`).
 *
 * @returns the hand-off; null when the tap was recorded and nothing usable came back, because
 *   the helper has since removed the detail they shared (their Slack member ID). The screen
 *   then says "… did not share contact details."
 *
 * Writes: `network.replies (talk_more_at)`; the database fills `talk_more_by_person_id`.
 */
export async function tapTalkMore(
  ctx: PersonContext,
  input: ReplyTapInput,
): Promise<Result<HandOff | null>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = replyTapInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('reply_not_found'));

  const now = ctx.clock.now();
  return refusedOrSaved(ctx, 'tap_talk_more', () =>
    asPerson(ctx, (sql) => tapAndReadHandOff(ctx, sql, parsed.data.replyId, now)),
  );
}

/**
 * Records that the asker tapped to book on a call offer: "Book a time", or one of the typed
 * times (spec 04 C10 to C13).
 *
 * WHO: the asker only, signed in, as the person (the database notes who tapped: G13).
 *
 * Rules:
 * - G9: "None of these work" is NOT a booking tap. The page does not call this for it.
 * - G13: from this tap the helper is shown who asked. The page says so first ("Booking tells …
 *   your name and company.", C10).
 * - G10: the tap is what makes "Did you and … talk?" due.
 * - A second tap keeps the first time and is not an error.
 *
 * Reasons: `call_offer_not_found` (code `not_found`): no such offer, or the caller is not its
 * asker; the access reason (code `not_allowed`).
 *
 * Writes: `network.call_offers (booking_tapped_at)`; the database fills
 * `booking_tapped_by_person_id`.
 */
export async function recordBookingTap(
  ctx: PersonContext,
  input: CallOfferTapInput,
): Promise<Result<TapRecorded>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = callOfferTapInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('call_offer_not_found'));

  const now = ctx.clock.now();
  return refusedOrSaved(ctx, 'record_booking_tap', async () => {
    const tappedAt = await asPerson(ctx, (sql) =>
      updateBookingTapped(sql, parsed.data.offerId, now),
    );
    return tappedAt === null ? err(helpError('call_offer_not_found')) : ok({ tappedAt });
  });
}

// ---------------------------------------------------------------------------------------------
// "Did you and … talk?"
// ---------------------------------------------------------------------------------------------

async function readWaitingQuestions(
  sql: SqlExecutor,
  askerId: string,
): Promise<{ waiting: WaitingDidYouTalk[]; helpers: Map<string, FounderIdentity> }> {
  const waiting = await selectWaitingDidYouTalk(sql, askerId);
  const helpers = await readFounderIdentities(
    sql,
    waiting.map((question) => question.helperId),
  );
  return { waiting, helpers };
}

/**
 * Lists the "Did you and … talk?" questions waiting for the signed-in founder, for their
 * dashboard card (spec 04 C21, C22; G10).
 *
 * WHO: a founder who has the network. Anyone else gets an empty list.
 *
 * Rules:
 * - Spec 04 C21, C24: asked only of the founder who posted the blocker, never of a co-founder
 *   and never of the helper.
 * - G9, G10: a question exists only after a booking tap, on a blocker that is still open. It
 *   waits while there is no answer. After "Not yet" it stays until the weekly email has carried
 *   it twice, then it is dropped.
 * - Oldest booking tap first.
 *
 * Uses: `network.call_offers`, `network.blockers`, the connection views.
 */
export async function listMyDidYouTalkQuestions(ctx: PersonContext): Promise<DidYouTalkQuestion[]> {
  if (helpRefusal(ctx) !== null) return [];
  const { waiting, helpers } = await asPerson(ctx, (sql) =>
    readWaitingQuestions(sql, ctx.person.personId),
  );
  return withKnownHelper(ctx, waiting, helpers).map(({ help, helper }) => ({
    offerId: help.offerId,
    blockerId: help.blockerId,
    headline: help.headline,
    helperFirstName: firstName(helper.fullName),
    currentAnswer: help.currentAnswer === 'not_yet' ? 'not_yet' : null,
  }));
}

/**
 * Saves the signed-in asker's answer to "Did you and … talk?" about one call offer (spec 04 C23
 * to C25; H4).
 *
 * WHO: the founder who posted the blocker the offer is on (G15), signed in.
 *
 * Rules:
 * - One tap, one of the four answers. The time is `ctx.clock.now()`.
 * - H4: signed in, an answer can be changed; the new one replaces the old. The same answer again
 *   changes nothing, so "Yes, it helped" thanks the helper once (C25).
 * - G9: there is no answer without a booking tap; the database refuses it too.
 *
 * Reasons: `call_offer_not_found` (code `not_found`): no such offer, or it is not on a blocker
 * the caller posted; `booking_tap_needed` (code `conflict`); `invalid_input`; the access reason
 * (code `not_allowed`).
 *
 * @returns the answer now on record.
 *
 * Writes: `network.call_offers (did_talk_answer, did_talk_answered_at)`.
 */
export async function answerDidYouTalk(
  ctx: PersonContext,
  input: AnswerDidYouTalkInput,
): Promise<Result<DidTalkAnswer>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = answerDidYouTalkInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('invalid_input'));

  const request = {
    offerId: parsed.data.offerId,
    askerId: ctx.person.personId,
    answer: parsed.data.answer,
    answeredAt: ctx.clock.now(),
    mustBeOpen: false,
  };
  return refusedOrSaved(ctx, 'answer_did_you_talk', () =>
    asPerson(ctx, (sql) => saveDidTalkAnswer(sql, request)),
  );
}
