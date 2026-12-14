/**
 * Searching in the browser, as the founder types: Find help's answers and the "How can I help?"
 * board (Preksha, 30 Nov: the search took too long and did not show its results right; the board
 * gets a search by topic and subtopic).
 *
 * Both tabs already hold every item they can show, so no request is made while typing: each
 * item gets its search text once, and a keystroke only compares strings. (Find help also keeps
 * its search in the address, `?q=` and `?topic=`, so those reach the server when the page is
 * next loaded: `./components/use-find-help-search.ts`.) What a typed word
 * finds is in `@/lib/word-search`, shared with the directory (Preksha, 11 Dec): an item comes up
 * when ANY typed word meets a word of it, related forms included ("pricing" finds "price"), and
 * the items that hold more of the typed words come first.
 *
 * The Topic and Subtopic lists are made from the items themselves, so they never offer a topic
 * with nothing under it, and they include a subtopic a founder added that is not yet on Laura's
 * main list (migration 0015).
 *
 * Pure, with type-only imports: safe in a Client Component.
 */

import { bestMatchesFirst, type SearchTerm, type SearchText } from '@/lib/word-search';

import type { TopicRef } from './types';

/**
 * Not in the drafts: the longest search a founder can type, in characters. The server's schema
 * cuts an address's `?q=` to the same length, so a pasted page of text is never an error.
 */
export const MAX_SEARCH_WORDS_LENGTH = 200;

/** What the Topic and Subtopic lists have picked: `''` for "all". */
export interface TopicSelection {
  /** A topic's (broad topic's) name, or `''`. */
  readonly topicName: string;
  /** A subtopic's id, or `''`. Only ever one under `topicName`. */
  readonly subtopicId: string;
}

/** Nothing picked: every topic. */
export const EVERY_TOPIC: TopicSelection = { topicName: '', subtopicId: '' };

/** The selection that shows one subtopic, with its topic picked above it. */
export function selectionOf(topic: TopicRef | null): TopicSelection {
  return topic === null ? EVERY_TOPIC : { topicName: topic.broadName, subtopicId: topic.id };
}

/** True when an item's topic is inside what is picked. */
export function matchesSelection(topic: TopicRef, selection: TopicSelection): boolean {
  if (selection.topicName !== '' && topic.broadName !== selection.topicName) return false;
  return selection.subtopicId === '' || topic.id === selection.subtopicId;
}

/** One topic of the Topic list, with the subtopics under it that the items use. */
export interface TopicChoice {
  readonly topicName: string;
  readonly subtopics: readonly { readonly id: string; readonly name: string }[];
}

/** A name order that ignores capitals and accents, the way the founder reads the list. */
const BY_NAME = new Intl.Collator('en', { sensitivity: 'base' });

/**
 * The Topic and Subtopic lists for a set of items: each topic once, its subtopics once each, both
 * in name order.
 */
export function topicChoicesOf(topics: readonly TopicRef[]): TopicChoice[] {
  const byTopic = new Map<string, Map<string, string>>();
  for (const topic of topics) {
    const subtopics = byTopic.get(topic.broadName) ?? new Map<string, string>();
    subtopics.set(topic.id, topic.specificName);
    byTopic.set(topic.broadName, subtopics);
  }
  return [...byTopic.entries()]
    .map(([topicName, subtopics]) => ({
      topicName,
      subtopics: [...subtopics.entries()]
        .map(([id, name]) => ({ id, name }))
        .sort((left, right) => BY_NAME.compare(left.name, right.name)),
    }))
    .sort((left, right) => BY_NAME.compare(left.topicName, right.topicName));
}

/** An item made ready to search: the item, its topic and its search text, worked out once. */
export interface Searchable<Item> {
  readonly item: Item;
  readonly topic: TopicRef;
  /** From `searchTextOf` (`@/lib/word-search`): everything of the item a typed word may meet. */
  readonly searchText: SearchText;
}

/**
 * The items inside the picked topic that hold at least one of the typed words (`searchTermsOf`),
 * those that hold more of them first, the rest in the order given. With nothing typed, every
 * item inside the picked topic, in the order given.
 */
export function filterSearchable<Item>(
  searchable: readonly Searchable<Item>[],
  terms: readonly SearchTerm[],
  selection: TopicSelection,
): Item[] {
  const inTopic = searchable.filter((entry) => matchesSelection(entry.topic, selection));
  return bestMatchesFirst(inTopic, (entry) => entry.searchText, terms).map((entry) => entry.item);
}
