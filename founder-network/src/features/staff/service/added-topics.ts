/**
 * Topics and subtopics that wait off Laura's main list: add to the list, rename or merge, for the
 * staff role only (F14; ASSUMPTIONS D2 to D6, B12; Laura 20 Nov, L5; Laura's main list, 30 Nov,
 * migration 0015).
 *
 * What a founder types, or keeps from the AI step, is saved with the blocker and is its heading
 * at once, but waits off the main list. A NEW topic (its topic is not one of the main list) waits
 * for Laura's approval; a SUBTOPIC under a topic of the main list goes to the pile, which staff
 * review when they have time. Leaving a row as it is keeps it waiting.
 *
 * This feature is the only caller of `network.list_topic`, `network.rename_topic` and
 * `network.merge_topic`. All three are called as the person (`asPerson`): the database checks
 * the staff role again, and `service_role` cannot execute any of them. A merge is the ONE
 * sanctioned way a posted blocker's topic changes; nothing here updates a blocker itself.
 *
 * Privacy rule 6: a topic's name, a headline and a person's name never go into a log line.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import { readCompanyProfiles, readFounderNames, readStaffPeople } from '@/connections/os/os-data';
import { listTopicsGroupedByBroad } from '@/features/topics';
import {
  appError,
  databaseRuleBroken,
  isNotPermittedError,
  type AppError,
  type AppErrorCode,
} from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { staffCopy } from '../copy';
import { createNameBook } from '../dashboard-view';
import {
  listTopic,
  mergeTopic,
  renameTopic,
  selectTopicChanges,
  selectWaitingTopicsForReview,
} from '../repository';
import {
  listAddedTopicInputSchema,
  mergeAddedTopicInputSchema,
  renameAddedTopicInputSchema,
} from '../schemas';
import { buildAddedTopicsReview, sourceBlockersOf } from '../topics-review';
import type {
  AddedTopicListed,
  AddedTopicMerged,
  AddedTopicRenamed,
  AddedTopicsReview,
  ListAddedTopicInput,
  MergeAddedTopicInput,
  RenameAddedTopicInput,
} from '../types';

import { dashboardNames, staffOnly } from './shared';

/** What the sections show to anyone who is not Volta staff: nothing. */
const NOTHING_TO_REVIEW: AddedTopicsReview = { newTopics: [], subtopicPile: [], changes: [] };

const copy = staffCopy.errors;

function topicNameInvalid(): AppError {
  return appError('invalid_input', 'topic_name_invalid', copy.topicNameInvalid);
}

function topicMergeNeedsTwoTopics(): AppError {
  return appError('invalid_input', 'topic_merge_needs_two_topics', copy.topicMergeNeedsTwoTopics);
}

function topicNotFound(): AppError {
  return appError('not_found', 'topic_not_found', copy.topicNotFound);
}

/** One of the database's refusals, as this feature reports it. */
interface TopicRefusal {
  readonly code: AppErrorCode;
  readonly reason: string;
  readonly message: string;
}

/**
 * What `network.list_topic` can refuse with, by the database's token. Every one of them can come
 * from the other two functions too. `invalid_payload` (an argument missing) is a bug and is left
 * to rise.
 */
const LIST_REFUSALS: Readonly<Record<string, TopicRefusal>> = {
  staff_only: staffOnly(copy.topicsStaffOnly),
  topic_not_found: { code: 'not_found', reason: 'topic_not_found', message: copy.topicNotFound },
  topic_not_active: { code: 'conflict', reason: 'topic_not_active', message: copy.topicNotActive },
};

/** The refusals the rename and the merge can both give (`docs/database.md`, section 9). */
const SHARED_REFUSALS: Readonly<Record<string, TopicRefusal>> = {
  ...LIST_REFUSALS,
  starting_topic_is_fixed: {
    code: 'conflict',
    reason: 'starting_topic_is_fixed',
    message: copy.startingTopicIsFixed,
  },
};

const NAME_INVALID: TopicRefusal = {
  code: 'invalid_input',
  reason: 'topic_name_invalid',
  message: copy.topicNameInvalid,
};

