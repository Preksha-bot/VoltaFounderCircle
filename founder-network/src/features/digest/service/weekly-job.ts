/**
 * THE WEEKLY JOB: decides who is asked about what, then sends each founder at most one email
 * about everything that applies to them (F8; connections C5, C6; spec 01 E-1, E-2; spec 07 A3,
 * A4, D5; ASSUMPTIONS G10, H3, H5, H6, H9, I3).
 *
 * Holds `runWeeklyDigest` and the steps it is made of: reading who to write to, the claim on
 * `network.digests_sent` before an email is sent, the hand-over to the email connection, and the
 * release of a claim whose email did not go. The rules that hold for the whole digest service
 * are at the top of `./index.ts`.
 */

import 'server-only';

import { asService } from '@/app-context/database';
import type { AppContext } from '@/app-context/types';
import type { EmailMessage } from '@/connections/types';
import { recordDidYouTalkAsked } from '@/features/help';
import { isoWeekOf, recordAsksForWeek } from '@/features/matching';
import { listDigestPreferencesForJob, type DigestSwitches } from '@/features/settings';
import { databaseRuleBroken, sqlStateOf } from '@/lib/errors';
import { errorKind } from '@/lib/logger';

import {
  buildDigestContent,
  digestRecordOf,
  hasSomethingToSay,
  splitFactsByPerson,
  type DigestFacts,
  type PersonFacts,
} from '../content';
import { gatherDigestFacts } from '../digest-facts';
import { composeDigestEmail } from '../email';
import { createDigestLinks, type DigestLinks } from '../links';
import {
  claimDigest,
  releaseDigestClaim,
  selectRecipientStates,
  type DigestRecipientState,
} from '../repository';
import type { WeeklyDigestContent, WeeklyDigestCounts } from '../types';

import { ALL_PARTS_ON } from './shared';

/** What became of one founder in one run. Each is one of the counts of `WeeklyDigestCounts`. */
type RecipientOutcome = 'sent' | 'already_sent' | 'switched_off' | 'nothing_to_say' | 'failed';

/** What stays the same for every founder of one run. */
interface DigestRun {
  /** The ISO week (UTC) of the run (E3). */
  readonly week: string;
  /** `ctx.clock.now()` of the run: `sent_at`, and what the links' lifetimes count from (H3). */
  readonly now: Date;
  readonly facts: DigestFacts;
  readonly links: DigestLinks;
}

/** One founder the run has something about, with what was read about them in THIS run. */
interface DigestRecipient {
  readonly personId: string;
  readonly personFacts: PersonFacts;
  readonly state: DigestRecipientState;
  /** Spec 07 A3.11: read in this run, after the facts were gathered. */
  readonly switches: DigestSwitches;
}

const NOTHING_DONE: WeeklyDigestCounts = {
  blockersConsidered: 0,
  blockersAsked: 0,
  asksSent: 0,
  foundersConsidered: 0,
  digestsSent: 0,
  alreadySent: 0,
  switchedOff: 0,
  nothingToSay: 0,
  failed: 0,
};

/**
 * Reads, for every founder the run has a fact about, what decides whether and what they are
 * sent: the network (I3), this week's row (spec 07 A4.5), their last email, their switches.
 * Two statements for all founders, made after the facts were gathered (spec 07 A3.11).
 */
async function readRecipients(
  ctx: AppContext,
  week: string,
  factsByPerson: ReadonlyMap<string, PersonFacts>,
): Promise<DigestRecipient[]> {
  const personIds = [...factsByPerson.keys()];
  const states = await asService(ctx, (sql) => selectRecipientStates(sql, personIds, week));
  const preferences = await listDigestPreferencesForJob(ctx, { personIds });
  const switchesByPerson = new Map(preferences.map((entry) => [entry.personId, entry.switches]));

  return states.flatMap((state) => {
    const personFacts = factsByPerson.get(state.personId);
    if (personFacts === undefined) return [];
    const switches = switchesByPerson.get(state.personId) ?? ALL_PARTS_ON;
    return [{ personId: state.personId, personFacts, state, switches }];
  });
}

/**
 * One founder's email as the email connection takes it (connection C5; spec 07 D3).
 *
 * @returns null when the sender knows no address for them.
 */
