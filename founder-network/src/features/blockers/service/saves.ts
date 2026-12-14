/**
 * The saves: the monthly update's one final save, posting blockers during the month, a status at
 * any time, taking a blocker down, and Volta staff closing one (F1, F3, F11; spec 08 A3 (X6): S6
 * to S9; spec 01 B-1, B-2, B-8, B-9; ASSUMPTIONS B1, B10, B11, B18, I5).
 *
 * Every function here makes its change through ONE database function, as the person, and turns
 * a refusal by the database into the `AppError` the contract names for it (`refusedOrSaved`).
 *
 * WHAT THE FINAL SAVE TRUSTS AND WHAT IT CHECKS AGAIN
 * ==================================================
 * Nothing of a preview is stored (privacy rule 5; spec 08 S1, S4), so between the preview and the
 * final save the open page holds the tidy step's result, and the save receives it back from the
 * browser. A Server Action can be called with anything (spec 08 S11). So:
 *
 * Checked again by the server, never trusted:
 * - who is asking, their company and their access (the `action()` helper and the database);
 * - every length and closed set (the action's Zod schema, then the database's constraints);
 * - that a listed topic exists and is active;
 * - 30 Nov: that a TYPED topic or subtopic names nobody (`tidy.checkTypedTopicNames`), and that
 *   a typed subtopic sits under a topic of the main list; it is then saved like an offered one,
 *   set by the founder, and waits off the main list for Volta staff (migration 0015);
 * - that a NEW topic is exactly one the tidy step offered to this founder: only the signed offer
 *   is accepted (`tidy.readNewTopicOffer`), because a topic is the one part of a card every other
 *   founder will see (spec 02 A3.9, A4.3; spec 06 C12 to C14);
 * - the cap of 4, every required status tap, and "who helped" being a helper of that blocker.
 *
 * Trusted as sent, on purpose: the card's text (`originalText`, `headline`, `wording`,
 * `wouldHelp`, `tookOut`) and the tidy step's marks (`topicCertainty`, `anonymity`, `isPersonal`,
 * a listed topic's `setBy`). That is safe because the founder is the author of their own blocker:
 * the card is theirs to edit in full (spec 02 A6.3 to A6.6), "Use my own words" already lets them
 * post exactly what they typed, and they choose who sees it. Sending different marks can only
 * change how their own blocker is matched (a "not sure" blocker gets no asks: E7). Nothing here
 * can reach another founder's data or put a name on someone else's card.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import type { SqlExecutor } from '@/db/types';
import type { TopicRef } from '@/features/board';
import { atlanticMonthOf } from '@/features/matching';
import { sqlStateOf, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import {
  capReachedError,
  refusalFromDatabase,
  staffOnlyError,
  statusTapMissingError,
} from '../errors';
import {
  callCloseBlockerAsStaff,
  callPostBlocker,
  callSetBlockerStatus,
  callSubmitUpdateWithBlockers,
  callTakeDownBlocker,
  countOpenBlockers,
  selectOpenBlockers,
  selectSavedBlockerIdsAmong,
  selectTopicRefs,
  type OpenBlockerRecord,
  type SavedBlockerRecord,
} from '../repository';
import { toNewBlockerPayload, toStatusTapPayload } from '../save-payload';
import {
  closeBlockerAsStaffInputSchema,
  postBlockerInputSchema,
  statusTapInputSchema,
  submitUpdateInputSchema,
  takeDownBlockerInputSchema,
} from '../schemas';
import { slotsForNewBlockers } from '../slots';
import { needsStatusTap } from '../status-taps';
import type {
  BlockerClosedByStaff,
  BlockerTakenDown,
  CloseBlockerAsStaffInput,
  NewBlockerInput,
  PostBlockerInput,
  SavedBlocker,
  StatusTapInput,
  StatusTapResult,
  SubmitUpdateInput,
  TakeDownBlockerInput,
  UpdateSubmitted,
} from '../types';
import { isFinalStatus } from '../words';

import { parsedInput } from './shared';
import { resolvedTopicAt, resolveTopics } from './topics-of-save';

/** The saves `refusedOrSaved` runs, as a log line names them. */
type SaveOperation =
  | 'submit_update'
  | 'post_blocker'
  | 'set_blocker_status'
  | 'take_down_blocker'
  | 'close_blocker_as_staff';

