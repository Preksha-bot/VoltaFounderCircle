/**
 * What the help feature gives other features, the weekly email and the jobs: facts, counts and
 * one answer, never a word of a reply (F9, F10; privacy rule 4; spec 07 A3.6; spec 08 P6, P12).
 *
 * No function in this file reads `network.reply_texts` or `network.call_offer_details` (the
 * clean-up deletes from them and reads nothing back). The five that take a plain `AppContext`
 * (`collectHelpDigestFacts`, `recordDidYouTalkAsked`, `findDidYouTalkForLink`,
 * `answerDidYouTalkFromLink`, `deleteExpiredHelpTexts`) run as the service, for nobody signed
 * in; each one's TSDoc names every caller it is for (CONTRACTS section 0, rule 5). No page behind
 * sign-in and no signed-in Server Action calls them.
 */

import 'server-only';

import { asPerson, asService } from '@/app-context/database';
import type { AppContext, PersonContext } from '@/app-context/types';
import type { SqlExecutor } from '@/db/types';
import { firstName } from '@/lib/format';
import { REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE } from '@/lib/limits';
import { err, type Result } from '@/lib/result';

import { helpError } from '../errors';
import {
  deleteExpiredHelpTexts as deleteExpiredHelpTextRows,
  incrementDidYouTalkAsked,
  selectAskersRevealedSince,
  selectDidYouTalkDue,
  selectDidYouTalkTarget,
  selectHelpReceivedSince,
  selectHelpThanksSince,
  type StoredHelpFact,
} from '../repository';
import {
  answerDidYouTalkFromLinkInputSchema,
  didYouTalkAskedInputSchema,
  didYouTalkLinkInputSchema,
  helpDigestFactsInputSchema,
  helpOnBlockersInputSchema,
  isId,
} from '../schemas';
import type {
  AnswerDidYouTalkFromLinkInput,
  BlockerHelpSummary,
  DidTalkAnswer,
  DidYouTalkAskedInput,
  DidYouTalkLinkInput,
  DidYouTalkLinkState,
  FounderIdentity,
  HelpDigestFacts,
  HelpDigestFactsInput,
  HelpFact,
  HelpOnBlockersInput,
  HelpTextCleanupCounts,
} from '../types';

import {
  helpRefusal,
  readFounderIdentities,
  readHelpFacts,
  refusedOrSaved,
  saveDidTalkAnswer,
  type HelpFactRows,
} from './shared';

// ---------------------------------------------------------------------------------------------
// For the blockers feature
// ---------------------------------------------------------------------------------------------

/** What was read when there was nothing to read: no id that could name a readable blocker. */
const NO_HELP_FACTS: HelpFactRows = { replies: [], callOffers: [], helpers: new Map() };

/** The facts with each helper's name. A helper the OS no longer knows is left out. */
function withHelperNames(
  facts: readonly StoredHelpFact[],
  helpers: ReadonlyMap<string, FounderIdentity>,
): HelpFact[] {
  return facts.flatMap((fact) => {
    const helper = helpers.get(fact.helperId);
    return helper === undefined ? [] : [{ id: fact.id, helper, sentAt: fact.sentAt }];
  });
}

/**
 * Groups facts by the blocker they are on, with each helper's name: every fact is looked at
 * once, whatever the number of blockers. The order within a blocker is the order given (the
 * queries' newest first).
 */
function factsByBlocker(
  facts: readonly StoredHelpFact[],
  helpers: ReadonlyMap<string, FounderIdentity>,
): Map<string, HelpFact[]> {
  const grouped = Map.groupBy(facts, (fact) => fact.blockerId);
  return new Map(
    [...grouped].map(([blockerId, onBlocker]) => [blockerId, withHelperNames(onBlocker, helpers)]),
  );
}

/**
 * Says who replied or offered a call on each of several blockers, and when: the facts, never
 * the words (G15; B14).
 *
 * WHO: a founder who has the network, about their own company's blockers. For the blockers
 * feature: "where it stands" on a card (spec 01 E-5), and the "Who helped?" choices (F11).
 *
 * Rules:
 * - One entry per id given, in the order given. A blocker with no help, one the viewer cannot
 *   read, and an id that is not one all get two empty lists.
 * - Runs as the person, in two statements for all the blockers together: the row rules return
 *   the facts of the viewer's own company's blockers.
 * - No text table is read, so the result is the same for the asker and a co-founder.
 * - Newest first within a blocker.
 *
 * Cost, for B blocker ids, R replies and C call offers read: the facts are grouped by blocker
 * once and each id then looks its two lists up, O(B + R + C). (Before 12 Dec every fact was
 * scanned again for each id: O(B · (R + C)).)
 *
 * Uses: `network.replies`, `network.call_offers`, the connection views.
 */
