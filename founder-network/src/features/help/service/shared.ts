/**
 * What the help feature's use cases share: who may use them, how a stored text becomes what a
 * reader is shown, how names and the facts of help are read, and how a database refusal becomes
 * a `Result` (and a log line, when the database itself said "not permitted").
 *
 * Private to `src/features/help/service/`.
 */

import 'server-only';

import { accessError, checkAccess } from '@/app-context/access';
import type { AppContext, PersonContext } from '@/app-context/types';
import { readCompanyProfiles, readFounderNames } from '@/connections/os/os-data';
import type { SqlExecutor } from '@/db/types';
import { isNotPermittedError, sqlStateOf, type AppError } from '@/lib/errors';
import { REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE } from '@/lib/limits';
import { err, ok, type Result } from '@/lib/result';

import { helpError, helpErrorFromDatabase } from '../errors';
import {
  selectCallOfferFacts,
  selectDidYouTalkTarget,
  selectReplyFacts,
  updateDidTalkAnswer,
  type StoredCallOffer,
  type StoredCallOfferDetails,
  type StoredHelpFact,
} from '../repository';
import type {
  CallBooking,
  CallOfferContent,
  DidTalkAnswer,
  FounderIdentity,
  HelpText,
  HelpTextRetention,
} from '../types';

/**
 * Says why the signed-in person may not use the founders' side of help, or null when they may:
 * the off switch must be unset and they must be a founder on the pilot list (I3).
 *
 * A courtesy with a clear message. The row rules refuse the same people in the database.
 */
export function helpRefusal(ctx: PersonContext): AppError | null {
  const refusal = checkAccess('founder_with_network', ctx.config.isNetworkEnabled, ctx.person);
  return refusal === null ? null : accessError(refusal);
}

/** The two numbers behind the two deletion dates (spec 08 P2; G5). */
export function helpTextRetention(ctx: AppContext): HelpTextRetention {
  return {
    keptDaysAfterClose: REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE,
    backupRetentionDays: ctx.config.backupRetentionDays,
  };
}

/**
 * Turns a stored reply text, or a call offer's stored optional line, into what the helper, the
 * asker or Volta staff are shown (spec 08 D1, step 5; C2; privacy rule 4).
 *
 * A stored text is the text: it is plain, nothing is encrypted and there is no key (G3; Laura 20
 * Nov, L2). Who may read it is the row rules' decision, made before this function is reached.
 *
 * - Text present: `available`.
 * - No text and a deletion date: `deleted` (the clean-up removed it 30 days after the blocker
 *   closed: spec 08 P2).
 * - No text and no deletion date: `missing`. The fact and its words are saved in one transaction,
 *   so this should not happen; it is logged by the row's id, never with a word (privacy rule 6).
 *
 * @param stored the text as stored, or null when the row holds none.
 * @param rowId the reply's or the offer's id, for the log line.
 * @param deletedAt when the clean-up removed the text, or null.
 */
export function readHelpText(
  ctx: AppContext,
  stored: string | null,
  rowId: string,
  deletedAt: Date | null,
): HelpText {
  if (stored !== null) return { kind: 'available', text: stored };
  if (deletedAt !== null) return { kind: 'deleted', deletedAt };
  ctx.logger.warn('help.text_missing', { rowId });
  return { kind: 'missing' };
}

/**
 * How a stored offer is booked: its link, its times, or both (G8; the owner's change of 27 Nov).
 * The database keeps at least one of the two (`call_offer_details_has_a_way_to_book`).
 */
export function toCallBooking(details: StoredCallOfferDetails): CallBooking {
  return { bookingUrl: details.bookingUrl, times: details.typedTimes };
}