/**
 * Runs a save and turns a refusal by the database into the `AppError` the contract names for it.
 * The save's own transaction has already rolled back when the error arrives here, so nothing is
 * half saved (spec 08 S6, S8). Anything that is not a refusal a person can cause is rethrown:
 * `action()` logs it by kind and request id, never by its text (privacy rule 6).
 *
 * A `not_allowed` refusal by the database is logged, once, before it is returned. `action()` has
 * already checked the caller's role, so the database saying "not permitted" (42501) most often
 * means a grant or a policy is missing, which is the likeliest fault while this is being
 * connected to the real database; without the line it would pass as a quiet "not available for
 * your account". The line holds closed-set words and an error code only (privacy rule 6).
 */
async function refusedOrSaved<T>(
  ctx: PersonContext,
  operation: SaveOperation,
  save: () => Promise<Result<T>>,
): Promise<Result<T>> {
  try {
    return await save();
  } catch (error) {
    const refusal = refusalFromDatabase(error);
    if (refusal === null) throw error;
    if (refusal.code === 'not_allowed') {
      ctx.logger.warn('blockers.database_refused', {
        operation,
        reason: refusal.reason,
        sqlState: sqlStateOf(error),
      });
    }
    return err(refusal);
  }
}

/**
 * Counts the cards of a save that are not saved yet. A second press sends ids that already
 * exist: the database skips them, and they must not be counted towards the cap (spec 08 S9).
 */
async function countUnsavedCards(
  sql: SqlExecutor,
  blockers: readonly NewBlockerInput[],
): Promise<number> {
  const savedIds = await selectSavedBlockerIdsAmong(
    sql,
    blockers.map((blocker) => blocker.id),
  );
  const saved = new Set(savedIds.map((id) => id.toLowerCase()));
  return blockers.filter((blocker) => !saved.has(blocker.id.toLowerCase())).length;
}

/**
 * The friendly checks before the monthly update's save: every required status tap is there
 * (spec 01 B-8), and the new cards fit under the cap once the blockers being closed in this
 * same save are counted as closed (B10; status taps are applied first).
 *
 * @returns the refusal, or null when the save may go ahead. Reads only.
 */
async function checkBeforeSubmit(
  sql: SqlExecutor,
  openBlockers: readonly OpenBlockerRecord[],
  save: Pick<SubmitUpdateInput, 'updateMonth' | 'statusTaps' | 'newBlockers'>,
): Promise<AppError | null> {
  const tappedIds = new Set(save.statusTaps.map((tap) => tap.blockerId.toLowerCase()));
  const isTapMissing = openBlockers.some(
    (blocker) =>
      needsStatusTap(blocker, save.updateMonth, atlanticMonthOf) &&
      !tappedIds.has(blocker.blockerId.toLowerCase()),
  );
  if (isTapMissing) return statusTapMissingError();

  const closingIds = new Set(
    save.statusTaps
      .filter((tap) => isFinalStatus(tap.status))
      .map((tap) => tap.blockerId.toLowerCase()),
  );
  const closingCount = openBlockers.filter((blocker) =>
    closingIds.has(blocker.blockerId.toLowerCase()),
  ).length;
  const newCount = await countUnsavedCards(sql, save.newBlockers);
  return newCount > slotsForNewBlockers(openBlockers.length, closingCount)
    ? capReachedError()
    : null;
}

/** Pairs what a save function reported with the label of the topic each blocker went under. */
function toSavedBlockers(
  records: readonly SavedBlockerRecord[],
  topics: readonly TopicRef[],
): SavedBlocker[] {
  const topicsById = new Map(topics.map((topic) => [topic.id, topic]));
  return records.map((record) => {
    const topic = topicsById.get(record.topicId);
    // The save has just written this blocker under this topic in the same transaction.
    if (topic === undefined) throw new Error('A saved blocker names a topic that is not listed.');
    return {
      blockerId: record.blockerId,
      wasNew: record.wasInserted,
      topic,
      topicWasAdded: record.topicWasAdded,
    };
  });
}