/** What `network.rename_topic` can refuse with, by the database's token. */
const RENAME_REFUSALS: Readonly<Record<string, TopicRefusal>> = {
  ...SHARED_REFUSALS,
  topics_specific_name_is_unique: {
    code: 'conflict',
    reason: 'topic_name_taken',
    message: copy.topicNameTaken,
  },
  invalid_payload: NAME_INVALID,
  topics_broad_name_length: NAME_INVALID,
  topics_specific_name_length: NAME_INVALID,
};

/**
 * What `network.merge_topic` can refuse with, by the database's token. `invalid_payload` (an
 * argument missing) and `topic_merge_left_in_progress` are bugs and are left to rise.
 */
const MERGE_REFUSALS: Readonly<Record<string, TopicRefusal>> = {
  ...SHARED_REFUSALS,
  topic_merge_needs_two_topics: {
    code: 'invalid_input',
    reason: 'topic_merge_needs_two_topics',
    message: copy.topicMergeNeedsTwoTopics,
  },
};

/**
 * Translates what the database threw into the `AppError` the contract names.
 *
 * @returns null when the error is not one of the refusals a person can cause: the caller
 *   rethrows it.
 */
function toTopicError(
  error: unknown,
  refusals: Readonly<Record<string, TopicRefusal>>,
): AppError | null {
  // Spec 08 H6: the database refuses whatever the context said about the caller's role.
  if (isNotPermittedError(error)) return staffOnly(copy.topicsStaffOnly);
  const token = databaseRuleBroken(error);
  const refusal = token === undefined ? undefined : refusals[token];
  return refusal === undefined ? null : appError(refusal.code, refusal.reason, refusal.message);
}

/**
 * Loads the two topic sections of `/staff/dashboard`, "New topics" and "Subtopic pile", each row
 * with the blocker it came from, and the changes already made (D5, D6; L5; 30 Nov).
 *
 * WHO: Volta staff. The dashboard page calls it for the staff role, as it calls
 * `listPilotMembers`. For a coach or a founder every list is empty and the sections are not
 * shown.
 *
 * Rules:
 * - Only rows that WAIT off the main list are reviewed: origin `added`, active (a merged topic
 *   is inactive) and not listed. A row on the main list is in neither section. Keeping a row
 *   waiting needs no action.
 * - `newTopics`: waiting rows whose topic (broad name, compared as the database compares names)
 *   is not a topic of the main list ("Something else" aside). Oldest `added_on` first, then the
 *   order they were added in, then by id.
 * - `subtopicPile`: every other waiting row, under the topic of the main list it sits under, in
 *   the order of `topics.listTopicsGroupedByBroad(ctx)`. Inside a topic the most used first,
 *   then the oldest first.
 * - `cameFrom` is the earliest blocker posted under the row (`posted_at`, then `id`), read as
 *   the person with the statement of `docs/database.md`, section 8. It is worked out, never
 *   stored: every founder reads the topic list, so a topic row says nothing of who caused it
 *   (D4). After another topic was merged INTO this one, the earliest blocker now under it is
 *   shown, which may have come with the merge.
 * - `blockerCount`: every blocker under the row, open or closed.
 * - `changes`: `network.topic_changes` (`listed`, `renamed`, `merged`), newest first (the row
 *   rule shows it to staff only). The staff member's name comes from `readStaffPeople`.
 * - The list to merge into is the main list, `topics.listTopicsGroupedByBroad(ctx)`, which the
 *   page loads itself.
 * - One statement per list: no query per topic.
 *
 * Uses (reads, as the person): `network.topics` (also through the topics feature),
 * `network.blockers`, `network.topic_changes`, the connection views.
 */