async function digestMessageFor(
  ctx: AppContext,
  content: WeeklyDigestContent,
): Promise<EmailMessage | null> {
  const recipient = await ctx.connections.email.findRecipient(content.personId);
  if (recipient === null) return null;
  return {
    kind: 'weekly_digest',
    toPersonId: recipient.personId,
    toName: recipient.name,
    toAddress: recipient.address,
    fromAddress: ctx.config.emailFrom,
    ...composeDigestEmail(content),
  };
}

/**
 * Hands one founder's email to the email connection, outside any transaction (ARCHITECTURE,
 * section 4).
 *
 * Privacy rule 6: a refusal is logged as the result's closed-set word, never as the sender's own
 * `reason`. That is free text, and a real sender may fill it with its provider's words, which
 * can quote the recipient's address.
 *
 * @returns false when the sender reports a refusal. A sender that cannot be reached at all
 *   rejects, and the caller treats that the same way.
 */
async function handOver(
  ctx: AppContext,
  personId: string,
  message: EmailMessage,
): Promise<boolean> {
  const result = await ctx.connections.email.send(message);
  if (result.status === 'failed') {
    ctx.logger.warn('digest.hand_over_refused', { personId, status: result.status });
    return false;
  }
  return true;
}

/**
 * Removes the claimed row of an email that was not handed over, so the next run tries that
 * founder again (`docs/database.md`, section 10).
 *
 * It never throws. A row that cannot be removed stays, and the founder then counts as already
 * sent for the week: that is logged by the person's id and the error's kind only (privacy rule
 * 6), and the failure that led here is left to be reported as it was, not masked by this one.
 */
async function releaseClaim(ctx: AppContext, personId: string, digestId: string): Promise<void> {
  try {
    await asService(ctx, (sql) => releaseDigestClaim(sql, digestId));
  } catch (error) {
    ctx.logger.error('digest.claim_not_released', { personId, errorKind: errorKind(error) });
  }
}

/**
 * Looks the founder's address up, claims their row for the week, then sends (spec 07 D5 step 5).
 * The unique rule on `network.digests_sent` is the guard: a claim that inserts nothing means the
 * founder already has this week's email, whatever was read a moment ago.
 *
 * The address comes BEFORE the claim: a founder the sender has no address for is counted as
 * failed with no row written, so they cost no insert and no delete on every run.
 *
 * A row whose email was not handed over is removed, so the next run tries that founder again
 * (`docs/database.md`, section 10). There is one place that removes it, whether the sender
 * refused or could not be reached.
 */
async function claimAndSend(
  ctx: AppContext,
  run: DigestRun,
  content: WeeklyDigestContent,
): Promise<RecipientOutcome> {
  const message = await digestMessageFor(ctx, content);
  if (message === null) {
    ctx.logger.warn('digest.no_address', { personId: content.personId });
    return 'failed';
  }

  const digestId = await asService(ctx, (sql) =>
    claimDigest(sql, {
      personId: content.personId,
      week: run.week,
      contents: digestRecordOf(content),
      sentAt: run.now,
    }),
  );
  if (digestId === null) return 'already_sent';

  let wasHandedOver = false;
  try {
    wasHandedOver = await handOver(ctx, content.personId, message);
  } finally {
    if (!wasHandedOver) await releaseClaim(ctx, content.personId, digestId);
  }
  if (!wasHandedOver) return 'failed';

  await recordQuestionsAsked(ctx, content);
  return 'sent';
}

/**
 * G10: a "Did you and … talk?" question counts as asked only once the email that carried it was
 * handed over.
 *
 * Not in the drafts: the email has gone by now, so a failure here must not be reported as an
 * email that failed. It is logged by kind and the founder still counts as sent. The question is
 * then asked once more than G10 says, which is the harmless side to err on.
 */
async function recordQuestionsAsked(ctx: AppContext, content: WeeklyDigestContent): Promise<void> {
  const offerIds = content.didYouTalk.map((question) => question.offerId);
  if (offerIds.length === 0) return;
  try {
    await recordDidYouTalkAsked(ctx, { offerIds });
  } catch (error) {
    ctx.logger.error('digest.did_you_talk_not_counted', {
      personId: content.personId,
      errorKind: errorKind(error),
      databaseRule: databaseRuleBroken(error),
      sqlState: sqlStateOf(error),
    });
  }
}