/**
 * The monthly update's ONE final save (spec 08 S6 to S9; spec 02 A5.3, D2 step 8): the status
 * taps, the new blockers with their sharing choices and any new topic, and the OS's "this update
 * is submitted", all or nothing.
 *
 * WHO: a founder who has the network. The Server Action that calls it redirects to
 * `/network?tab=help` on success (spec 03 R30, R31), except when `updateWasRecorded` is false:
 * then it returns the result, and the section says the co-founder's update was kept before
 * offering the same link.
 *
 * Rules:
 * - See "What the final save trusts and what it checks again" at the top of this file.
 * - Spec 01 B-8: every open blocker that needs a tap for this month (as in
 *   `getBlockersFormSection`) must have one in `statusTaps`.
 * - B1: every new blocker has a sharing choice. There is no default and no way round the card
 *   (spec 02 A5.11).
 * - A `listed` topic must be on the list and active. An `offered_new` topic is read from its
 *   token with `tidy.readNewTopicOffer` and sent to the database as `new_topic`; `topic_set_by`
 *   is then `ai`. C8: a card made by the fallback never carried an offer, so it cannot add one.
 * - B10: a friendly check of the cap first (status taps are applied before new blockers, so a
 *   final status frees a slot in the same save); the database's trigger is the real guard.
 * - B11, spec 01 B-9: an outcome only with a final status; "What helped?" only with `solved` or
 *   `solved_with_help`; "who helped" only with `solved_with_help` and only a helper of that
 *   blocker; sharing the line needs a line.
 * - ONE call, as the person: `network.submit_update_with_blockers(month, answers, taps, blockers,
 *   ctx.clock.now())`. Nothing else is written before or after it. Any error rolls all of it
 *   back, and the page keeps the cards (spec 08 S8).
 * - Spec 08 S9: safe to press twice. Ids come from the page; a repeat returns `wasNew: false`.
 * - D3: two founders offered the same new topic end up in one topic; the database decides.
 *
 * Reasons: `status_tap_missing` (`invalid_input`), `blocker_cap_reached` (`conflict`),
 * `topic_not_found` (`conflict`: unknown or no longer active; the founder picks another),
 * `new_topic_offer_invalid` / `new_topic_offer_expired` (from the tidy feature),
 * `blocker_not_found` (`not_found`: a tap on a blocker that is not the company's),
 * `blocker_already_closed` (`conflict`), `blockers_closed_at_not_before_posted_at` (`conflict`:
 * a final status dated before the blocker's post, after the clock was moved back),
 * `helped_by_not_a_helper` (`invalid_input`),
 * `founders_only` / `network_not_enabled` (`not_allowed`), `invalid_input` for a payload or a
 * length the database refused (`invalid_payload`, `blocker_id_taken`, the `blockers_…` and
 * `outcomes_…` constraints).
 *
 * Writes (through the database function): `network.blockers`, `blocker_status_log`, `outcomes`,
 * `topics`, and by trigger `shared_blockers`, `sharing_log`, `shared_answers`, `been_there`.
 *
 * Never: logs any of the text; saves anything when one part fails.
 */
export async function submitUpdateWithBlockers(
  ctx: PersonContext,
  input: SubmitUpdateInput,
): Promise<Result<UpdateSubmitted>> {
  const parsed = parsedInput(submitUpdateInputSchema, input);
  if (!parsed.ok) return parsed;
  const { updateMonth, updateAnswers, statusTaps, newBlockers } = parsed.value;

  const topics = await resolveTopics(ctx, newBlockers);
  if (!topics.ok) return topics;
  const resolvedTopics = topics.value;

  return refusedOrSaved(ctx, 'submit_update', () =>
    asPerson(ctx, async (sql) => {
      // Reads only, for a friendly refusal. The database checks all of it again in the save.
      const openBlockers = await selectOpenBlockers(sql, updateMonth);
      const refusal = await checkBeforeSubmit(sql, openBlockers, parsed.value);
      if (refusal !== null) return err(refusal);

      const saved = await callSubmitUpdateWithBlockers(sql, {
        updateMonth,
        updateAnswers,
        statusTaps: statusTaps.map(toStatusTapPayload),
        newBlockers: newBlockers.map((blocker, index) =>
          toNewBlockerPayload(blocker, resolvedTopicAt(resolvedTopics, index)),
        ),
        now: ctx.clock.now(),
      });
      const topicRefs = await selectTopicRefs(sql, [
        ...new Set(saved.savedBlockers.map((blocker) => blocker.topicId)),
      ]);
      return ok({
        savedBlockers: toSavedBlockers(saved.savedBlockers, topicRefs),
        statusTapsApplied: saved.statusTapsApplied,
        updateWasRecorded: saved.updateWasRecorded,
      });
    }),
  );
}