export async function getAddedTopicsReview(ctx: PersonContext): Promise<AddedTopicsReview> {
  if (ctx.person.role !== 'staff') return NOTHING_TO_REVIEW;
  const mainList = await listTopicsGroupedByBroad(ctx);
  return asPerson(ctx, async (sql) => {
    const waiting = await selectWaitingTopicsForReview(sql);
    const changes = await selectTopicChanges(sql);
    const sources = sourceBlockersOf(waiting);
    const founders = await readFounderNames(sql, [
      ...new Set(sources.map((source) => source.founderId)),
    ]);
    const companies = await readCompanyProfiles(sql, [
      ...new Set(sources.map((source) => source.companyId)),
    ]);
    const staffPeople = changes.length === 0 ? [] : await readStaffPeople(sql);
    return buildAddedTopicsReview(waiting, mainList, changes, {
      book: createNameBook(dashboardNames(founders, companies)),
      staffPeople,
      unknownStaffMember: staffCopy.unknownStaffMember,
    });
  });
}

/**
 * "Add to the list": adds a waiting topic or subtopic to Laura's main list, so it is offered to
 * every founder behind "Change" and to the AI step (30 Nov; migration 0015).
 *
 * WHO: Volta staff only, not coaches. Its Server Action is built with `allow: 'staff_or_coach'`
 * and this function refuses a coach, as `renameAddedTopic` does.
 *
 * Rules:
 * - ONE call, as the person: `network.list_topic(topic_id, ctx.clock.now())`. The database checks
 *   the role again, sets `is_listed` and logs the change in `network.topic_changes` (`listed`).
 * - The row keeps its id and its names, so nothing under it moves. A new topic that joins the
 *   list makes its topic one of the main list: any other row waiting under that topic then
 *   counts as a subtopic of the pile.
 * - Safe to press twice: a repeat returns `wasListed: false` and logs nothing. A row of the
 *   starting list, and "Something else", are on the list already: also `wasListed: false`.
 * - After a save the action revalidates `/staff/dashboard`.
 *
 * Reasons: `staff_only` (code `not_allowed`; also for the database's `staff_only` and a
 * `42501`). `topic_not_found` (`not_found`; also when `topicId` is not a topic id).
 * `topic_not_active` (`conflict`): it was merged away.
 *
 * Writes (through the database function): `network.topics.is_listed`, `network.topic_changes`.
 */
export async function listAddedTopic(
  ctx: PersonContext,
  input: ListAddedTopicInput,
): Promise<Result<AddedTopicListed>> {
  if (ctx.person.role !== 'staff') return err(staffOnly(copy.topicsStaffOnly));
  const parsed = listAddedTopicInputSchema.safeParse(input);
  if (!parsed.success) return err(topicNotFound());
  const { topicId } = parsed.data;
  const now = ctx.clock.now();

  try {
    const wasListed = await asPerson(ctx, (sql) => listTopic(sql, topicId, now));
    return ok({ topicId, wasListed });
  } catch (error) {
    const refusal = toTopicError(error, LIST_REFUSALS);
    if (refusal === null) throw error;
    return err(refusal);
  }
}

/**
 * Renames a topic that was added: another broad name, another name of its own, or both (D6;
 * L5). It may be waiting or already on the main list; renaming does not change which.
 *
 * WHO: Volta staff only, not coaches. Its Server Action is built with `allow: 'staff_or_coach'`
 * and this function refuses a coach, as `setPilotMembership` does.
 *
 * Rules:
 * - ONE call, as the person: `network.rename_topic(topic_id, broad_name, specific_name,
 *   ctx.clock.now())`. The database checks the role again, tidies the names (trimmed, the broad
 *   name spelt the way a current broad topic of that name is spelt: D2), keeps the name unique
 *   (D3) and logs the change in `network.topic_changes`.
 * - The topic's id does not change, so nothing under it moves and every link to it still works.
 * - A topic of the starting list, and "Something else", cannot be renamed (DECIDED 23 Nov).
 * - Safe to press twice: a repeat returns `changed: false` and logs nothing.
 * - After a save the action revalidates `/staff/dashboard`.
 *
 * Reasons: `staff_only` (code `not_allowed`; also for the database's `staff_only` and a
 * `42501`). `topic_not_found` (`not_found`). `starting_topic_is_fixed` (`conflict`).
 * `topic_not_active` (`conflict`): it was merged away. `topic_name_taken` (`conflict`): from
 * `topics_specific_name_is_unique`. `topic_name_invalid` (`invalid_input`): a name is empty or
 * longer than 80 characters (`invalid_payload`, `topics_broad_name_length`,
 * `topics_specific_name_length`), or `topicId` is not a topic id.
 *
 * Writes (through the database function): `network.topics`, `network.topic_changes`.
 */
