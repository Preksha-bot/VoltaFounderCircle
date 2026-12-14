/**
 * Laura's main list: which rows wait off it, and which of those are NEW topics and which are
 * subtopics of the pile (F14; Laura's main list, 30 Nov; migration 0015).
 *
 * A row WAITS when a person added it, it is active and it is not listed. A waiting row is a NEW
 * topic when its topic (broad name) is not a topic of the main list: a founder typed it, and it
 * needs Laura's approval before it joins the list. Otherwise it is a subtopic of the PILE: it
 * sits under a topic of the main list and waits until staff have time to review the pile.
 * "Something else" is not a topic of the main list for this purpose: what a founder typed under
 * it is a new topic.
 *
 * Names are compared the way the database compares them (D3: capitals and spacing ignored).
 *
 * Pure, with type-only imports. The staff feature's flag check and review, and the matching
 * rule, all use it, so the email, the dashboard and who is asked cannot disagree about what is
 * new.
 */

import { normaliseTopicName } from './topic-names';
import type { Topic } from './types';

/** What the test needs to know about a row of the topic list. */
export type MainListTopicFacts = Pick<
  Topic,
  'broadName' | 'isActive' | 'isListed' | 'isCatchAll' | 'origin'
>;

/** True for a row that waits off the main list: added by a person, active and not listed. */
export function isWaitingTopic(topic: MainListTopicFacts): boolean {
  return topic.origin === 'added' && topic.isActive && !topic.isListed;
}

/**
 * The topics (broad names) of the main list: every active, listed row but "Something else",
 * each name in the form the database compares names in.
 *
 * @param topics the whole topic list, or the main list alone: rows that are not on the main list
 *   are skipped.
 */
export function mainListTopicNames(
  topics: readonly Pick<MainListTopicFacts, 'broadName' | 'isActive' | 'isListed' | 'isCatchAll'>[],
): Set<string> {
  return new Set(
    topics
      .filter((topic) => topic.isActive && topic.isListed && !topic.isCatchAll)
      .map((topic) => normaliseTopicName(topic.broadName)),
  );
}

/**
 * True when a waiting row's topic is not a topic of the main list: a NEW topic, for Laura's
 * approval. False: a subtopic of the pile.
 */
export function isNewTopicName(broadName: string, mainListNames: ReadonlySet<string>): boolean {
  return !mainListNames.has(normaliseTopicName(broadName));
}
