/**
 * Turns a founder's been-there records into the list Settings shows: one entry per topic (spec
 * 03 R4).
 *
 * The database keeps one record per founder, topic AND source, because a founder can have been
 * through a topic by several routes and matching orders helpers by their strongest one (E5). The
 * founder's own list shows a topic once.
 *
 * Pure, with a type-only import.
 */

import type { BeenThereSource, BeenThereTopic, TopicRef } from './types';

/** E5: the routes to a topic, strongest first. */
const SOURCES_STRONGEST_FIRST: readonly BeenThereSource[] = ['solved', 'replied', 'tapped'];

/** One record as stored: a topic, how the founder came to it, and when. */
export interface BeenThereRecord {
  readonly topic: TopicRef;
  readonly source: BeenThereSource;
  readonly happenedAt: Date;
}

/**
 * Groups records by topic.
 *
 * @param records the founder's records, in the order the topics are to be listed in.
 * @returns one entry per topic, in the order each topic first appears: its sources strongest
 *   first (solved, replied, tapped: E5), and `since` the earliest of its dates.
 */
export function groupBeenThereByTopic(records: readonly BeenThereRecord[]): BeenThereTopic[] {
  const recordsByTopicId = new Map<string, BeenThereRecord[]>();
  for (const record of records) {
    const sameTopic = recordsByTopicId.get(record.topic.id);
    if (sameTopic === undefined) recordsByTopicId.set(record.topic.id, [record]);
    else sameTopic.push(record);
  }

  const topics: BeenThereTopic[] = [];
  for (const topicRecords of recordsByTopicId.values()) {
    const [first] = topicRecords;
    if (first === undefined) continue;
    const held = new Set(topicRecords.map((record) => record.source));
    const earliest = Math.min(...topicRecords.map((record) => record.happenedAt.getTime()));
    topics.push({
      topic: first.topic,
      sources: SOURCES_STRONGEST_FIRST.filter((source) => held.has(source)),
      since: new Date(earliest),
    });
  }
  return topics;
}