export async function summariseHelpOnBlockers(
  ctx: PersonContext,
  input: HelpOnBlockersInput,
): Promise<BlockerHelpSummary[]> {
  const { blockerIds } = helpOnBlockersInputSchema.parse(input);
  const readable = helpRefusal(ctx) === null ? [...new Set(blockerIds.filter(isId))] : [];
  const rows =
    readable.length === 0
      ? NO_HELP_FACTS
      : await asPerson(ctx, (sql) => readHelpFacts(sql, readable));
  const replies = factsByBlocker(rows.replies, rows.helpers);
  const callOffers = factsByBlocker(rows.callOffers, rows.helpers);
  return blockerIds.map((blockerId) => ({
    blockerId,
    replies: replies.get(blockerId) ?? [],
    callOffers: callOffers.get(blockerId) ?? [],
  }));
}

// ---------------------------------------------------------------------------------------------
// For the weekly email (as the service)
// ---------------------------------------------------------------------------------------------

/**
 * Collects what the weekly email needs from this feature: ids and instants only (spec 07 A3.6;
 * privacy rule 4).
 *
 * WHO: nobody is signed in. Runs as the service. Called only by `digest.runWeeklyDigest` (through
 * its facts reader).
 *
 * What comes back:
 * - `received`: replies and call offers sent since `since` on blockers that are still open,
 *   each with the founder who posted the blocker: the only person told (G15; part 1).
 * - `thanks`: "This helped" taps and "Yes, it helped" answers made since `since` (part 3).
 * - `didYouTalkDue`: the questions due now (G10): a booking tap, an open blocker, and either
 *   never asked and never answered, or "Not yet" with fewer than two emails so far. `since` does
 *   not apply: a question waits until it has been asked.
 * - `askersRevealed`: for each helper and blocker, the first "Talk more" or booking tap the
 *   asker made in person, when it was made since `since` (G13).
 *
 * The text tables are not read, and no row here carries a headline, a name or an address.
 *
 * Uses: `network.replies`, `network.call_offers`, `network.blockers`.
 */
export async function collectHelpDigestFacts(
  ctx: AppContext,
  input: HelpDigestFactsInput,
): Promise<HelpDigestFacts> {
  const { since } = helpDigestFactsInputSchema.parse(input);
  return asService(ctx, async (sql) => ({
    received: await selectHelpReceivedSince(sql, since),
    thanks: await selectHelpThanksSince(sql, since),
    didYouTalkDue: await selectDidYouTalkDue(sql),
    askersRevealed: await selectAskersRevealedSince(sql, since),
  }));
}

/**
 * Notes that "Did you and … talk?" went out in a weekly email for these offers (G10).
 *
 * WHO: nobody is signed in. Runs as the service. Called only by `digest.runWeeklyDigest`, after
 * the email that carried the questions was handed over.
 *
 * Rules: each offer is counted once per call, however often its id is given. An id that is not
 * one, or names no offer, is skipped. The count is what stops a third email (G10).
 *
 * @returns how many offers were counted.
 *
 * Writes: `network.call_offers (did_talk_asked_count)`.
 */
export async function recordDidYouTalkAsked(
  ctx: AppContext,
  input: DidYouTalkAskedInput,
): Promise<number> {
  const { offerIds } = didYouTalkAskedInputSchema.parse(input);
  if (offerIds.length === 0) return 0;
  return asService(ctx, (sql) => incrementDidYouTalkAsked(sql, offerIds));
}

// ---------------------------------------------------------------------------------------------
// For the email's Confirm page (as the service, after the link was verified)
// ---------------------------------------------------------------------------------------------

