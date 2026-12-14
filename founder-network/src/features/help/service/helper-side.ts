/**
 * The helper's side of help (F9; spec 04 screens U3-H and U4-H; spec 08 D1): the page for
 * someone else's shared blocker, the one short reply and the one call offer.
 *
 * Rules that hold for every function here (privacy rule 4; spec 08 P10 to P12):
 * - A reply's text and a call offer's details are saved as plain text, as the helper gave them.
 *   Nothing is encrypted and there is no key (G3, G7; Laura 20 Nov, L2): the row rules let the
 *   helper, the asker and Volta staff read them, and nobody else.
 * - The line on the reply box says who sees it: "Seen by the founder who asked and by Volta's
 *   team. Not shown to other founders." (G2).
 * - The words never go into a log line or an error message: only ids, reasons and error kinds.
 * - What a reply or a call offer shares of the helper's contact details is the helper's choice,
 *   answer by answer (the owner's change of 11 Dec): saved with it as two facts, never changed,
 *   and all the asker is ever given (`network.helper_contact`).
 * - Every business time is `ctx.clock.now()`.
 * - The blocker is read from `network.shared_blockers`, never the base table (privacy rule 2).
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import type { SqlExecutor } from '@/db/types';
import { answerAsk } from '@/features/matching';
import {
  getMyContactDetails,
  updateContactDetails,
  type ContactDetails,
} from '@/features/settings';
import { errorKind } from '@/lib/logger';
import { err, ok, type Result } from '@/lib/result';

import { helpError } from '../errors';
import { checkCallOffer, checkReplyText, checkTimesCanBeConfirmed } from '../input-rules';
import { atlanticDayOf } from '../offered-times';
import {
  ensureMySettings,
  insertCallOffer,
  insertCallOfferDetails,
  insertReply,
  insertReplyText,
  selectCallOfferOwner,
  selectMyCallOffer,
  selectMyReply,
  selectReplyOwner,
  selectRevealedAsker,
  selectSharedBlockerForHelper,
  type HelpOwner,
  type NewHelpFact,
  type StoredCallOffer,
  type StoredCallOfferDetails,
  type StoredReply,
} from '../repository';
import { getHelpPageInputSchema, offerCallInputSchema, sendReplyInputSchema } from '../schemas';
import type {
  ContactShare,
  GetHelpPageInput,
  HelpContactChange,
  HelpPageView,
  HelpSent,
  OfferCallInput,
  RevealedAsker,
  SendReplyInput,
  SentCallOffer,
  SentReply,
  SharedBlockerDetail,
} from '../types';

import {
  helpRefusal,
  helpTextRetention,
  readFounderIdentities,
  readHelpText,
  refusedOrSaved,
  toCallOfferContent,
} from './shared';

// ---------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------

/** Everything the helper's page needs from the database, read in one transaction. */
interface HelperSideRows {
  readonly isOwnCompany: boolean;
  readonly blocker: SharedBlockerDetail | null;
  readonly myReply: StoredReply | null;
  readonly myCallOffer: StoredCallOffer | null;
  readonly revealedAsker: RevealedAsker | null;
}

/** Reads who asked, once the database says this helper may know (G13), with their names. */
async function readRevealedAsker(
  sql: SqlExecutor,
  blockerId: string,
): Promise<RevealedAsker | null> {
  const revealed = await selectRevealedAsker(sql, blockerId);
  if (revealed === null) return null;
  const asker = (await readFounderIdentities(sql, [revealed.personId])).get(revealed.personId);
  if (asker === undefined) return null;
  return {
    fullName: asker.fullName,
    companyName: asker.companyName,
    revealedAt: revealed.revealedAt,
  };
}