/** Decides what one founder gets this week, and sends it (step 6 of `runWeeklyDigest`). */
async function sendToRecipient(
  ctx: AppContext,
  run: DigestRun,
  recipient: DigestRecipient,
): Promise<RecipientOutcome> {
  if (recipient.state.hasThisWeeksDigest) return 'already_sent';
  if (!recipient.state.hasNetwork || !recipient.switches.isDigestOn) return 'switched_off';

  const content = buildDigestContent({
    personId: recipient.personId,
    week: run.week,
    personFacts: recipient.personFacts,
    facts: run.facts,
    switches: recipient.switches,
    lastSentAt: recipient.state.lastSentAt,
    now: run.now,
    links: run.links,
    sender: { contactAddress: ctx.config.emailFrom, postalAddress: ctx.config.postalAddress },
  });
  if (!hasSomethingToSay(content)) return 'nothing_to_say';
  return claimAndSend(ctx, run, content);
}

/**
 * Sends to one founder without letting a failure stop the others. What went wrong is logged as
 * its kind, the database rule it broke and Postgres's error code (none of which is input), with
 * the person's id, never its message (privacy rule 6), and counted as `failed`.
 */
async function sendToRecipientSafely(
  ctx: AppContext,
  run: DigestRun,
  recipient: DigestRecipient,
): Promise<RecipientOutcome> {
  try {
    return await sendToRecipient(ctx, run, recipient);
  } catch (error) {
    ctx.logger.error('digest.recipient_failed', {
      personId: recipient.personId,
      errorKind: errorKind(error),
      databaseRule: databaseRuleBroken(error),
      sqlState: sqlStateOf(error),
    });
    return 'failed';
  }
}

function countOf(outcomes: readonly RecipientOutcome[], outcome: RecipientOutcome): number {
  return outcomes.filter((candidate) => candidate === outcome).length;
}

/**
 * THE WEEKLY JOB: decides who is asked about what, then sends each founder at most one email
 * about everything that applies to them (spec 01 E-1, E-2; spec 07 A3, A4, D5).
 *
 * WHO: the job runner only (`jobs.runJob('weekly_digest')`), which records the run. Runs as the
 * service.
 *
 * Steps, in this order:
 * 1. When the off switch is set (`ctx.config.isNetworkEnabled` is false) do nothing and return
 *    zero counts (I3). The job runner skips the job then; this is the second lock.
 * 2. `week = matching.isoWeekOf(ctx.clock.now())` (E3). Every time written is `ctx.clock.now()`.
 * 3. The matching half: `matching.recordAsksForWeek(ctx, now)`, with the same `now` (spec 07
 *    A4.1).
 * 4. Gather the facts, each from the feature that owns them:
 *    - part 2, asks: `matching.listAsksForDigest(ctx, { week })`: this week's unanswered asks,
 *      and any earlier one whose email was never handed over (spec 07 A4.5: the row of a failed
 *      hand-over is deleted below, which is how matching knows);
 *    - parts 1 and 3: `help.collectHelpDigestFacts(ctx, { since })`, with `since` 35 days before
 *      now;
 *    - part 4: `blockers.listBlockersAwaitingStatusForJob(ctx)`;
 *    - headlines: `blockers.listOwnBlockerHeadlinesForJob` for a founder's OWN blockers (parts 1
 *      and 4), `board.findSharedBlockersForJob` for someone else's (parts 2 and 3);
 *    - topic names: `topics.listAllTopicsForJob`; helpers' first names: `readFounderNames`
 *      (`src/connections/os/os-data.ts`) and `firstName` (`src/lib/format.ts`).
 * 5. The founders to write to are the people those facts name: the asker for parts 1 and 4 (the
 *    founder who posted the blocker, never a co-founder: G15), the helper for parts 2 and 3.
 * 6. For each of them, one at a time, a failure for one never stopping the others:
 *    - spec 07 A4.4, A4.5: skip a founder who already has a `digests_sent` row for `week`
 *      (`alreadySent`). So a second run sends nothing, and a run that was cut short is finished
 *      by the next one;
 *    - I3: skip a founder for whom `network.person_has_network(person)` is false, and one whose
 *      whole-email switch is off (`switchedOff`). Spec 07 A3.11: the switches are read in THIS
 *      run, after step 4, with `settings.listDigestPreferencesForJob`; they are never kept from
 *      an earlier run;
 *    - build the `WeeklyDigestContent`. A switched-off part is left empty: the replies part
 *      covers `helpReceived` and `didYouTalk`, the asks part `asks`, the thanks part `thanks` and
 *      `askersRevealed`, the status part `awaitingStatus`. In parts 1 and 3 only what happened
 *      after the founder's last weekly email counts (their newest `digests_sent.sent_at`), never
 *      anything older than 35 days, and nothing dated after this run began (it is told next
 *      week, once, instead of now and again then);
 *    - spec 01 E-1, H9: with nothing left to say, send nothing and write NO row
 *      (`nothingToSay`);
 *    - ask the email connection for the address (`ctx.connections.email.findRecipient`) and
 *      build the `EmailMessage` (kind `weekly_digest`, from `ctx.config.emailFrom`). With no
 *      address, count `failed` and write NO row;
 *    - CLAIM BEFORE SENDING: insert the `digests_sent` row (`on conflict do nothing`; `contents`
 *      holds ids and counts only). No row inserted means another run has this founder: skip;
 *    - hand the email over with `ctx.connections.email.send`, outside any transaction;
 *    - if the hand-over fails or it rejects: DELETE the claimed row, so the next run tries
 *      again, and count `failed` (`docs/database.md`, section 10);
 *    - only after a hand-over that succeeded: `help.recordDidYouTalkAsked` for the questions
 *      that email carried (G10).
 * 7. When any hand-over failed, one warn line, `digest.run_finished`, with the week and the
 *    counts. The job runner records a run in which hand-overs failed and no email went out as
 *    `failed` (`jobs/service.ts`), so the daily flag check tells Volta staff.
 *
 * What every email carries (H5, H6; spec 07 A3.8 to A3.10, D2):
 * - every item links to the exact page it is about, as `ctx.config.appBaseUrl` plus the address
 *   in CONTRACTS.md; a page behind sign-in sends a signed-out founder to sign in and back
 *   (spec 07 A1.1, A1.5; H7);
 * - the three no-login links are `/email/<action>/<token>`, each token an `EmailLinkPayload`
 *   signed with `ctx.linkSigner`: answer links for 14 days, the stop link for 90 (H3;
 *   `src/lib/limits.ts`);
 * - the footer: "Stop these emails", "Choose what's in this email", the sender and the postal
 *   address line. No promotional line (spec 07 A3.9);
 * - the two one-click unsubscribe headers, `List-Unsubscribe` pointing at
 *   `/email/stop/<token>/one-click` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`;
 * - a subject and a body that never hold a reply's words, and never the name or company of a
 *   founder who shared without one.
 *
 * @returns counts only (privacy rule 6).
 *
 * Reads: `network.digests_sent`, and through other features everything listed in step 4.
 * Writes: `network.digests_sent` (insert, and delete of a row whose hand-over failed).
 *
 * Never: sends a second email to a founder for one week; sends to a co-founder, a coach or
 * staff; logs a name, an address or a headline; puts a tracking parameter on a link (spec 07
 * A1.12).
 */
