/**
 * What Find help's search holds and works out: the words typed, the topic and subtopic picked,
 * the answers they leave, and the address kept in step with them (F13; spec 01 P-9; spec 03 R37,
 * R45; Preksha, 30 Nov and 11 Dec).
 *
 * Used by `FindHelpSearch` and by nothing else; that file says what the search finds and why it
 * runs in the browser. All of it is React state and the page's own address: nothing is put in
 * browser storage.
 *
 * The address: every change writes `?q=` and `?topic=` with `history.replaceState`, so a reload
 * or a shared link opens the same search. No request is made for it, but the words typed are in
 * the address from then on, so they reach the server when the page is next loaded.
 *
 * A hook, so it runs in Client Components only.
 */

import { useMemo, useState } from 'react';

import { searchTermsOf, searchTextOf } from '@/lib/word-search';

import { NETWORK_PATH, NETWORK_SEARCH_PARAMS } from '../network-addresses';
import {
  filterSearchable,
  selectionOf,
  topicChoicesOf,
  type Searchable,
  type TopicChoice,
  type TopicSelection,
} from '../topic-search';
import type { FindHelpAnswer, TopicRef } from '../types';

/** What `useFindHelpSearch` is given: the props of `FindHelpSearch` that the search reads. */
export interface FindHelpSearchStart {
  /** Every shared answer, newest first (`listAnswersForFindHelp`). */
  readonly answers: readonly FindHelpAnswer[];
  /** The words of the address's `?q=`, or null. */
  readonly initialQuery: string | null;
  /** The subtopic of the address's `?topic=` as the service accepted it, or null. */
  readonly initialTopic: TopicRef | null;
}

/** What `useFindHelpSearch` hands `FindHelpSearch`. */
export interface FindHelpSearchState {
  /** The words in the box, as typed. */
  readonly query: string;
  /** The topic and subtopic picked. */
  readonly selection: TopicSelection;
  /** The Topic and Subtopic lists: the topics the answers use, and the one the address named. */
  readonly choices: readonly TopicChoice[];
  /** The answers the words and the picked topic leave, the best matches first. */
  readonly shown: readonly FindHelpAnswer[];
  /** True when words are typed or a topic is picked: the count line is then shown. */
  readonly isNarrowed: boolean;
  /** Takes what the box now holds, and puts it in the address. */
  readonly changeQuery: (next: string) => void;
  /** Takes what the two lists now have picked, and puts it in the address. */
  readonly changeSelection: (next: TopicSelection) => void;
}

/**
 * Puts the search into the address without loading the page (Next.js follows the change).
 *
 * It runs on every keystroke, and a browser may refuse it: Safari throws a `SecurityError` once
 * `replaceState` was called more than 100 times in 30 seconds. The refusal is caught and nothing
 * more is done, because the address is a convenience (a reload or a shared link opens the same
 * search) and the search itself is on screen already; uncaught, it would end the keystroke's
 * update with an error. The address may then lag behind the box until the next change the
 * browser accepts, which writes the whole search again.
 */
export function keepAddressInStep(query: string, selection: TopicSelection): void {
  const params = new URLSearchParams({ [NETWORK_SEARCH_PARAMS.tab]: 'find' });
  if (query.trim() !== '') params.set(NETWORK_SEARCH_PARAMS.query, query.trim());
  if (selection.subtopicId !== '') params.set(NETWORK_SEARCH_PARAMS.topic, selection.subtopicId);
  try {
    window.history.replaceState(null, '', `${NETWORK_PATH}?${params.toString()}`);
  } catch {
    // Refused by the browser: see above. What is typed and shown is not touched.
  }
}

/** Holds Find help's search, filters the answers by it and keeps the address in step. */
export function useFindHelpSearch({
  answers,
  initialQuery,
  initialTopic,
}: FindHelpSearchStart): FindHelpSearchState {
  const [query, setQuery] = useState(initialQuery ?? '');
  const [selection, setSelection] = useState<TopicSelection>(() => selectionOf(initialTopic));

  const searchable = useMemo(
    (): Searchable<FindHelpAnswer>[] =>
      answers.map((answer) => ({
        item: answer,
        topic: answer.topic,
        searchText: searchTextOf(
          answer.whatHelped,
          answer.topic.broadName,
          answer.topic.specificName,
        ),
      })),
    [answers],
  );
  const choices = useMemo(() => {
    const topics = answers.map((answer) => answer.topic);
    return topicChoicesOf(initialTopic === null ? topics : [...topics, initialTopic]);
  }, [answers, initialTopic]);

  function changeQuery(next: string): void {
    setQuery(next);
    keepAddressInStep(next, selection);
  }

  function changeSelection(next: TopicSelection): void {
    setSelection(next);
    keepAddressInStep(query, next);
  }

  return {
    query,
    selection,
    choices,
    shown: filterSearchable(searchable, searchTermsOf(query), selection),
    isNarrowed: query.trim() !== '' || selection.topicName !== '',
    changeQuery,
    changeSelection,
  };
}