async function readHelperSide(
  sql: SqlExecutor,
  blockerId: string,
  helperId: string,
): Promise<HelperSideRows> {
  const { isOwnCompany, blocker } = await selectSharedBlockerForHelper(sql, blockerId);
  if (isOwnCompany || blocker === null) {
    return { isOwnCompany, blocker, myReply: null, myCallOffer: null, revealedAsker: null };
  }
  return {
    isOwnCompany,
    blocker,
    myReply: await selectMyReply(sql, blockerId, helperId),
    myCallOffer: await selectMyCallOffer(sql, blockerId, helperId),
    revealedAsker: await readRevealedAsker(sql, blockerId),
  };
}

function toSentReply(ctx: PersonContext, reply: StoredReply): SentReply {
  return {
    replyId: reply.replyId,
    sentAt: reply.sentAt,
    text: readHelpText(ctx, reply.text, reply.replyId, reply.textDeletedAt),
    helpedAt: reply.helpedAt,
    talkMoreAt: reply.talkMoreAt,
  };
}

function toSentCallOffer(ctx: PersonContext, offer: StoredCallOffer): SentCallOffer {
  return {
    offerId: offer.offerId,
    sentAt: offer.sentAt,
    content: toCallOfferContent(ctx, offer),
    bookingTappedAt: offer.bookingTappedAt,
    wasThanked: offer.didTalkAnswer === 'yes_it_helped',
  };
}

/**
 * Loads the helper's page for someone else's shared blocker: `/network/board/[blockerId]`
 * (spec 04 M1; screens U3-H and U4-H).
 *
 * WHO: a founder who has the network, about a blocker that is not their own company's.
 *
 * Rules:
 * - The blocker is read from `network.shared_blockers` (privacy rule 2). The row rule lets every
 *   founder read an open one, and a founder who replied or offered a call keep reading it after
 *   it closed (B13, G2).
 * - `contact` comes from `settings.getMyContactDetails(ctx)`, which also makes sure the helper
 *   has a settings row, so sending cannot fail on `helper_contact_details_missing`.
 * - `myReply` / `myCallOffer`: the helper's own, with their words, until they are deleted (G2).
 * - `revealedAsker`: from `network.revealed_asker(blocker)` only; names from the connection
 *   views. Null until the asker tapped "Talk more" or tapped to book (G13).
 * - `today`: `ctx.clock.now()` as a day in Atlantic time, for the call-offer form's calendar.
 *
 * Reasons: `blocker_not_open_for_help` (code `not_found`): the blocker is Only Volta, closed
 * (and this founder did not help on it), or unknown; one token for all three, so the page cannot
 * be used to find out that an Only Volta blocker exists. `cannot_help_own_company` (code
 * `conflict`): it is their own company's; the page sends them to `/network/blockers/<id>`. A
 * person who is not a founder with the network gets the access reason (code `not_allowed`).
 *
 * Uses: `network.shared_blockers`, `network.blockers` (the "is it ours" test), `network.replies`,
 * `network.reply_texts`, `network.call_offers`, `network.call_offer_details`,
 * `network.revealed_asker()`, `network.topics`, the connection views.
 */
export async function getHelpPage(
  ctx: PersonContext,
  input: GetHelpPageInput,
): Promise<Result<HelpPageView>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = getHelpPageInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('blocker_not_open_for_help'));

  const { person } = ctx;
  const rows = await asPerson(ctx, (sql) =>
    readHelperSide(sql, parsed.data.blockerId, person.personId),
  );
  if (rows.isOwnCompany) return err(helpError('cannot_help_own_company'));
  if (rows.blocker === null) return err(helpError('blocker_not_open_for_help'));

  const contact = await getMyContactDetails(ctx);
  if (contact === null) return err(helpError('not_allowed'));

  return ok({
    blocker: rows.blocker,
    me: {
      personId: person.personId,
      fullName: person.fullName,
      companyName: person.companyName ?? '',
    },
    contact,
    isSlackLinkAvailable: ctx.config.slackTeamId !== null,
    myReply: rows.myReply === null ? null : toSentReply(ctx, rows.myReply),
    myCallOffer: rows.myCallOffer === null ? null : toSentCallOffer(ctx, rows.myCallOffer),
    revealedAsker: rows.revealedAsker,
    retention: helpTextRetention(ctx),
    today: atlanticDayOf(ctx.clock.now()),
  });
}

