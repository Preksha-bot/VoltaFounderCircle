/**
 * Matching's use cases (F7; spec 06 Part 2; spec 03 A2; ASSUMPTIONS E1 to E11).
 *
 * The rule itself is `planAsksForWeek` in `./rule.ts`, a pure function. This file is what goes
 * around it: reading the facts the rule works from, saving the asks it decides on, listing them
 * for the weekly email, and recording a helper's answer.
 *
 * This feature is the ONLY writer of `network.asks`: the weekly job inserts them, and a helper's
 * answer updates one. Inserting an ask adds one to `blockers.asks_sent_count` by a trigger; that
 * count is all the asker ever sees (E11).
 *
 * No AI, no meaning score and no word score anywhere in this feature (spec 06 M7, M8).
 *
 * E14 (Preksha, 11 Dec): Volta staff can name one founder to ask about a blocker. The name
 * waits in `network.staff_ask_requests`, which this feature alone writes too: the staff side
 * (name a founder, clear the name, read it) is in `./staff-picks.ts`, and the weekly run here
 * reads the waiting names, asks the named founders and records why one could not be asked.
 *
 * E1, E4 (Laura 20 Nov, L3): two founders per blocker over the month, one at a time. Week 1: the
 * best strong match only. If that founder has not said "I can help" by the next weekly run, the
 * second is asked, now widening to partial matches. Then nobody else about that blocker that
 * calendar month. The cap per helper stays 2 asks a calendar month (E2). The numbers are
 * `MAX_NEW_ASKS_PER_BLOCKER_PER_RUN`, `MAX_ASKS_PER_BLOCKER_PER_MONTH` and
 * `MAX_ASKS_PER_HELPER_PER_MONTH` in `src/lib/limits.ts`, and nowhere else.
 */

import 'server-only';