/**
 * Posts the blockers added during the month: the "Submit" under the cards of the add-a-blocker
 * page, its last button (B2), with every finished card (spec 01 B-1; spec 02 A1.3, A1.8, A2.1,
 * A4.8, A5.5; B9).
 *
 * WHO: a founder who has the network. The Server Action that calls it redirects to `/network`
 * once, on success.
 *
 * Rules:
 * - Those of `submitUpdateWithBlockers` for new blockers, with no update and no status taps.
 * - 1 to 4 cards, each with its own id. More cards than the company has free slots is refused
 *   before anything is saved (B10); the database's trigger is the real guard.
 * - ALL OR NOTHING (spec 08 S6, S8): ONE `asPerson` transaction, holding one
 *   `network.post_blocker(blocker, ctx.clock.now())` call per card, in the order given, all with
 *   the same instant. If any card is refused, the error is thrown out of the transaction so
 *   that none is saved, and the page keeps every card.
 * - Safe to press twice (spec 08 S9): a repeat returns `wasNew: false` for each card.
 *
 * @returns one `SavedBlocker` per card, in the order of `input.blockers`.
 *
 * Reasons: those of `submitUpdateWithBlockers` that concern a new blocker.
 *
 * Writes (through the database function): `network.blockers`, `topics`, and by trigger
 * `shared_blockers`, `sharing_log`.
 */
export async function postBlocker(
  ctx: PersonContext,
  input: PostBlockerInput,
): Promise<Result<SavedBlocker[]>> {
  const parsed = parsedInput(postBlockerInputSchema, input);
  if (!parsed.ok) return parsed;
  const { blockers } = parsed.value;

  const topics = await resolveTopics(ctx, blockers);
  if (!topics.ok) return topics;
  const resolvedTopics = topics.value;

  return refusedOrSaved(ctx, 'post_blocker', () =>
    asPerson(ctx, async (sql) => {
      const openCount = await countOpenBlockers(sql);
      const newCount = await countUnsavedCards(sql, blockers);
      if (newCount > slotsForNewBlockers(openCount, 0)) return err(capReachedError());

      // ONE transaction, one `network.post_blocker` call per card, as the contract sets it
      // (the database function saves one blocker). A refused card throws, so the cards before
      // it and any topic they added are rolled back with it. At most 4 cards.
      const now = ctx.clock.now();
      const saved: SavedBlockerRecord[] = [];
      for (const [index, blocker] of blockers.entries()) {
        const payload = toNewBlockerPayload(blocker, resolvedTopicAt(resolvedTopics, index));
        saved.push(await callPostBlocker(sql, payload, now));
      }
      const topicRefs = await selectTopicRefs(sql, [...new Set(saved.map((one) => one.topicId))]);
      return ok(toSavedBlockers(saved, topicRefs));
    }),
  );
}

/**
 * Gives one open blocker a status at any time: a status button on the blocker's page, then for
 * a final status the feedback card it opens (spec 01 B-2).
 *
 * WHO: a founder of the blocker's company who has the network (B14).
 *
 * Rules:
 * - "Still stuck" keeps it open (spec 01 B-7). The other three close it for good, free a slot,
 *   take it off the board, and start the 30 days after which reply text is deleted.
 * - The feedback card offers the three final statuses only; "What helped?" stays optional.
 *   "Take down" is not a status: it removes the blocker (`takeDownBlocker`; B18).
 * - The outcome rules of `submitUpdateWithBlockers` apply.
 * - ONE call, as the person: `network.set_blocker_status(tap, ctx.clock.now())`. A repeat is
 *   harmless and returns `changed: false`.
 *
 * Reasons: `blocker_not_found` (`not_found`), `blocker_already_closed` (`conflict`),
 * `blockers_closed_at_not_before_posted_at` (`conflict`: the final status would be dated before
 * the blocker's post), `helped_by_not_a_helper` (`invalid_input`), `invalid_input` (the
 * `outcomes_…` constraints).
 *
 * Writes (through the database function): `blocker_status_log`, `outcomes`, and by trigger
 * `blockers (status, closed_at)`, `shared_blockers (is_open)`, `sharing_log`, `shared_answers`,
 * `been_there`.
 */
export async function setBlockerStatus(
  ctx: PersonContext,
  input: StatusTapInput,
): Promise<Result<StatusTapResult>> {
  const parsed = parsedInput(statusTapInputSchema, input);
  if (!parsed.ok) return parsed;
  const tap = parsed.value;

  return refusedOrSaved(ctx, 'set_blocker_status', async () => {
    const changed = await asPerson(ctx, (sql) =>
      callSetBlockerStatus(sql, toStatusTapPayload(tap), ctx.clock.now()),
    );
    // The save returned, so the blocker is open after "Still stuck" and carries this final
    // status after any other tap: a repeat is only ever the same final status again.
    return ok({ changed, status: isFinalStatus(tap.status) ? tap.status : 'open' });
  });
}