// ---------------------------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------------------------

/** How the two tables of a reply, or of a call offer, are written. */
interface HelpWriter {
  readonly selectOwner: (sql: SqlExecutor, id: string) => Promise<HelpOwner | null>;
  readonly insertFact: (sql: SqlExecutor, fact: NewHelpFact) => Promise<boolean>;
  readonly insertWords: (sql: SqlExecutor, id: string) => Promise<void>;
}

/**
 * Saves the fact and its words together, once (spec 08 S9; G1). Runs inside ONE transaction:
 *
 * - `network.ensure_my_settings()` first, so the helper's contact details are on file;
 * - an id that is already this helper's on this blocker is a second press: nothing is written;
 * - an id that belongs to anything else is refused (`help_id_taken`);
 * - a second reply (or offer) on the same blocker under a new id is refused by the database
 *   (`replies_one_per_helper_per_blocker`, `call_offers_one_per_helper_per_blocker`).
 */
async function saveHelpOnce(
  sql: SqlExecutor,
  fact: NewHelpFact,
  writer: HelpWriter,
): Promise<Result<HelpSent>> {
  await ensureMySettings(sql);
  const existing = await writer.selectOwner(sql, fact.id);
  if (existing === null && (await writer.insertFact(sql, fact))) {
    await writer.insertWords(sql, fact.id);
    return ok({ id: fact.id, wasNew: true });
  }
  // The id was already there: this helper's own earlier press, or somebody else's row.
  const owner = existing ?? (await writer.selectOwner(sql, fact.id));
  const isSecondPress = owner?.helperId === fact.helperId && owner.blockerId === fact.blockerId;
  return isSecondPress ? ok({ id: fact.id, wasNew: false }) : err(helpError('help_id_taken'));
}

/**
 * Saves what the helper changed under "How they can reach you" (spec 04 M6), before the help
 * itself is saved. Only an email address and a Slack member ID can be changed this way
 * (`HelpContactChange`): the input schema drops anything else, so sending help never touches the
 * booking or video link in the helper's Settings.
 *
 * @returns the settings feature's refusal; otherwise the contact details as they now are, or
 *   null when nothing was changed (and so nothing was read).
 */
async function saveContactChange(
  ctx: PersonContext,
  contact: HelpContactChange | null,
): Promise<Result<ContactDetails | null>> {
  if (contact === null) return ok(null);
  return updateContactDetails(ctx, contact);
}

/**
 * Works out what an answer is saved as sharing (the owner's change of 11 Dec), from what the
 * helper asked to share and what they really hold after any Settings change.
 *
 * - The email address is shared when asked: one is always held (spec 04 M4; the database's
 *   `helper_contact_details_missing`).
 * - A Slack member ID is shared only when asked, Volta's Slack workspace ID is set (G14) and a
 *   member ID is held. Without all three there is no "Message on Slack" button, so saying it is
 *   shared would promise the asker a way to reach the helper that does not exist. The helper's
 *   Settings are read only when the first two hold.
 *
 * @param changed the contact details after the change just saved, or null when none was made.
 */
async function contactShareToSave(
  ctx: PersonContext,
  asked: ContactShare,
  changed: ContactDetails | null,
): Promise<ContactShare> {
  if (!asked.slackMemberId || ctx.config.slackTeamId === null) {
    return { email: asked.email, slackMemberId: false };
  }
  const held = changed ?? (await getMyContactDetails(ctx));
  return { email: asked.email, slackMemberId: held !== null && held.slackMemberId !== null };
}

/**
 * Records "I can help" on the ask this helper was sent about the blocker, if there is one
 * (CONTRACTS section 7, position 1). The help is already saved: a failure here is logged by id
 * and does not undo it.
 */
