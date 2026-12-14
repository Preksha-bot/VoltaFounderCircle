/**
 * Puts the dashboard's two topic sections together from what the database holds: "New topics"
 * and "Subtopic pile", each row with the blocker it came from, and the changes already made
 * under them (F14; ASSUMPTIONS D4 to D6; Laura 20 Nov, L5; Laura's main list, 30 Nov).
 *
 * Pure: plain facts and names in, the `AddedTopicsReview` out, with no database and no clock.
 * The repository reads the facts, the topics feature the main list, and the service reads the
 * names through the connection views.
 *
 * D4: which blocker a topic came from is worked out for staff here and never stored on the
 * topic, which every founder can read.
 */

import {
  isNewTopicName,
  mainListTopicNames,
  normaliseTopicName,
  type TopicGroup,
} from '@/features/topics';

import type { NameBook } from './dashboard-view';
import type { AddedTopicFact, TopicChangeFact, TopicSourceBlockerFact } from './repository';
import type {
  AddedTopicForReview,
  AddedTopicsReview,
  SubtopicPileGroup,
  TopicChange,
} from './types';

/** The names the section needs, read through the connection views. */
export interface TopicsReviewNames {
  /** The founders who posted the blockers the topics came from, and their companies. */
  readonly book: NameBook;
  /** Everyone with the staff role now. */
  readonly staffPeople: readonly { readonly personId: string; readonly fullName: string }[];
  /** What to write for a member of staff the Founder OS no longer knows. */
  readonly unknownStaffMember: string;
}

/** Lists the blockers the given topics came from: the ones whose founders need a name. */
export function sourceBlockersOf(topics: readonly AddedTopicFact[]): TopicSourceBlockerFact[] {
  return topics.flatMap((topic) => (topic.cameFrom === null ? [] : [topic.cameFrom]));
}

function toAddedTopicForReview(fact: AddedTopicFact, book: NameBook): AddedTopicForReview {
  const { cameFrom } = fact;
  return {
    topic: fact.topic,
    addedOn: fact.addedOn,
    cameFrom:
      cameFrom === null
        ? null
        : {
            blockerId: cameFrom.blockerId,
            headline: cameFrom.headline,
            asker: book.askerOf(cameFrom),
            sharingChoice: cameFrom.sharingChoice,
            postedAt: cameFrom.postedAt,
          },
    blockerCount: fact.blockerCount,
  };
}

function toTopicChange(fact: TopicChangeFact, changedByName: string): TopicChange {
  const shared = { topicId: fact.topicId, changedByName, changedAt: fact.changedAt };
  switch (fact.kind) {
    case 'renamed':
      return { kind: 'renamed', ...shared, from: fact.from, to: fact.to };
    case 'merged':
      return {
        kind: 'merged',
        ...shared,
        from: fact.from,
        intoTopicId: fact.intoTopicId,
        into: fact.into,
      };
    case 'listed':
      return { kind: 'listed', ...shared, topic: fact.topic };
  }
}

/**
 * Puts the subtopics of the pile under the topic of the main list each sits under, in the main
 * list's order of topics. Inside a topic the most used come first (`blockerCount`), then the
 * order they arrived in (oldest first).
 */
function pileGroups(
  subtopics: readonly AddedTopicForReview[],
  mainList: readonly TopicGroup[],
): SubtopicPileGroup[] {
  const byTopicName = new Map<string, AddedTopicForReview[]>();
  for (const subtopic of subtopics) {
    const key = normaliseTopicName(subtopic.topic.broadName);
    const group = byTopicName.get(key);
    if (group === undefined) byTopicName.set(key, [subtopic]);
    else group.push(subtopic);
  }
  return mainList.flatMap((group) => {
    const waiting = group.isCatchAll
      ? undefined
      : byTopicName.get(normaliseTopicName(group.broadName));
    if (waiting === undefined) return [];
    // Array.prototype.sort is stable: equal counts keep the oldest-first order of the facts.
    const mostUsedFirst = [...waiting].sort(
      (left, right) => right.blockerCount - left.blockerCount,
    );
    return [{ broadName: group.broadName, subtopics: mostUsedFirst }];
  });
}

/**
 * Builds the two topic sections (D5, D6; L5; 30 Nov).
 *
 * - A waiting row whose topic is a topic of `mainList` ("Something else" aside) goes to the
 *   subtopic pile, under that topic; every other waiting row is a new topic.
 * - New topics keep the order the facts came in: oldest first, from the repository.
 * - The changes keep the order they came in: newest first. A change made by someone who no
 *   longer has the staff role keeps its place and is given `names.unknownStaffMember` as its
 *   name.
 *
 * @param waiting the rows waiting off the main list, oldest first.
 * @param mainList the main list grouped under its topics (`topics.listTopicsGroupedByBroad`).
 */
export function buildAddedTopicsReview(
  waiting: readonly AddedTopicFact[],
  mainList: readonly TopicGroup[],
  changes: readonly TopicChangeFact[],
  names: TopicsReviewNames,
): AddedTopicsReview {
  const staffNames = new Map(names.staffPeople.map((person) => [person.personId, person.fullName]));
  const mainListNames = mainListTopicNames(mainList.flatMap((group) => group.topics));
  const entries = waiting.map((fact) => toAddedTopicForReview(fact, names.book));
  const isNew = (entry: AddedTopicForReview): boolean =>
    isNewTopicName(entry.topic.broadName, mainListNames);
  return {
    newTopics: entries.filter(isNew),
    subtopicPile: pileGroups(
      entries.filter((entry) => !isNew(entry)),
      mainList,
    ),
    changes: changes.map((change) =>
      toTopicChange(change, staffNames.get(change.changedByPersonId) ?? names.unknownStaffMember),
    ),
  };
}