export async function runWeeklyDigest(ctx: AppContext): Promise<WeeklyDigestCounts> {
  if (!ctx.config.isNetworkEnabled) return NOTHING_DONE;

  const now = ctx.clock.now();
  const week = isoWeekOf(now);
  // The run's one moment goes to the matching half too, so the asks are saved under the week
  // the emails are sent for even when the run crosses midnight on Sunday.
  const asksRecorded = await recordAsksForWeek(ctx, now);

  const facts = await gatherDigestFacts(ctx, { week, now });
  const run: DigestRun = { week, now, facts, links: createDigestLinks(ctx, now) };
  const recipients = await readRecipients(ctx, week, splitFactsByPerson(facts));

  const outcomes: RecipientOutcome[] = [];
  // One founder at a time, on purpose: each claim is settled (sent, or released) before the
  // next begins, so a run that is cut short leaves at most one claimed row without its email.
  for (const recipient of recipients) {
    outcomes.push(await sendToRecipientSafely(ctx, run, recipient));
  }

  const counts: WeeklyDigestCounts = {
    blockersConsidered: asksRecorded.blockersConsidered,
    blockersAsked: asksRecorded.blockersAsked,
    asksSent: asksRecorded.asksSent,
    foundersConsidered: recipients.length,
    digestsSent: countOf(outcomes, 'sent'),
    alreadySent: countOf(outcomes, 'already_sent'),
    switchedOff: countOf(outcomes, 'switched_off'),
    nothingToSay: countOf(outcomes, 'nothing_to_say'),
    failed: countOf(outcomes, 'failed'),
  };
  if (counts.failed > 0) ctx.logger.warn('digest.run_finished', { week, ...counts });
  return counts;
}