async function recordCanHelp(ctx: PersonContext, blockerId: string): Promise<void> {
  try {
    const answered = await answerAsk(ctx, { blockerId, answer: 'can_help' });
    if (!answered.ok) {
      ctx.logger.warn('help.ask_answer_refused', { blockerId, reason: answered.error.reason });
    }
  } catch (error) {
    ctx.logger.error('help.ask_answer_failed', { blockerId, errorKind: errorKind(error) });
  }
}

/**
 * Sends the one short reply (spec 04 M1 to M10; spec 08 P1, P7, P10; D1).
 *
 * WHO: a founder who has the network, on an open, shared blocker of another company.
 *
 * Rules:
 * - B8: the text is 1 to 600 characters after trimming.
 * - G1: one reply per helper per blocker. A second press with the same `replyId` is not an
 *   error (`wasNew: false`); another reply on the same blocker is.
 * - When `contact` is given, `settings.updateContactDetails` runs first; its refusal is this
 *   function's refusal. Only the email address and the Slack member ID can be changed this way:
 *   a booking or video link in `contact` is dropped, never saved.
 * - `share` (the owner's change of 11 Dec) says which contact details THIS reply shares: the
 *   email address, the Slack member ID, both or neither. It is saved with the reply
 *   (`shares_email`, `shares_slack`) and never changes. Slack is saved as shared only when the
 *   helper holds a member ID after any Settings change and Volta's workspace ID is set (G14). A
 *   reply may share nothing: the asker then gets no "Talk more" on it.
 * - Then ONE transaction as the helper: `network.ensure_my_settings()`, insert into
 *   `network.replies` (`id`, `blocker_id`, `helper_id`, `sent_at`, `shares_email`,
 *   `shares_slack`), insert into `network.reply_texts` (`reply_id`, `text`) the trimmed text, as
 *   plain text (L2). The fact and the words are saved together or not at all.
 * - After the save: `matching.answerAsk(ctx, { blockerId, answer: 'can_help' })`. Its failure is
 *   logged and does not undo the reply.
 * - The database records that the helper has been through the topic (a trigger).
 * - Spec 04 M10: there is no way to make a reply public.
 *
 * Reasons: `blocker_not_open_for_help` (`not_found`), `cannot_help_own_company` (`conflict`),
 * `already_replied` (`conflict`; from `replies_one_per_helper_per_blocker`), `help_text_closed`
 * (`conflict`), `helper_contact_details_missing` (`conflict`), `reply_empty`, `reply_too_long`
 * (the database's backstop is `reply_texts_text_length`), `help_id_taken`, `invalid_input` (all
 * `invalid_input`), and the contact reasons of
 * `settings.updateContactDetails` (`invalid_input`). A `42501` from the database is
 * `not_allowed`, and is logged (`help.database_refused`, with the operation and the code only).
 *
 * Writes: `network.replies`, `network.reply_texts`.
 */
export async function sendReply(
  ctx: PersonContext,
  input: SendReplyInput,
): Promise<Result<HelpSent>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = sendReplyInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('invalid_input'));
  const text = checkReplyText(parsed.data.text);
  if (!text.ok) return text;
  const changed = await saveContactChange(ctx, parsed.data.contact);
  if (!changed.ok) return changed;

  const { replyId, blockerId } = parsed.data;
  // G3; L2: saved as the helper wrote it, trimmed. It reaches the database as a parameter only.
  const replyText = text.value;
  const fact = {
    id: replyId,
    blockerId,
    helperId: ctx.person.personId,
    sentAt: ctx.clock.now(),
    shares: await contactShareToSave(ctx, parsed.data.share, changed.value),
  };
  const saved = await refusedOrSaved(ctx, 'send_reply', () =>
    asPerson(ctx, (sql) =>
      saveHelpOnce(sql, fact, {
        selectOwner: selectReplyOwner,
        insertFact: insertReply,
        insertWords: (executor, id) => insertReplyText(executor, id, replyText),
      }),
    ),
  );
  if (saved.ok) await recordCanHelp(ctx, blockerId);
  return saved;
}

