/**
 * The two lists behind "Change" on a preview card: the TOPIC, then the SUBTOPIC under it (spec 02
 * A3.4; spec 06 B1; ASSUMPTIONS D2, D7; Preksha 30 Nov).
 *
 * - "Topic" lists the topics (broad topics) of Laura's main list, in the list's order, and
 *   "Something else" last. "Something else" opens a box to type a topic of one's own, with an
 *   optional subtopic box under it.
 * - "Subtopic" lists the chosen topic's subtopics from the main list, the new subtopic the tidy
 *   step offered when it is under this topic (first, so the founder can go back to it: spec 02
 *   A4.9), and "Something else" last, which opens a box to type a subtopic of one's own.
 * - The card's topic is worked out from what is picked and typed (`chosenTopicOf`): nothing is
 *   finished until a subtopic is picked or a topic is typed.
 *
 * What a founder types is saved with the blocker and waits off the main list for Volta staff
 * (migration 0015). Whether it names anyone is checked on the server, at the save.
 *
 * Pure, with type-only imports: safe in a Client Component.
 */

import type { TidyTopicResult } from '@/features/tidy';
import type { Topic, TopicGroup } from '@/features/topics';
import type { SelectOption } from '@/ui';

import type { ChosenTopic } from './types';

/**
 * The value of "Something else" in both lists. It holds a colon, so it can be neither a topic's
 * id (a slug) nor a topic's value (`topic:` and a name).
 */
export const SOMETHING_ELSE_VALUE = 'else:typed';

/** The subtopic list's value of the new subtopic the tidy step offered: never a topic's id. */
export const OFFERED_TOPIC_VALUE = 'offered:new';

/** The topic list's value for a topic (broad topic) of the main list. */
export function topicValueOf(broadName: string): string {
  return `topic:${broadName}`;
}

/** What the two lists and the two boxes hold while the founder picks. */
export interface TopicPickerState {
  /** `''` (nothing picked), `topicValueOf(name)`, or `SOMETHING_ELSE_VALUE`. */
  readonly topic: string;
  /** The topic typed after "Something else". */
  readonly typedTopic: string;
  /** `''`, a subtopic's id, `OFFERED_TOPIC_VALUE`, or `SOMETHING_ELSE_VALUE`. */
  readonly subtopic: string;
  /** The subtopic typed after "Something else", or under a typed topic. */
  readonly typedSubtopic: string;
}

/** The words the lists need, handed in so that this file holds no wording. */
export interface TopicPickerWording {
  readonly somethingElse: string;
  /** Marks the offered new subtopic in the list: "Hospital tenders (new)". */
  readonly offeredSubtopic: (name: string) => string;
}

const NOTHING_PICKED: TopicPickerState = {
  topic: '',
  typedTopic: '',
  subtopic: '',
  typedSubtopic: '',
};