/**
 * Says what became of a call offer's details when the reader is handed none (spec 08 P2; G7):
 *
 * - a deletion date: `deleted` (the clean-up removed them 30 days after the blocker closed, and
 *   stamped the date: migration 0012);
 * - no date: `missing`. The offer and its details are saved in one transaction, so this should
 *   not happen. It degrades as a reply with no words does (`readHelpText`): the reader is told
 *   in one plain line, and the offer's id is logged, never a word of it (privacy rule 6). One
 *   broken row must not take a whole page down.
 *
 * @param offer the offer's id, for the log line, and when its details were deleted, or null.
 */
export function readAbsentCallOfferDetails(
  ctx: AppContext,
  offer: Pick<StoredCallOffer, 'offerId' | 'detailsDeletedAt'>,
): Exclude<CallOfferContent, { readonly kind: 'available' }> {
  if (offer.detailsDeletedAt !== null)
    return { kind: 'deleted', deletedAt: offer.detailsDeletedAt };
  ctx.logger.warn('help.details_missing', { rowId: offer.offerId });
  return { kind: 'missing' };
}

/**
 * Turns a stored call offer into what it says to a reader who is shown the offer as the helper
 * sent it: the helper again (G2), and Volta staff (L2). The asker's view is built separately,
 * because it also carries the ready-written messages.
 *
 * Once the clean-up has run there are no details, only the date (spec 08 P2; G7). Details that
 * are simply not there are `missing` (`readAbsentCallOfferDetails`); nothing throws.
 */
export function toCallOfferContent(ctx: AppContext, offer: StoredCallOffer): CallOfferContent {
  if (offer.details === null) return readAbsentCallOfferDetails(ctx, offer);
  const { note, videoUrl } = offer.details;
  return {
    kind: 'available',
    booking: toCallBooking(offer.details),
    videoUrl,
    note: note === null ? null : readHelpText(ctx, note, offer.offerId, offer.detailsDeletedAt),
  };
}

/**
 * Reads the name and company of several founders, in two statements, through the OS connection
 * (`os-data.ts`: the only file that names the connection views).
 *
 * @returns the founders the OS knows, by person id. An id it does not know as a founder with a
 *   company is left out.
 */
export async function readFounderIdentities(
  sql: SqlExecutor,
  personIds: readonly string[],
): Promise<Map<string, FounderIdentity>> {
  const founders = await readFounderNames(sql, [...new Set(personIds)]);
  const companies = await readCompanyProfiles(sql, [
    ...new Set(founders.map((founder) => founder.companyId)),
  ]);
  const companyNames = new Map(companies.map((company) => [company.companyId, company.name]));

  const identities = new Map<string, FounderIdentity>();
  for (const founder of founders) {
    const companyName = companyNames.get(founder.companyId);
    if (companyName !== undefined) {
      identities.set(founder.personId, {
        personId: founder.personId,
        fullName: founder.fullName,
        companyName,
      });
    }
  }
  return identities;
}

/**
 * Pairs each stored reply or offer with the helper's name and company.
 *
 * Not in the drafts: a helper the OS no longer knows as a founder with a company is left out,
 * with a log line by id, because there is no name to show beside what they sent.
 */
export function withKnownHelper<Stored extends { readonly helperId: string }>(
  ctx: AppContext,
  stored: readonly Stored[],
  helpers: ReadonlyMap<string, FounderIdentity>,
): { readonly help: Stored; readonly helper: FounderIdentity }[] {
  return stored.flatMap((help) => {
    const helper = helpers.get(help.helperId);
    if (helper === undefined) {
      ctx.logger.warn('help.helper_unknown', { helperId: help.helperId });
      return [];
    }
    return [{ help, helper }];
  });
}

/** Everything read about the help on several blockers when only the facts may be shown. */
export interface HelpFactRows {
  readonly replies: readonly StoredHelpFact[];
  readonly callOffers: readonly StoredHelpFact[];
  readonly helpers: ReadonlyMap<string, FounderIdentity>;
}

/**
 * Reads who replied or offered a call on several blockers, and when, with each helper's name:
 * two statements for the facts and two for the names, however many blockers are given.
 *
 * Facts only (G15; B14): no query here names a text table. For a co-founder's view of one
 * blocker, and for the blockers feature's summary of several.
 */