/**
 * Sends the one call offer, "about 30 minutes" (spec 04 C1 to C7a; G7, G8; the owner's change of
 * 27 Nov).
 *
 * WHO: a founder who has the network, on an open, shared blocker of another company.
 *
 * Rules:
 * - A way to book is required: a booking link, one to three picked times, or both. Each time is
 *   a date (a real day from today to 60 days after it, today being `ctx.clock.now()` in Atlantic
 *   time) or a day of the week, with a span on the half hour from 07:00 to 21:00 that ends after
 *   it starts. Each is saved as its label ("Tue 1 Dec, 10:00–11:00 am") in
 *   `call_offer_details.typed_times`, which the asker is shown as buttons (G8).
 * - The booking link is `http://` or `https://` only, up to 500 characters. It is for THIS
 *   offer and does not change the helper's Settings. `contact` does, through
 *   `settings.updateContactDetails`, before the save.
 * - No video link and no optional line are taken: both are saved as null.
 * - `share` (the owner's change of 11 Dec) says which contact details THIS offer shares, saved
 *   with it as in `sendReply`. An offer with times must share at least one that can be used (the
 *   email address, or a Slack member ID that is held while Volta's workspace ID is set): the
 *   asker confirms a time by message, so times nobody can answer are refused. An offer with only
 *   a booking link may share nothing: the helper's own booking tool does the rest.
 * - G1: one offer per helper per blocker; a helper may send both a reply and an offer. A second
 *   press with the same `offerId` is not an error.
 * - ONE transaction as the helper: `network.ensure_my_settings()`, insert into
 *   `network.call_offers`, insert into `network.call_offer_details`.
 * - After the save: `matching.answerAsk(ctx, { blockerId, answer: 'can_help' })`, as in
 *   `sendReply`.
 *
 * Reasons: those of `sendReply`, with `already_offered_call` (`conflict`; from
 * `call_offers_one_per_helper_per_blocker`) in place of `already_replied`, and
 * `call_time_date_invalid`, `call_time_date_past`, `call_time_date_too_far`,
 * `call_time_off_grid`, `call_time_ends_before_it_starts`, `booking_url_invalid`,
 * `call_needs_a_way_to_book`, `call_times_need_contact` (all `invalid_input`) in place of the
 * two about a reply's text.
 *
 * Writes: `network.call_offers`, `network.call_offer_details`.
 */
export async function offerCall(
  ctx: PersonContext,
  input: OfferCallInput,
): Promise<Result<HelpSent>> {
  const refusal = helpRefusal(ctx);
  if (refusal !== null) return err(refusal);
  const parsed = offerCallInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('invalid_input'));
  const booking = checkCallOffer(parsed.data, atlanticDayOf(ctx.clock.now()));
  if (!booking.ok) return booking;
  const changed = await saveContactChange(ctx, parsed.data.contact);
  if (!changed.ok) return changed;
  const shares = await contactShareToSave(ctx, parsed.data.share, changed.value);
  // 11 Dec: the asker confirms an offered time by message, so the offer must say where to.
  const confirmable = checkTimesCanBeConfirmed(booking.value, shares);
  if (!confirmable.ok) return confirmable;

  const { offerId, blockerId } = parsed.data;
  const details: StoredCallOfferDetails = {
    bookingUrl: booking.value.bookingUrl,
    typedTimes: booking.value.times,
    videoUrl: null,
    note: null,
  };
  const fact = {
    id: offerId,
    blockerId,
    helperId: ctx.person.personId,
    sentAt: ctx.clock.now(),
    shares,
  };
  const saved = await refusedOrSaved(ctx, 'offer_call', () =>
    asPerson(ctx, (sql) =>
      saveHelpOnce(sql, fact, {
        selectOwner: selectCallOfferOwner,
        insertFact: insertCallOffer,
        insertWords: (executor, id) => insertCallOfferDetails(executor, id, details),
      }),
    ),
  );
  if (saved.ok) await recordCanHelp(ctx, blockerId);
  return saved;
}