import { asPerson, asService } from '@/app-context/database';
import type { AppContext, PersonContext } from '@/app-context/types';
import { readFounderNames } from '@/connections/os/os-data';
import type { SqlExecutor } from '@/db/types';
import { listDigestPreferencesForJob, type DigestPreferences } from '@/features/settings';
import { listAllTopicsForJob } from '@/features/topics';
import { appError, databaseRuleBroken, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { isoWeekOf } from './calendar';
import {
  ANSWER_NOT_UNDERSTOOD_MESSAGE,
  ASK_ALREADY_ANSWERED_MESSAGE,
  ASK_CLOSED_MESSAGE,
  ASK_NOT_FOUND_MESSAGE,
} from './copy';
import {
  insertAsks,
  selectAllBeenThere,
  selectAskOfHelper,
  selectBeenThereOfPeople,
  selectHelperFacts,
  selectOpenSharedBlockers,
  selectPastAsks,
  selectUnansweredAsksDue,
  selectWaitingStaffPicks,
  updateAskAnswer,
  updateStaffPicksNotSent,
  type AskDue,
  type AskToSave,
  type HelperFacts,
  type StaffPickNotSent,
  type WaitingStaffPick,
} from './repository';
import { explainMatch, groupRecordsByPerson, indexTopicsById, planAsksForWeek } from './rule';
import { answerAskInputSchema, askLinkInputSchema, asksForDigestInputSchema } from './schemas';
import type {
  AnswerAskInput,
  AskAnswer,
  AskAnswerOutcome,
  AskForDigest,
  AskLinkInput,
  AskLinkState,
  AskPlan,
  AsksForDigestInput,
  AsksRecorded,
  MatchingBeenThere,
  MatchingBlocker,
  MatchingHelper,
  PastAsk,
  StaffPick,
} from './types';

export { atlanticMonthOf, isoWeekOf } from './calendar';
export { planAsksForWeek } from './rule';

/** The database's token for "I can help" taken back (`docs/database.md`, section 9). */
const ASK_ALREADY_ANSWERED = 'ask_already_answered';

function askAlreadyAnswered(): AppError {
  return appError('conflict', ASK_ALREADY_ANSWERED, ASK_ALREADY_ANSWERED_MESSAGE);
}

function askNotFound(): AppError {
  return appError('not_found', 'ask_not_found', ASK_NOT_FOUND_MESSAGE);
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

/** What a run reads from our own tables and the OS before the rule is applied. */
interface MatchingFacts {
  readonly blockers: MatchingBlocker[];
  readonly beenThere: MatchingBeenThere[];
  /**
   * One entry per founder the OS knows who has a been-there record or is named by Volta staff
   * for a blocker (E14).
   */
  readonly possibleHelpers: readonly (HelperFacts & { readonly companyId: string })[];
  readonly pastAsks: PastAsk[];
  /** E14: the names waiting on blockers, the earliest named first. */
  readonly waitingPicks: readonly WaitingStaffPick[];
}

/** Reads everything the rule needs, in one transaction and six statements. */
async function readMatchingFacts(sql: SqlExecutor, week: string): Promise<MatchingFacts> {
  const blockers = await selectOpenSharedBlockers(sql);
  const beenThere = await selectAllBeenThere(sql);
  const waitingPicks = await selectWaitingStaffPicks(sql);
  // E14: a founder staff named needs no been-there record, so they are looked up beside the
  // founders who have one.
  const personIds = unique([
    ...beenThere.map((record) => record.personId),
    ...waitingPicks.map((pick) => pick.helperId),
  ]);
  // The company of each possible helper comes from the OS (C2). Only the id is kept: a name
  // has no place in matching (privacy rule 6).
  const founders = await readFounderNames(sql, personIds);
  const companyIdByPerson = new Map(founders.map((each) => [each.personId, each.companyId]));
  const helperFacts = await selectHelperFacts(sql, [...companyIdByPerson.keys()], week);
  const pastAsks = await selectPastAsks(
    sql,
    unique([
      ...blockers.map((blocker) => blocker.blockerId),
      ...waitingPicks.map((pick) => pick.blockerId),
    ]),
    personIds,
  );

  const possibleHelpers = helperFacts.flatMap((facts) => {
    const companyId = companyIdByPerson.get(facts.personId);
    return companyId === undefined ? [] : [{ ...facts, companyId }];
  });
  return { blockers, beenThere, possibleHelpers, pastAsks, waitingPicks };
}

/**
 * Tells, for each founder, whether the weekly email and its asks part are both switched on (spec
 * 06 M11b). No settings row means every switch is on (`docs/database.md`, section 5).
 */
function asksSwitchReader(
  preferences: readonly DigestPreferences[],
): (personId: string) => boolean {
  const switchesByPerson = new Map(preferences.map((each) => [each.personId, each.switches]));
  return (personId) => {
    const switches = switchesByPerson.get(personId);
    return switches === undefined || (switches.isDigestOn && switches.isAsksPartOn);
  };
}

/**
 * Decides who may be asked at all this week (I3; spec 06 M11b; CONTRACTS position 4): a founder
 * who has the network, has the whole email and its asks part switched on, and has not yet had
 * this week's digest (an ask saved now would never reach them).
 */
function toMatchingHelpers(
  possibleHelpers: MatchingFacts['possibleHelpers'],
  hasAsksOn: (personId: string) => boolean,
): MatchingHelper[] {
  return possibleHelpers.map((helper) => ({
    personId: helper.personId,
    companyId: helper.companyId,
    isAskable: helper.hasNetwork && hasAsksOn(helper.personId) && !helper.hadDigestThisWeek,
  }));
}

/**
 * Puts the facts of this run beside each waiting name (E14). The rule then says whether the
 * named founder can be asked and, when not, which of these facts is why. A founder the OS no
 * longer knows has no company and no facts.
 */
function toStaffPicks(
  facts: Pick<MatchingFacts, 'waitingPicks' | 'possibleHelpers'>,
  hasAsksOn: (personId: string) => boolean,
): StaffPick[] {
  const factsByPerson = new Map(facts.possibleHelpers.map((each) => [each.personId, each]));
  return facts.waitingPicks.map((pick) => {
    const helper = factsByPerson.get(pick.helperId);
    return {
      blockerId: pick.blockerId,
      helperId: pick.helperId,
      requestedAt: pick.requestedAt,
      helperCompanyId: helper?.companyId ?? null,
      hasNetwork: helper?.hasNetwork ?? false,
      hasAsksOn: hasAsksOn(pick.helperId),
      hadDigestThisWeek: helper?.hadDigestThisWeek ?? false,
    };
  });
}

/** The asks of a plan as they are saved: staff's picks first, then the automatic match. */
function asksToSave(plan: AskPlan): AskToSave[] {
  const picked = plan.staffPicks.flatMap((pick): AskToSave[] =>
    pick.kind === 'sent'
      ? [{ blockerId: pick.blockerId, helperId: pick.helperId, pickedBy: 'staff' }]
      : [],
  );
  const matched = plan.asks.map((ask): AskToSave => ({
    blockerId: ask.blockerId,
    helperId: ask.helperId,
    pickedBy: 'rule',
  }));
  return [...picked, ...matched];
}

/** The names a plan could not ask, each with why (E14). */
function picksNotSent(plan: AskPlan): StaffPickNotSent[] {
  return plan.staffPicks.flatMap((pick): StaffPickNotSent[] =>
    pick.kind === 'not_sent'
      ? [{ blockerId: pick.blockerId, helperId: pick.helperId, reason: pick.reason }]
      : [],
  );
}

/**
 * The matching half of the weekly job: reads the facts, runs `planAsksForWeek`, saves the asks.
 *
 * WHO: the weekly digest job only (`digest.runWeeklyDigest`). Runs as the service.
 *
 * Rules:
 * - E9: only blockers shared with or without a name, and open. The database refuses any other
 *   (`ask_needs_an_open_shared_blocker`).
 * - Which founders it works for: `network.person_has_network(person_id)`, never the pilot list
 *   itself. Switches: `settings.listDigestPreferencesForJob`. Already had this week's digest:
 *   a row in `network.digests_sent` for the week.
 * - I3, I4: while the off switch is set the jobs send nothing, so no ask is recorded either.
 * - `week` is `isoWeekOf(now)` and `asked_at` is `now`: never SQL `now()`. The weekly job
 *   passes the ONE moment its run started, so the asks are saved under the week the emails are
 *   sent for even when the run crosses midnight on Sunday.
 * - E1, E4 (L3): the plan holds at most one ask per blocker, and none for a blocker that already
 *   has two asks dated in the Atlantic month of the run. `pastAsks` must therefore hold every
 *   ask ever sent about the open blockers, not only this week's.
 * - All asks of one run are saved in one transaction. Safe to run twice: `asks_one_per_blocker_
 *   and_helper` is the backstop, and a second run in the same week plans nothing.
 * - A blocker that closed between the plan and the save is left out (the insert keeps only
 *   blockers that are still open and shared), so `ask_needs_an_open_shared_blocker` never fails
 *   a run.
 * - E10: when nobody can be asked, nothing else happens. Volta hears at the 30-day flag.
 * - E14 (Preksha, 11 Dec): the names Volta staff left waiting on blockers are read with the
 *   facts and handed to the rule, which serves them before the automatic match. A name that can
 *   be asked is saved as an ask marked `staff`, and the database marks the name sent in the same
 *   statement. A name that cannot be asked gets the rule's reason written on it, in the SAME
 *   transaction as the asks, and keeps waiting: nobody is asked about its blocker this week. A
 *   name staff cleared or replaced between the plan and the save is left alone, and an automatic
 *   ask for a blocker staff named someone for in that moment is not saved.
 *
 * @param now the moment of the run. Defaults to the clock, for a caller that is not part of a
 *   longer run.
 * @returns counts only (privacy rule 6). An ask picked by staff counts as any other.
 *
 * Reads: `network.blockers`, `network.topics` (through `topics.listAllTopicsForJob`),
 * `network.been_there`, `network.asks`, `network.replies`, `network.call_offers`,
 * `network.digests_sent`, `network.staff_ask_requests`, `network.company_people`. Writes:
 * `network.asks`, `network.staff_ask_requests (last_not_sent_reason, last_not_sent_at)`, and by
 * trigger its `state` and `sent_at`.
 *
 * Never: asks about an Only Volta blocker; logs a name; tells anyone who was asked.
 */
export async function recordAsksForWeek(
  ctx: AppContext,
  now: Date = ctx.clock.now(),
): Promise<AsksRecorded> {
  if (!ctx.config.isNetworkEnabled) {
    return { blockersConsidered: 0, blockersAsked: 0, asksSent: 0 };
  }
  const week = isoWeekOf(now);

  const topics = await listAllTopicsForJob(ctx);
  const facts = await asService(ctx, (sql) => readMatchingFacts(sql, week));
  const hasAsksOn = asksSwitchReader(
    await listDigestPreferencesForJob(ctx, {
      personIds: facts.possibleHelpers.map((helper) => helper.personId),
    }),
  );

  const plan = planAsksForWeek({
    now,
    blockers: facts.blockers,
    topics,
    helpers: toMatchingHelpers(facts.possibleHelpers, hasAsksOn),
    beenThere: facts.beenThere,
    pastAsks: facts.pastAsks,
    staffPicks: toStaffPicks(facts, hasAsksOn),
  });
  const toSave = asksToSave(plan);
  const notSent = picksNotSent(plan);
  const saved = await asService(ctx, async (sql) => {
    const savedAsks = await insertAsks(sql, toSave, plan.week, now);
    await updateStaffPicksNotSent(sql, notSent, now);
    return savedAsks;
  });

  const recorded: AsksRecorded = {
    blockersConsidered: facts.blockers.length,
    blockersAsked: new Set(saved.map((ask) => ask.blockerId)).size,
    asksSent: saved.length,
  };
  ctx.logger.info('matching.asks_recorded', {
    week,
    asksPlanned: toSave.length,
    staffPicksWaiting: plan.staffPicks.length,
    staffPicksNotSent: notSent.length,
    ...recorded,
  });
  return recorded;
}

/** Reads the asks due in one week's emails and the been-there records of their helpers. */
async function readAsksDue(
  sql: SqlExecutor,
  week: string,
): Promise<{ asks: AskDue[]; beenThere: MatchingBeenThere[] }> {
  const asks = await selectUnansweredAsksDue(sql, week);
  const beenThere = await selectBeenThereOfPeople(sql, unique(asks.map((ask) => ask.helperId)));
  return { asks, beenThere };
}

/**
 * Lists the asks that belong in this week's emails, each with why that helper was asked.
 *
 * WHO: the weekly digest job only. Runs as the service.
 *
 * Rules:
 * - Returns every ask of the given week that is still unanswered (`answer = 'none'`) on a blocker
 *   that is still open and shared. That includes asks saved by an earlier, cut-short run of the
 *   same week, so a catch-up run still delivers them (spec 07 A4.5).
 * - Spec 07 A4.5, E4: an unanswered ask of an EARLIER week is returned too while it has not
 *   reached its helper: they have no `network.digests_sent` row for the ask's own week or any
 *   week since (the digest removes the row of an email it could not hand over). The helper is
 *   on record as asked and is never asked about that blocker again, so the next email they get
 *   must carry it. Once any weekly email has gone to them it is not returned again: an ask is
 *   told once.
 * - `reason` is worked out from the helper's current been-there records with the same ordering
 *   as the rule (strong before partial; solved, replied, tapped).
 * - E14: an ask Volta staff picked the helper for says so (`pickedBy: 'staff'`) and has no
 *   `reason`: the email's "Why you" line then says Volta's team suggested them.
 *
 * @returns the asks grouped by helper, each helper's oldest blocker first. Ids, dates and
 *   closed-set words only: the digest adds the text (privacy rule 6).
 * @throws when `week` is not an ISO week such as `2026-W47`: a caller's bug, not a person's doing.
 *
 * Uses: `network.asks`, `network.blockers`, `network.been_there`, `network.digests_sent`,
 * `network.topics` (reads).
 */
export async function listAsksForDigest(
  ctx: AppContext,
  input: AsksForDigestInput,
): Promise<AskForDigest[]> {
  const { week } = asksForDigestInputSchema.parse(input);
  const topicsById = indexTopicsById(await listAllTopicsForJob(ctx));
  const { asks, beenThere } = await asService(ctx, (sql) => readAsksDue(sql, week));
  const recordsByPerson = groupRecordsByPerson(beenThere);

  return asks.map((ask) => ({
    askId: ask.askId,
    blockerId: ask.blockerId,
    helperId: ask.helperId,
    askedAt: ask.askedAt,
    pickedBy: ask.pickedBy,
    // E14: no record is behind an ask Volta staff picked the helper for.
    reason:
      ask.pickedBy === 'staff'
        ? null
        : explainMatch(ask.topicId, recordsByPerson.get(ask.helperId) ?? [], topicsById),
  }));
}

/**
 * Records a signed-in helper's answer to the ask they were sent about one blocker.
 *
 * WHO: a founder who has the network, about their own ask. Called by `help.sendReply` and
 * `help.offerCall` with `can_help` once the reply or offer is saved: sending help is how a helper
 * says "I can help" (CONTRACTS.md, position on "I can help").
 *
 * Rules:
 * - A helper who came from the board has no ask: that is not an error (`hadAsk: false`).
 * - `answered_at` is `ctx.clock.now()`. The same answer again keeps its first time.
 * - H4: `not_this_time` may become `can_help`. `can_help` is never taken back.
 * - Runs as the person: the row rule lets a helper change only their own ask.
 *
 * Reasons: `ask_already_answered` (code `conflict`): "Not this time" after "I can help";
 * `invalid_input` (code `invalid_input`): the blocker id or the answer is not one.
 *
 * Writes: `network.asks (answer, answered_at)`.
 */
export async function answerAsk(
  ctx: PersonContext,
  input: AnswerAskInput,
): Promise<Result<AskAnswerOutcome>> {
  const parsed = answerAskInputSchema.safeParse(input);
  if (!parsed.success) {
    return err(appError('invalid_input', 'invalid_input', ANSWER_NOT_UNDERSTOOD_MESSAGE));
  }
  const toSave = {
    blockerId: parsed.data.blockerId,
    helperId: ctx.person.personId,
    answer: parsed.data.answer,
    answeredAt: ctx.clock.now(),
  };
  let answer: AskAnswer | null;
  try {
    answer = await asPerson(ctx, (sql) => updateAskAnswer(sql, toSave));
  } catch (error) {
    if (databaseRuleBroken(error) === ASK_ALREADY_ANSWERED) return err(askAlreadyAnswered());
    throw error;
  }
  return ok(answer === null ? { hadAsk: false, answer: 'none' } : { hadAsk: true, answer });
}

/**
 * Reads the ask a "Not this time" link names, for its Confirm page. Changes nothing (spec 07
 * A1.7).
 *
 * WHO: nobody is signed in. Called only by `digest.getEmailConfirmPage`, after it verified the
 * signed link. Runs as the service.
 *
 * @returns null when there is no such ask for that helper. Nothing about the blocker beyond its
 *   id: the page shows only what the email already showed (spec 07 A1.10).
 */
export async function findAskForLink(
  ctx: AppContext,
  input: AskLinkInput,
): Promise<AskLinkState | null> {
  const parsed = askLinkInputSchema.safeParse(input);
  if (!parsed.success) return null;
  const { askId, helperId } = parsed.data;
  const ask = await asService(ctx, (sql) => selectAskOfHelper(sql, askId, helperId));
  if (ask === null) return null;
  return {
    askId: ask.askId,
    blockerId: ask.blockerId,
    answer: ask.answer,
    // H3: a closed blocker's link no longer acts. H4: "I can help" is never taken back.
    canStillAnswer: ask.isBlockerOpen && ask.answer !== 'can_help',
  };
}

/**
 * Checks the ask a link names and, when it may still be answered, saves "Not this time" on it.
 * One transaction, so the check and the save see the same ask.
 */
async function saveNotThisTime(
  sql: SqlExecutor,
  link: AskLinkInput,
  answeredAt: Date,
): Promise<Result<AskAnswerOutcome>> {
  const ask = await selectAskOfHelper(sql, link.askId, link.helperId);
  if (ask === null) return err(askNotFound());
  if (!ask.isBlockerOpen) return err(appError('conflict', 'ask_closed', ASK_CLOSED_MESSAGE));
  if (ask.answer === 'can_help') return err(askAlreadyAnswered());

  const answer = await updateAskAnswer(sql, {
    blockerId: ask.blockerId,
    helperId: link.helperId,
    answer: 'not_this_time',
    answeredAt,
  });
  return answer === null ? err(askNotFound()) : ok({ hadAsk: true, answer });
}

/**
 * Records "Not this time" from the weekly email, with no login (spec 01 E-9; spec 07 A1.3).
 *
 * WHO: nobody is signed in. Called only by `digest.confirmEmailLink`, after it verified the
 * signed link that names the helper and the ask. Runs as the service.
 *
 * Rules:
 * - The ask must belong to `helperId`.
 * - Spec 03 R15: nothing else happens. Nobody is told, and the asker never sees who passed.
 * - Spec 07 A1.9: a repeat changes nothing and is not an error.
 * - H3: once the blocker has closed the link no longer acts.
 *
 * Reasons: `ask_not_found` (code `not_found`), `ask_closed` (code `conflict`: the blocker has
 * closed), `ask_already_answered` (code `conflict`: they already said "I can help").
 *
 * Writes: `network.asks (answer, answered_at)`.
 */
export async function answerAskFromLink(
  ctx: AppContext,
  input: AskLinkInput,
): Promise<Result<AskAnswerOutcome>> {
  const parsed = askLinkInputSchema.safeParse(input);
  // An id that is not one names no ask: the same answer as an id nobody has.
  if (!parsed.success) return err(askNotFound());
  const answeredAt = ctx.clock.now();
  try {
    return await asService(ctx, (sql) => saveNotThisTime(sql, parsed.data, answeredAt));
  } catch (error) {
    // The helper said "I can help" between the check and the save: the database refuses.
    if (databaseRuleBroken(error) === ASK_ALREADY_ANSWERED) return err(askAlreadyAnswered());
    throw error;
  }
}
