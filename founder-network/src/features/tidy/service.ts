/**
 * The tidy step's use cases (F2; spec 05; spec 06 Part 1; spec 02 U1b).
 *
 * The tidy step runs when the founder presses "Next" on the form, the button that opens the
 * preview cards (spec 02 A5.2, A6.1; Laura 20 Nov, L1: "Submit" under the cards is the last
 * button and saves). Spec 05 A1.1 and D1 still say "presses Submit" for this moment: they were
 * written before the call, and spec 02 is the later passage.
 *
 * One press of "Next", per typed box (spec 05 D1):
 * 1. Layer 1 (`guardrails.ts`, `scrubTypedText`): emails, phone numbers, links and the names
 *    the OS holds for this founder are replaced before anything leaves (C4, C6).
 * 2. Layer 2 (`request.ts`): ONE request to `ctx.connections.ai`, holding that one blocker as
 *    marked-off text and the current topic list (C2).
 * 3. The wait ends after `ctx.config.aiTimeoutMs` (C8). No retry.
 * 4. Layer 3 (`answer-check.ts`): the answer's shape, its topic, and names coming back (C5).
 * 5. Anything that went wrong in 2 to 4 gives the fallback card (`fallback.ts`, C8), a check
 *    that threw included: one box never takes the other boxes of the press down with it.
 *
 * Rules that hold for every function in this file:
 * - Privacy rule 5 and spec 05 A1.2: NOTHING is saved. No database write, no cache of answers
 *   (spec 05 A1.5), no browser storage.
 * - Privacy rule 6 and spec 05 A3.10: blocker text and the AI's answer never go into a log line
 *   or an error message. A fallback is logged as the provider's name and which step failed.
 * - ARCHITECTURE section 4: the AI seam is never called inside a database transaction. The topic
 *   list and the known names are read first, those transactions end, then the seam is called.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import type { NewTopicProposal, Topic } from '@/features/topics';
import { collapseSpaces, listActiveTopics } from '@/features/topics';
import { appError } from '@/lib/errors';
import { errorKind } from '@/lib/logger';
import { err, ok, type Result } from '@/lib/result';

import { checkTidyAnswer, type AnswerCheck } from './answer-check';
import { NEW_TOPIC_OFFER_MESSAGES, TYPED_TOPIC_MESSAGES } from './copy';
import { buildFallbackOutcome } from './fallback';
import { buildKnownNames, scrubText, scrubTypedText, type KnownName } from './guardrails';
import { signNewTopicOffer, verifyNewTopicOffer } from './new-topic-offer';
import { selectKnownNameRecords } from './repository';
import { buildTidyRequest } from './request';
import { readNewTopicOfferInputSchema, tidyBlockersInputSchema } from './schemas';
import type {
  CheckTypedTopicNamesInput,
  ReadNewTopicOfferInput,
  TidyBlockerInput,
  TidyBlockersInput,
  TidyOutcome,
} from './types';

/** Thrown inside this file when the wait for the AI seam ran out (C8). Carries nothing. */
class TidyRequestTimedOutError extends Error {
  constructor() {
    super('The AI service did not answer in time.');
    this.name = 'TidyRequestTimedOutError';
  }
}

/** Thrown when a caller passes input it promised to have checked. Carries nothing of it. */
class TidyInputError extends Error {
  constructor() {
    super('The tidy step needs 1 to 4 texts of 1 to 2,000 characters each.');
    this.name = 'TidyInputError';
  }
}

/** What every box of one press of "Next" shares: read once, before any request is made. */
interface TidyRun {
  /** The current topic list, in its fixed order. */
  readonly topics: readonly Topic[];
  /** The names the OS holds for this founder. Never logged. */
  readonly knownNames: readonly KnownName[];
}

/** Reads what a run needs, in two short transactions as the person, before the seam is called. */
async function prepareRun(ctx: PersonContext): Promise<TidyRun> {
  const topics = await listActiveTopics(ctx);
  const records = await asPerson(ctx, (sql) => selectKnownNameRecords(sql, ctx.person));
  return { topics, knownNames: buildKnownNames(records) };
}