async function readLinkState(
  sql: SqlExecutor,
  link: DidYouTalkLinkInput,
): Promise<DidYouTalkLinkState | null> {
  const target = await selectDidYouTalkTarget(sql, link.offerId, link.askerId);
  if (target === null) return null;
  const helper = (await readFounderIdentities(sql, [target.helperId])).get(target.helperId);
  if (helper === undefined) return null;
  return {
    offerId: target.offerId,
    helperFirstName: firstName(helper.fullName),
    currentAnswer: target.currentAnswer,
    // H3: the link stops acting once the blocker has closed. G9: and there is no question
    // without a booking tap.
    canStillAnswer: target.isBlockerOpen && target.wasBookingTapped,
  };
}

/**
 * Reads what the "Did you and … talk?" Confirm page shows, before anything is pressed (spec 07
 * A1.7, A1.10).
 *
 * WHO: nobody is signed in. Runs as the service. Called only by `digest.getEmailConfirmPage`,
 * after it verified the signed link that names the asker and the offer.
 *
 * Rules: changes nothing (opening a link is never an answer). The offer must be on a blocker
 * that `askerId` posted (G15). Only what the email already showed comes back: the helper's first
 * name, and the answer on record.
 *
 * @returns null when there is no such offer for that asker, or an id is not one.
 *
 * Uses: `network.call_offers`, `network.blockers`, the connection views.
 */
export async function findDidYouTalkForLink(
  ctx: AppContext,
  input: DidYouTalkLinkInput,
): Promise<DidYouTalkLinkState | null> {
  const parsed = didYouTalkLinkInputSchema.safeParse(input);
  if (!parsed.success) return null;
  return asService(ctx, (sql) => readLinkState(sql, parsed.data));
}

/**
 * Saves an answer to "Did you and … talk?" given from the weekly email, with no login (spec 07
 * A1.3, A1.9).
 *
 * WHO: nobody is signed in. Runs as the service. Called only by `digest.confirmEmailLink`, after
 * it verified the signed link that names the asker, the offer and the answer.
 *
 * Rules:
 * - G15: the offer must be on a blocker that `askerId` posted.
 * - H3: once the blocker has closed the link no longer acts.
 * - Spec 07 A1.9: the same answer again changes nothing and is not an error. H4: another of the
 *   four links replaces an earlier answer.
 * - G9: no answer without a booking tap.
 * - The time is `ctx.clock.now()`.
 *
 * Reasons: `call_offer_not_found` (code `not_found`), `did_you_talk_closed` (code `conflict`),
 * `booking_tap_needed` (code `conflict`).
 *
 * @returns the answer now on record.
 *
 * Writes: `network.call_offers (did_talk_answer, did_talk_answered_at)`.
 */
export async function answerDidYouTalkFromLink(
  ctx: AppContext,
  input: AnswerDidYouTalkFromLinkInput,
): Promise<Result<DidTalkAnswer>> {
  const parsed = answerDidYouTalkFromLinkInputSchema.safeParse(input);
  // An id that is not one names no offer: the same answer as an id nobody has.
  if (!parsed.success) return err(helpError('call_offer_not_found'));

  const request = { ...parsed.data, answeredAt: ctx.clock.now(), mustBeOpen: true };
  return refusedOrSaved(ctx, 'answer_did_you_talk_from_link', () =>
    asService(ctx, (sql) => saveDidTalkAnswer(sql, request)),
  );
}

// ---------------------------------------------------------------------------------------------
// The daily clean-up (as the service)
// ---------------------------------------------------------------------------------------------

/**
 * Deletes the text of every reply, and the details of every call offer, whose blocker closed 30
 * or more days ago (spec 08 P2, P15; spec 07 A4.6; G7).
 *
 * WHO: nobody is signed in. Runs as the service. Called only by `jobs.runJob` (the
 * `reply_text_cleanup` job), which records the run.
 *
 * Rules:
 * - It is one database function, `network.delete_expired_help_texts`, given `ctx.clock.now()`:
 *   no text is selected, so none passes through the server.
 * - The facts stay: who helped whom and when, the taps, and now the deletion date.
 * - Safe to run any number of times; a missed day is caught by the next run.
 *
 * @returns how many texts and how many offers' details were deleted. Numbers only.
 *
 * Writes: `network.reply_texts`, `network.call_offer_details` (deletes);
 * `network.replies (text_deleted_at)`, `network.call_offers (details_deleted_at)`.
 */
export function deleteExpiredHelpTexts(ctx: AppContext): Promise<HelpTextCleanupCounts> {
  const now = ctx.clock.now();
  return asService(ctx, (sql) =>
    deleteExpiredHelpTextRows(sql, now, REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE),
  );
}
