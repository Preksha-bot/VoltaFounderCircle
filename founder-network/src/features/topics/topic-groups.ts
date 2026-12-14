/**
 * The order of the topic list as a founder sees it behind "Change" (spec 02 A3.4; D7).
 *
 * Pure, with type-only imports: safe in any layer of the feature, and in a Client Component.
 */

import { normaliseTopicName } from './topic-names';
import type { Topic, TopicGroup } from './types';

/**
 * True for "Something else", the catch-all a founder can pick from "Change" (D7). A blocker
 * under it gets no automatic asks (E7).
 */
export function isSomethingElse(topic: Pick<Topic, 'isCatchAll'>): boolean {
  return topic.isCatchAll;
}

/** Where a group sits: the starting list's broad topics, then added ones, then the catch-all. */
function groupRank(group: TopicGroup): number {
  if (group.isCatchAll) return 2;
  return group.topics.some((topic) => topic.origin === 'starting_list') ? 0 : 1;
}

/**
 * Groups topics under their broad topic, for the list behind "Change".
 *
 * Order of the groups: the starting list's broad topics first, in their seeded order (D1); then
 * broad topics added since, in the order they were added (D2); "Something else" always last
 * (D7). Inside a group the topics keep the order they were given in, so a specific topic added
 * later sits after the starting ones of its broad topic.
 *
 * @param topics topics in the list's fixed order, as the service's list functions return them.
 */
export function groupTopicsByBroad(topics: readonly Topic[]): TopicGroup[] {
  const topicsByBroadName = new Map<string, Topic[]>();
  for (const topic of topics) {
    // Compared the way the database compares names, so "Sales" and "sales " are one group.
    const key = normaliseTopicName(topic.broadName);
    const group = topicsByBroadName.get(key);
    if (group === undefined) topicsByBroadName.set(key, [topic]);
    else group.push(topic);
  }

  const groups: TopicGroup[] = [];
  for (const groupTopics of topicsByBroadName.values()) {
    const [first] = groupTopics;
    if (first === undefined) continue;
    groups.push({
      broadName: first.broadName,
      isCatchAll: groupTopics.some(isSomethingElse),
      topics: groupTopics,
    });
  }
  // Array.prototype.sort is stable, so groups of one rank keep the list's own order.
  return groups.sort((left, right) => groupRank(left) - groupRank(right));
}