/**
 * C8: asks the AI seam once and stops waiting after `ctx.config.aiTimeoutMs`.
 *
 * The request's signal is aborted when the wait runs out, so an adapter can drop its own call.
 * The wait also ends for a provider that ignores the signal.
 *
 * @throws TidyRequestTimedOutError when the wait ran out; whatever the provider rejected with
 *   otherwise.
 */
async function askAiSeam(ctx: PersonContext, scrubbedText: string, run: TidyRun): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitRanOut = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TidyRequestTimedOutError());
    }, ctx.config.aiTimeoutMs);
  });
  const request = buildTidyRequest({
    scrubbedText,
    topics: run.topics,
    signal: controller.signal,
  });
  try {
    // Started inside a promise chain, so a provider that throws at once is a rejection too.
    const answer = Promise.resolve().then(() => ctx.connections.ai.complete(request));
    return await Promise.race([answer, waitRanOut]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Notes in the log that a box got the fallback card: the provider's name, and which step failed
 * as closed-set words (privacy rule 6; spec 05 A3.10). Never the text, the answer or an error's
 * message, which may quote either.
 */
function logFallback(ctx: PersonContext, fields: Readonly<Record<string, string>>): void {
  ctx.logger.warn('tidy.fallback', { provider: ctx.connections.ai.name, ...fields });
}

/**
 * Tidies one box. Never rejects for anything the AI seam does (C8): not for a slow or failing
 * request, and not for an answer that makes a check throw.
 */
async function tidyOne(ctx: PersonContext, typedText: string, run: TidyRun): Promise<TidyOutcome> {
  const scrubbed = scrubTypedText(typedText, run.knownNames);
  const fallback = (): TidyOutcome =>
    buildFallbackOutcome({ typedText, scrubbed, topics: run.topics });

  let rawAnswer: unknown;
  try {
    rawAnswer = await askAiSeam(ctx, scrubbed.text, run);
  } catch (error) {
    // Privacy rule 6: the kind of error only. Its message may quote the request.
    const step = error instanceof TidyRequestTimedOutError ? 'timed_out' : 'provider_failed';
    logFallback(ctx, { step, errorKind: errorKind(error) });
    return fallback();
  }

  let checked: AnswerCheck;
  try {
    const offeredAt = ctx.clock.now();
    checked = checkTidyAnswer({
      rawAnswer,
      typedText,
      scrubbed,
      knownNames: run.knownNames,
      topics: run.topics,
      signOffer: (proposal) =>
        signNewTopicOffer(ctx.linkSigner, ctx.person.personId, proposal, offeredAt),
    });
  } catch (error) {
    // The checks are written not to throw, so this is a bug of ours or a signer that failed. It
    // is caught all the same: a rejection here would reject the whole press of "Next" and lose
    // the cards of every other box. Privacy rule 6: the kind of error only, as its message may
    // quote the answer.
    logFallback(ctx, { step: 'answer_check_threw', errorKind: errorKind(error) });
    return fallback();
  }
  if (!checked.ok) {
    logFallback(ctx, { step: 'answer_check_failed', failedCheck: checked.failedCheck });
    return fallback();
  }
  return checked.outcome;
}

/**
 * Tidies one typed blocker into what its preview card shows.
 *
 * WHO: a founder who has the network (the caller's Server Action has checked). Nothing in the
 * app calls it today: `blockers.previewBlockers` sends every box of one press through
 * `tidyBlockers`, and this is the same step for a single box. It is kept because the contract
 * names it (CONTRACTS section 5, tidy) and it holds the rules both functions keep; the tests and
 * the dataset runs in `tests/dataset/tidy` go through it. A page never calls it directly.
 *
 * It never fails for a reason the founder causes, so it returns the outcome and not a `Result`:
 * every failure of the AI seam ends in the fallback card (C8).
 *
 * Rules:
 * - Spec 05 A3.1, C4, C6 (layer 1): before sending, replace emails, phone numbers and links by
 *   shape, and the names the OS holds for this founder (their own, their teammates', their
 *   company's: `readCompanyPeople`, `readCompanyProfile` in `src/connections/os/os-data.ts`) the
 *   "mixed" way, whole words only, with the placeholders `[name]`, `[company]`, `[email]`,
 *   `[phone]`, `[link]`. A name the mixed rule took out somewhere in the text is then taken out
 *   wherever it stands as it was typed, the first word of a sentence included
 *   (`scrubTypedText`). Product descriptions are not removed (spec 05 A3.3).
 * - Spec 05 A3.4 to A3.6, C2 (layer 2): ONE request to `ctx.connections.ai`, carrying only this
 *   blocker as marked-off text and the active topic list (`topics.listActiveTopics`: ids, names,
 *   examples, fixed order; spec 06 C8, C17). The answer shape is ours (C3) and has no topic list
 *   in it (spec 06 C8).
 * - C8: stop waiting after `ctx.config.aiTimeoutMs` (abort the request's signal). A timeout or
 *   any rejection gives the fallback. No retry.
 * - Spec 05 A3.7, C5 (layer 3): check the answer's shape; that a placed topic id is on the list
 *   (an unlisted id gives `not_sure` / `no_verdict`: spec 06 C8); that no known name and no
 *   taken-out detail is in the headline, the wording, "Would help" or a new topic's names (what
 *   is found in the text is replaced in place, in plain words such as "a colleague", so a card
 *   never shows a placeholder; a name in a new topic's name fails the check:
 *   spec 06 C14). A failed check gives the fallback (spec 05 A3.8).
 * - Spec 06 D1.3: a very short text gives `not_sure` / `too_vague` whatever the AI said.
 * - Spec 06 C13: no new topic for a vague or not-a-blocker text. Spec 06 C12: the fallback never
 *   offers a new topic.
 * - B9, spec 06 C18: `split` only when each half could be posted alone under a different topic,
 *   and each half's `ownWords` is found word for word in the typed text.
 * - C7: `tookOut` is what layer 1 replaced plus what the AI listed, repeats removed, as kinds of
 *   thing.
 * - The fallback card (C8): `ownWords` scrubbed by layer 1 as the wording, with each
 *   placeholder said in plain words ("our company", "an email address"), a headline cut from
 *   the first sentence (at most 120 characters), `not_sure` / `no_verdict` with up to three
 *   word-rule guesses, anonymity `not_checked`, no "Would help", no split, not personal.
 * - A `nothing_fits` result carries an `offerToken` made with `ctx.linkSigner`, binding this
 *   person and the proposal (see `readNewTopicOffer`).
 *
 * Uses: `network.topics`, `network.company_people`, `network.company_profiles` (reads, as the
 * person); `ctx.connections.ai`. Writes nothing.
 *
 * Never: saves or logs the text or the answer; sends another founder's blocker (spec 05 A3.5);
 * lets the AI's answer decide who sees a blocker (spec 05 A3.6).
 *
 * @throws when `input.text` is not 1 to 2,000 characters: the caller's fault, never the
 *   founder's. The error carries nothing of the text.
 */
export async function tidyBlocker(
  ctx: PersonContext,
  input: TidyBlockerInput,
): Promise<TidyOutcome> {
  const [outcome] = await tidyBlockers(ctx, { texts: [input.text] });
  if (outcome === undefined) throw new TidyInputError();
  return outcome;
}

/**
 * Tidies every new box of one press of "Next" (Laura 20 Nov, L1): the same as `tidyBlocker` for
 * each text, with the topic list and the known names read once and the requests to the AI seam
 * made at the same time, so the cards appear within about 3 seconds however many boxes there are
 * (spec 05 A2.5).
 *
 * WHO: as `tidyBlocker`. Called by `blockers.previewBlockers`.
 *
 * @returns one outcome per text, in the same order. One box falling back does not affect the
 *   others.
 * @throws when `input.texts` is not 1 to 4 texts of 1 to 2,000 characters each: the caller's
 *   fault, never the founder's. The error carries nothing of the texts.
 *
 * Rules, uses and "never": exactly those of `tidyBlocker`. One request per blocker (spec 06
 * C16): the texts are never put together in one request.
 */
export async function tidyBlockers(
  ctx: PersonContext,
  input: TidyBlockersInput,
): Promise<TidyOutcome[]> {
  const parsed = tidyBlockersInputSchema.safeParse(input);
  // The schema's own error would quote nothing of the text, but a fixed one cannot by design.
  if (!parsed.success) throw new TidyInputError();

  const run = await prepareRun(ctx);
  return Promise.all(parsed.data.texts.map((text) => tidyOne(ctx, text, run)));
}

/**
 * Checks the signed offer of a new topic that a page sent back with the final save, and returns
 * the topic it was made for.
 *
 * WHO: the founder the offer was made to. Called by `blockers.submitUpdateWithBlockers` and
 * `blockers.postBlocker` for a card whose topic is `offered_new`.
 *
 * Why it exists: nothing of a preview is stored (privacy rule 5), so the page holds the tidy
 * result between the preview and the save. A new topic is the one part of a card that every
 * other founder will see (spec 02 A4.3), and it must come from the tidy step, never typed in
 * (spec 02 A3.9) and never naming a person or a company (spec 06 C14). The signature proves
 * that: a crafted request cannot add a topic the tidy step did not offer to this founder.
 *
 * Rules:
 * - The code is checked with `ctx.linkSigner` at `ctx.clock.now()`. Its payload carries
 *   `purpose: 'new_topic_offer'`, the person's id and the proposal; the weekly email's links
 *   carry `purpose: 'email_link'` (`EmailLinkPayload` in the digest feature). So no email link
 *   can pass as an offer and no offer as an email link.
 * - It is bound to `ctx.person.personId`: another founder's offer is refused.
 * - It is valid for 7 days from the preview, long enough for a page left open (spec 08 S10).
 *
 * Reasons: `new_topic_offer_invalid` (code `invalid_input`: not ours, changed, or made for
 * someone else), `new_topic_offer_expired` (code `conflict`: the founder picks a topic from the
 * list, or goes "Back" to the form and presses "Next" again for fresh cards: Laura 20 Nov, L1).
 *
 * Uses no table. Never logs the code or the names in it.
 */
export async function readNewTopicOffer(
  ctx: PersonContext,
  input: ReadNewTopicOfferInput,
): Promise<Result<NewTopicProposal>> {
  const invalid = err(
    appError('invalid_input', 'new_topic_offer_invalid', NEW_TOPIC_OFFER_MESSAGES.invalid),
  );
  const parsed = readNewTopicOfferInputSchema.safeParse(input);
  if (!parsed.success) return invalid;

  const verified = verifyNewTopicOffer(ctx.linkSigner, parsed.data.offerToken, ctx.clock.now());
  if (!verified.ok) {
    return verified.reason === 'expired'
      ? err(appError('conflict', 'new_topic_offer_expired', NEW_TOPIC_OFFER_MESSAGES.expired))
      : invalid;
  }
  if (verified.payload.personId !== ctx.person.personId) return invalid;
  return ok(verified.payload.proposal);
}

/**
 * Checks a topic, and perhaps a subtopic, that a founder typed on a preview card (30 Nov).
 *
 * Rule (privacy rule 2; spec 06 C14, as for a new topic the AI step offers): a name every founder
 * will see holds no contact detail (an email address, a phone number, a link) and none of the
 * names the OS holds for this founder (their own, a teammate's, their company's). A typed name is
 * refused, never repaired: the founder retypes it.
 *
 * @returns the names with their spacing tidied, in the order given. Reason: `typed_topic_identifies`
 *   (`invalid_input`). Reads the OS's names as the person; never logs a name.
 */
export async function checkTypedTopicNames(
  ctx: PersonContext,
  input: CheckTypedTopicNamesInput,
): Promise<Result<readonly string[]>> {
  const records = await asPerson(ctx, (sql) => selectKnownNameRecords(sql, ctx.person));
  const knownNames = buildKnownNames(records);
  const names = input.names.map(collapseSpaces);
  if (names.some((name) => scrubText(name, knownNames).replacements.length > 0)) {
    return err(
      appError('invalid_input', 'typed_topic_identifies', TYPED_TOPIC_MESSAGES.identifies),
    );
  }
  return ok(names);
}