export async function readHelpFacts(
  sql: SqlExecutor,
  blockerIds: readonly string[],
): Promise<HelpFactRows> {
  const replies = await selectReplyFacts(sql, blockerIds);
  const callOffers = await selectCallOfferFacts(sql, blockerIds);
  const helperIds = [...replies, ...callOffers].map((fact) => fact.helperId);
  return { replies, callOffers, helpers: await readFounderIdentities(sql, helperIds) };
}

/**
 * The saves that go through `refusedOrSaved`, one word per use case. A closed set, so the word
 * can go into a log line (privacy rule 6).
 */
export type HelpSaveOperation =
  | 'send_reply'
  | 'offer_call'
  | 'mark_reply_helped'
  | 'tap_talk_more'
  | 'record_booking_tap'
  | 'answer_did_you_talk'
  | 'answer_did_you_talk_from_link';

/**
 * Runs a save and turns a refusal a founder can cause into a `Result` (CONTRACTS section 5,
 * help: "Database tokens"). Anything else the database throws is a bug and rises.
 *
 * A refusal that is the database's own "not permitted" (SQLSTATE 42501) is still answered with
 * the polite `not_allowed`, and is logged as one warn line, `help.database_refused`. The service
 * checks who is asking before it writes, so on a correctly set-up database this is a request
 * made by hand or two changes racing; on a database that is still being connected it is usually
 * a missing `grant` or row rule, which would otherwise make every "Send reply" fail politely and
 * leave no trace. The line holds the operation and the code only: never a text, a name or an
 * address (privacy rule 6).
 *
 * @param operation which save this is, for the log line.
 */
export async function refusedOrSaved<T>(
  ctx: AppContext,
  operation: HelpSaveOperation,
  save: () => Promise<Result<T>>,
): Promise<Result<T>> {
  try {
    return await save();
  } catch (error) {
    const refused = helpErrorFromDatabase(error);
    if (refused === undefined) throw error;
    if (isNotPermittedError(error)) {
      ctx.logger.warn('help.database_refused', { operation, sqlState: sqlStateOf(error) });
    }
    return err(refused);
  }
}

/** One answer to "Did you and … talk?", and the rules it is saved under. */
export interface DidTalkAnswerRequest {
  readonly offerId: string;
  /** The founder answering: the offer must be on a blocker THEY posted (G15). */
  readonly askerId: string;
  readonly answer: DidTalkAnswer;
  readonly answeredAt: Date;
  /** H3: true for the no-login link, which stops acting once the blocker has closed. */
  readonly mustBeOpen: boolean;
}

/**
 * Saves an answer to "Did you and … talk?" inside an open transaction (spec 04 C23; spec 07
 * A1.9; H4). The same answer again changes nothing, so its first time is kept and the helper is
 * thanked once; a different one replaces it.
 *
 * Reasons: `call_offer_not_found`, `did_you_talk_closed` (only with `mustBeOpen`),
 * `booking_tap_needed` (the database checks it too: G9, G10).
 */
export async function saveDidTalkAnswer(
  sql: SqlExecutor,
  request: DidTalkAnswerRequest,
): Promise<Result<DidTalkAnswer>> {
  const target = await selectDidYouTalkTarget(sql, request.offerId, request.askerId);
  if (target === null) return err(helpError('call_offer_not_found'));
  if (request.mustBeOpen && !target.isBlockerOpen) return err(helpError('did_you_talk_closed'));
  if (!target.wasBookingTapped) return err(helpError('booking_tap_needed'));
  if (target.currentAnswer === request.answer) return ok(request.answer);

  const wasSaved = await updateDidTalkAnswer(
    sql,
    request.offerId,
    request.answer,
    request.answeredAt,
  );
  return wasSaved ? ok(request.answer) : err(helpError('call_offer_not_found'));
}
