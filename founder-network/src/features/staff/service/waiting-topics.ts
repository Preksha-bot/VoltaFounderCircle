/**
 * The new topics that wait for Volta staff, as the two emails to staff list them: the daily flag
 * email (ASSUMPTIONS I2) and the weekly summary (I7). One way to tell a new topic from a
 * subtopic of the pile, and one way to find the blocker a new topic came from, so the two emails
 * cannot disagree (F14; spec 02 A4.11; Laura 20 Nov, L5; Laura's main list, 30 Nov).
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';
import { isNewTopicName, isWaitingTopic, mainListTopicNames, type Topic } from '@/features/topics';

import { selectTopicSourceHeadlines } from '../repository';
import type { StaffEmailNewTopic } from '../staff-email';

/** The rows waiting off the main list, split into new topics and the pile (30 Nov). */
export interface WaitingTopics {
  /** Waiting rows whose topic is not a topic of the main list, in the order they were given. */
  readonly newTopics: readonly Topic[];
  /** How many waiting rows are subtopics of a topic of the main list. */
  readonly subtopicsInPile: number;
}

/**
 * Splits the waiting rows of the whole topic list: a row whose topic is not a topic of the main
 * list is a new topic, any other is a subtopic of the pile. A merged topic is inactive and waits
 * for nothing (L5); a row on the main list waits for nothing either.
 *
 * @param topics every row of the topic list (`topics.listAllTopicsForJob`).
 */
export function splitWaitingTopics(topics: readonly Topic[]): WaitingTopics {
  const mainListNames = mainListTopicNames(topics);
  const waiting = topics.filter(isWaitingTopic);
  const newTopics = waiting.filter((topic) => isNewTopicName(topic.broadName, mainListNames));
  return { newTopics, subtopicsInPile: waiting.length - newTopics.length };
}

/**
 * Gives each new topic the headline of the blocker it came from: the earliest blocker posted
 * under it (L5; `docs/database.md`, section 8), or null when no blocker sits under it. One
 * statement for all of them. The headline is all that is read of the blocker: not who posted it
 * (CONTRACTS, position 20).
 *
 * @param sql a transaction opened as the service, which reads every blocker.
 */
export async function withSourceHeadlines(
  sql: SqlExecutor,
  newTopics: readonly Topic[],
): Promise<StaffEmailNewTopic[]> {
  const sourceHeadlines = new Map(
    (
      await selectTopicSourceHeadlines(
        sql,
        newTopics.map((topic) => topic.id),
      )
    ).map((source) => [source.topicId, source.headline]),
  );
  return newTopics.map((topic) => ({
    topic: { id: topic.id, broadName: topic.broadName, specificName: topic.specificName },
    cameFromHeadline: sourceHeadlines.get(topic.id) ?? null,
  }));
}