/** The form two names are compared in: capitals and spacing ignored (D3). */
function comparable(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The main list's topics a founder picks from: every group but "Something else". */
function pickableGroups(topicGroups: readonly TopicGroup[]): TopicGroup[] {
  return topicGroups.filter((group) => !group.isCatchAll);
}

/** The main list's group of the topic with this name, compared as the database compares it. */
function groupNamed(topicGroups: readonly TopicGroup[], name: string): TopicGroup | undefined {
  const wanted = comparable(name);
  return pickableGroups(topicGroups).find((group) => comparable(group.broadName) === wanted);
}

/** The group a topic value stands for, or undefined for `''` and "Something else". */
function groupOfValue(topicGroups: readonly TopicGroup[], value: string): TopicGroup | undefined {
  return pickableGroups(topicGroups).find((group) => topicValueOf(group.broadName) === value);
}

/** The "Topic" list: the main list's topics, then "Something else". */
export function topicOptions(
  topicGroups: readonly TopicGroup[],
  wording: TopicPickerWording,
): SelectOption[] {
  return [
    ...pickableGroups(topicGroups).map((group) => ({
      value: topicValueOf(group.broadName),
      label: group.broadName,
    })),
    { value: SOMETHING_ELSE_VALUE, label: wording.somethingElse },
  ];
}

/**
 * Spec 06 B1: on a card that was offered a new subtopic, the closest current subtopic is listed
 * first under its topic. Nothing is listed twice.
 */
function withClosestFirst(topics: readonly Topic[], closest: Topic | null): Topic[] {
  if (closest === null || !topics.some((topic) => topic.id === closest.id)) return [...topics];
  return [closest, ...topics.filter((topic) => topic.id !== closest.id)];
}

/** The new subtopic the tidy step offered, when it sits under the topic with this value. */
function offeredUnder(result: TidyTopicResult, topicValue: string): string | null {
  if (result.kind !== 'nothing_fits') return null;
  return topicValueOf(result.proposal.broadName) === topicValue
    ? result.proposal.specificName
    : null;
}

/**
 * The "Subtopic" list for the picked topic: the offered new subtopic when it is under it, the
 * topic's subtopics on the main list, then "Something else". Empty while no topic of the list is
 * picked (a typed topic has a box, not a list).
 */
export function subtopicOptions(
  result: TidyTopicResult,
  topicGroups: readonly TopicGroup[],
  topicValue: string,
  wording: TopicPickerWording,
): SelectOption[] {
  const group = groupOfValue(topicGroups, topicValue);
  if (group === undefined) return [];
  const closest = result.kind === 'nothing_fits' ? result.closestTopic : null;
  const offered = offeredUnder(result, topicValue);
  return [
    ...(offered === null
      ? []
      : [{ value: OFFERED_TOPIC_VALUE, label: wording.offeredSubtopic(offered) }]),
    ...withClosestFirst(group.topics, closest).map((topic) => ({
      value: topic.id,
      label: topic.specificName,
    })),
    { value: SOMETHING_ELSE_VALUE, label: wording.somethingElse },
  ];
}

/** The group a subtopic of the main list sits in, by its id. */
function groupOfTopicId(
  topicGroups: readonly TopicGroup[],
  topicId: string,
): TopicGroup | undefined {
  return pickableGroups(topicGroups).find((group) =>
    group.topics.some((topic) => topic.id === topicId),
  );
}

/**
 * What the lists and boxes show when they open, from the card's topic as it is now.
 *
 * A card with no topic yet opens on nothing picked; one the tidy step placed in "Something else"
 * opens on "Something else" with an empty box, because that choice now means "type it".
 */
export function pickerStateOf(
  topic: ChosenTopic | null,
  result: TidyTopicResult,
  topicGroups: readonly TopicGroup[],
): TopicPickerState {
  if (topic === null) {
    const isPlacedInSomethingElse = result.kind === 'placed' && result.topic.isCatchAll;
    return isPlacedInSomethingElse
      ? { ...NOTHING_PICKED, topic: SOMETHING_ELSE_VALUE }
      : NOTHING_PICKED;
  }
  switch (topic.kind) {
    case 'listed': {
      const group = groupOfTopicId(topicGroups, topic.topicId);
      if (group === undefined) return { ...NOTHING_PICKED, topic: SOMETHING_ELSE_VALUE };
      return { ...NOTHING_PICKED, topic: topicValueOf(group.broadName), subtopic: topic.topicId };
    }
    case 'offered_new':
      return result.kind === 'nothing_fits'
        ? {
            ...NOTHING_PICKED,
            topic: topicValueOf(result.proposal.broadName),
            subtopic: OFFERED_TOPIC_VALUE,
          }
        : NOTHING_PICKED;
    case 'typed': {
      const group = groupNamed(topicGroups, topic.topicName);
      if (group !== undefined) {
        return {
          ...NOTHING_PICKED,
          topic: topicValueOf(group.broadName),
          subtopic: SOMETHING_ELSE_VALUE,
          typedSubtopic: topic.subtopicName ?? '',
        };
      }
      return {
        ...NOTHING_PICKED,
        topic: SOMETHING_ELSE_VALUE,
        typedTopic: topic.topicName,
        typedSubtopic: topic.subtopicName ?? '',
      };
    }
  }
}

/** A typed name as it is sent: trimmed, inner spaces folded; null when nothing is typed. */
function typedName(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name === '' ? null : name;
}

/** What is chosen once a topic changes: its subtopic is picked again, typed boxes are kept. */
export function withPickedTopic(state: TopicPickerState, topicValue: string): TopicPickerState {
  return topicValue === state.topic ? state : { ...state, topic: topicValue, subtopic: '' };
}

/**
 * The card's topic for what is picked and typed, or null while it is not complete: no topic, no
 * subtopic under a topic of the list, or "Something else" with nothing typed. `setBy` of a
 * listed subtopic is worked out by the caller (`withChosenTopic` in `card-state.ts`).
 */
export function chosenTopicOf(
  state: TopicPickerState,
  result: TidyTopicResult,
  topicGroups: readonly TopicGroup[],
): ChosenTopic | null {
  if (state.topic === SOMETHING_ELSE_VALUE) {
    const topicName = typedName(state.typedTopic);
    if (topicName === null) return null;
    return { kind: 'typed', topicName, subtopicName: typedName(state.typedSubtopic) };
  }
  const group = groupOfValue(topicGroups, state.topic);
  if (group === undefined) return null;
  if (state.subtopic === OFFERED_TOPIC_VALUE) {
    return result.kind === 'nothing_fits' && offeredUnder(result, state.topic) !== null
      ? { kind: 'offered_new', offerToken: result.offerToken }
      : null;
  }
  if (state.subtopic === SOMETHING_ELSE_VALUE) {
    const subtopicName = typedName(state.typedSubtopic);
    return subtopicName === null
      ? null
      : { kind: 'typed', topicName: group.broadName, subtopicName };
  }
  const isOnTheList = group.topics.some((topic) => topic.id === state.subtopic);
  return isOnTheList ? { kind: 'listed', topicId: state.subtopic, setBy: 'founder' } : null;
}
