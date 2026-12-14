/**
 * The topic list's use cases: reading it (spec 02 A3.4, A3.9, A4.3; spec 06 C1, C17).
 *
 * Every founder who has the network reads the same list. A founder without it gets an empty
 * list: the row rule on `network.topics` decides, not this file.
 *
 * Adding a topic is NOT here. A new topic is saved by the database inside the blocker's own
 * save, and only when the founder submits (spec 02 A4.5): the blockers feature passes the
 * accepted `NewTopicProposal` as `new_topic` to `network.post_blocker` or
 * `network.submit_update_with_blockers` (`docs/database.md`, section 7).
 *
 * Renaming or merging a topic is not here either: it is Volta staff's, in the staff feature
 * (`renameAddedTopic`, `mergeAddedTopic`; D5, D6). After a merge the merged topic is inactive,
 * so it leaves `listActiveTopics`; `findTopicsByIds` still returns it, as inactive.
 *
 * The one write is `loadStartingTopics`: the starting list, put into an empty list once before
 * launch, from the command line (`npm run launch-topics`).
 *
 * These reads cannot be refused for a reason a person causes, so they return plain values and
 * not a `Result`.
 */

import 'server-only';

import { asPerson, asService } from '@/app-context/database';
import type { AppContext, PersonContext } from '@/app-context/types';

import {
  insertStartingTopics,
  selectActiveTopics,
  selectAllTopics,
  selectTopicsByIds,
} from './repository';
import { topicIdSchema } from './schemas';
import { groupTopicsByBroad } from './topic-groups';
import type { StartingTopic, StartingTopicsLoaded, Topic, TopicGroup } from './types';

/**
 * Lists Laura's main list: the topics a blocker can be placed under, in the list's fixed order.
 *
 * This is the list sent to the AI seam (spec 06 C8, C17) and checked against its answer, and the
 * list a founder picks from. It includes "Something else". A topic or subtopic a person added is
 * not in it until Volta staff list it (30 Nov); `findTopicsByIds` still finds it.
 */
export function listActiveTopics(ctx: PersonContext): Promise<Topic[]> {
  return asPerson(ctx, selectActiveTopics);
}

/**
 * Lists the main list grouped under its topics (broad topics), for the two lists behind "Change"
 * (spec 02 A3.4; 30 Nov): the starting list's topics in their seeded order, then ones added to
 * the main list since, then "Something else" (D7).
 */
export async function listTopicsGroupedByBroad(ctx: PersonContext): Promise<TopicGroup[]> {
  return groupTopicsByBroad(await listActiveTopics(ctx));
}

/**
 * Finds one topic by its id, active or not (a posted blocker keeps a topic that was later
 * hidden; a topic staff merged into another is inactive and has no blocker left under it).
 *
 * @returns null when there is no such topic, or `topicId` is not a topic id at all. This is the
 *   check spec 06 C8 asks for: an id the AI returns must be on the current list.
 */
export async function findTopicById(ctx: PersonContext, topicId: string): Promise<Topic | null> {
  if (!topicIdSchema.safeParse(topicId).success) return null;
  const [topic] = await asPerson(ctx, (sql) => selectTopicsByIds(sql, [topicId]));
  return topic ?? null;
}

/**
 * Finds several topics by id in one statement, active or not: the topic labels of a page of
 * blockers. Ids that are not on the list are left out.
 */
export function findTopicsByIds(ctx: PersonContext, topicIds: readonly string[]): Promise<Topic[]> {
  const knownShapes = topicIds.filter((topicId) => topicIdSchema.safeParse(topicId).success);
  return asPerson(ctx, (sql) => selectTopicsByIds(sql, knownShapes));
}

/**
 * Lists every topic, active or not, for a scheduled job (matching needs each blocker's broad
 * topic; the flag email lists added topics). Runs as the service, so it works for nobody in
 * particular. A page uses `listActiveTopics` or `findTopicsByIds` instead.
 */
export function listAllTopicsForJob(ctx: AppContext): Promise<Topic[]> {
  return asService(ctx, selectAllTopics);
}

/**
 * Loads the starting topic list into `network.topics`: the one-time step that gives a new
 * database Volta's main list before the first founder posts (D1, D7; Preksha, 12 Dec 2026). Run
 * by `npm run launch-topics` (`scripts/load-starting-topics.ts`).
 *
 * WHO: nobody signed in. It runs as the service, for the person at the command line who has the
 * database's secret key. No page and no Server Action calls it.
 *
 * Rules:
 * - Every topic is added to Laura's main list at once, with origin `starting_list` and the
 *   place in the order that `planStartingTopics` gave it. The day it joined is the Atlantic
 *   day of `ctx.clock.now()`.
 * - Safe to run twice, and safe on a list founders have already added to: a topic whose id or
 *   name the list already holds is left exactly as it is and reported in `alreadyThere`.
 *   Nothing is renamed, moved or removed: those are Volta staff's, on the dashboard (D5, D6).
 * - One transaction: the whole list is added, or none of it.
 *
 * @param topics the list to load, from `planStartingTopics`.
 * @returns the ids added and the ids left alone, each in the order of the list.
 * @throws whatever the database throws. Nothing is caught: a failed load changes nothing.
 *
 * Writes: `network.topics`.
 */
export async function loadStartingTopics(
  ctx: AppContext,
  topics: readonly StartingTopic[],
): Promise<StartingTopicsLoaded> {
  const now = ctx.clock.now();
  const addedIds = new Set(await asService(ctx, (sql) => insertStartingTopics(sql, topics, now)));
  const ids = topics.map((topic) => topic.id);
  return {
    added: ids.filter((id) => addedIds.has(id)),
    alreadyThere: ids.filter((id) => !addedIds.has(id)),
  };
}