/**
 * "Take down": removes one blocker from everywhere (B18, which replaces B11; I5).
 *
 * WHO: a founder of the blocker's company who has the network, for an OPEN blocker (B14: any
 * founder of the company); or Volta staff, for any blocker in any status (I5). Never a coach.
 * The database decides who may (`network.take_down_blocker`); nothing is checked here first, so
 * the founder's page and the staff screens get the same answer.
 *
 * Rules:
 * - The blocker's row is deleted, and with it its shared part on the help board, its logs, the
 *   asks about it, every reply and call offer on it with their words, its outcome and any shared
 *   answer. A founder's own "been through this" record stays. It cannot be undone, which the
 *   screen says before the press.
 * - It frees one of the company's 4 slots (B10).
 * - What stays is one row in `network.blocker_removals`: ids, dates and closed-set words, and
 *   no word of the blocker (privacy rule 6).
 * - A founder cannot take down a CLOSED blocker: it is kept as B19 says.
 * - ONE call, as the person: `network.take_down_blocker(id, ctx.clock.now())`. Safe to press
 *   twice: a repeat finds nothing and returns `removed: false`.
 * - For a founder, a blocker of another company is answered exactly like one that does not
 *   exist: `removed: false`.
 *
 * Reasons: `not_allowed` (`not_allowed`: the database refused the caller, for example a coach
 * or a founder off the pilot list), `blocker_already_closed` (`conflict`: a founder asking for
 * a closed blocker), `invalid_input` for an id that is not one, as the feature's other saves
 * answer a request that is not shaped as its schema asks.
 *
 * Writes (through the database function): `network.blockers` (delete, with every row that
 * points at it), `network.blocker_removals`.
 *
 * Never: logs or returns anything of the blocker but its id.
 */
export async function takeDownBlocker(
  ctx: PersonContext,
  input: TakeDownBlockerInput,
): Promise<Result<BlockerTakenDown>> {
  const parsed = parsedInput(takeDownBlockerInputSchema, input);
  if (!parsed.ok) return parsed;
  const { blockerId } = parsed.value;

  return refusedOrSaved(ctx, 'take_down_blocker', async () => {
    const removed = await asPerson(ctx, (sql) =>
      callTakeDownBlocker(sql, blockerId, ctx.clock.now()),
    );
    return ok({ blockerId, removed });
  });
}

/**
 * Volta staff give an open blocker a final status (I5).
 *
 * WHO: Volta staff only: never a coach, never a founder (who uses `setBlockerStatus`).
 *
 * Rules:
 * - The blocker closes the ONE way a blocker closes: the database function inserts its outcome
 *   and the trigger does the rest (off the board, a slot freed, the 30 days of reply text
 *   started). The outcome says only how it ended: no "What helped?" line and nobody named as
 *   helper, which are the founder's to give.
 * - The outcome records that staff closed it (`BlockerOutcome.closedBy`), and the founder's
 *   screens say so.
 * - Closed as solved, the founder who POSTED the blocker is the one recorded as having been
 *   through its topic, never the member of staff.
 * - ONE call, as the person: `network.close_blocker_as_staff(id, status, ctx.clock.now())`. A
 *   repeat of the same status is harmless and returns `changed: false`.
 *
 * Reasons: `staff_only` (`not_allowed`: checked here for a plain answer, and again by the
 * database, which is the real guard), `blocker_not_found` (`not_found`),
 * `blocker_already_closed` (`conflict`: it has another final status),
 * `blockers_closed_at_not_before_posted_at` (`conflict`: the clock stood later when it was
 * posted), `invalid_input`.
 *
 * Writes (through the database function): `network.outcomes`, and by trigger `blockers (status,
 * closed_at)`, `shared_blockers (is_open)`, `sharing_log`, `blocker_status_log`, `been_there`.
 */
export async function closeBlockerAsStaff(
  ctx: PersonContext,
  input: CloseBlockerAsStaffInput,
): Promise<Result<BlockerClosedByStaff>> {
  if (ctx.person.role !== 'staff') return err(staffOnlyError());
  const parsed = parsedInput(closeBlockerAsStaffInputSchema, input);
  if (!parsed.ok) return parsed;
  const { blockerId, status } = parsed.value;

  const closed = await refusedOrSaved(ctx, 'close_blocker_as_staff', async () => {
    const changed = await asPerson(ctx, (sql) =>
      callCloseBlockerAsStaff(sql, { blockerId, status, now: ctx.clock.now() }),
    );
    return ok({ blockerId, changed, status });
  });
  // The database refuses everyone without the staff role with Postgres's own "not permitted".
  if (!closed.ok && closed.error.code === 'not_allowed') return err(staffOnlyError());
  return closed;
}