export async function renameAddedTopic(
  ctx: PersonContext,
  input: RenameAddedTopicInput,
): Promise<Result<AddedTopicRenamed>> {
  if (ctx.person.role !== 'staff') return err(staffOnly(copy.topicsStaffOnly));
  const parsed = renameAddedTopicInputSchema.safeParse(input);
  if (!parsed.success) return err(topicNameInvalid());
  const { topicId, broadName, specificName } = parsed.data;
  const now = ctx.clock.now();

  try {
    return ok(
      await asPerson(ctx, (sql) => renameTopic(sql, topicId, { broadName, specificName }, now)),
    );
  } catch (error) {
    const refusal = toTopicError(error, RENAME_REFUSALS);
    if (refusal === null) throw error;
    return err(refusal);
  }
}

/**
 * Merges a topic that was added into another topic on the list (D5, D6; L5).
 *
 * WHO: Volta staff only, not coaches. Its Server Action is built with `allow: 'staff_or_coach'`
 * and this function refuses a coach.
 *
 * Rules:
 * - ONE call, as the person: `network.merge_topic(topic_id, into_topic_id, ctx.clock.now())`.
 *   In one transaction the database moves the topic's blockers (open and closed) with their
 *   shared parts, its shared answers and its been-there records to the other topic, keeps one
 *   been-there record where a founder had one under both, makes the merged topic inactive, and
 *   logs the change. All or nothing.
 * - This is the ONE sanctioned way a posted blocker's topic changes (B12). Nothing else of a
 *   blocker changes: not its words, its audience, its status or its dates. This function makes
 *   no other write and never updates a blocker itself: the database refuses that from anyone.
 * - Only an added topic can be merged away; the topic merged into must be active. The form
 *   offers the main list (30 Nov): a starting-list topic, an added one staff put on the list, or
 *   "Something else". The database also takes a waiting one.
 * - A merge cannot be undone from the screen. It is one tap, as every save is; the form names
 *   both topics and says how many blockers will move.
 * - Safe to press twice: a repeat returns `wasMerged: false` and moves nothing.
 * - After a save the action revalidates `/staff/dashboard`.
 *
 * Reasons: `staff_only` (code `not_allowed`; also for the database's `staff_only` and a
 * `42501`). `topic_not_found` (`not_found`): either topic. `starting_topic_is_fixed`
 * (`conflict`). `topic_not_active` (`conflict`): either topic is off the list.
 * `topic_merge_needs_two_topics` (`invalid_input`): both ids are the same, or one is not a topic
 * id.
 *
 * Writes (through the database function): `network.blockers.topic_id`,
 * `network.shared_blockers.topic_id`, `network.shared_answers.topic_id`, `network.been_there`,
 * `network.topics`, `network.topic_changes`.
 */
export async function mergeAddedTopic(
  ctx: PersonContext,
  input: MergeAddedTopicInput,
): Promise<Result<AddedTopicMerged>> {
  if (ctx.person.role !== 'staff') return err(staffOnly(copy.topicsStaffOnly));
  const parsed = mergeAddedTopicInputSchema.safeParse(input);
  if (!parsed.success) return err(topicMergeNeedsTwoTopics());
  const { topicId, intoTopicId } = parsed.data;
  const now = ctx.clock.now();

  try {
    return ok(await asPerson(ctx, (sql) => mergeTopic(sql, topicId, intoTopicId, now)));
  } catch (error) {
    const refusal = toTopicError(error, MERGE_REFUSALS);
    if (refusal === null) throw error;
    return err(refusal);
  }
}
