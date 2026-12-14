'use client';

/**
 * Find help's search and its answers, filtered in the browser as the founder types (F13; spec 01
 * P-9; spec 03 R37, R45; Preksha, 30 Nov).
 *
 * Until 30 Nov every search loaded the whole network page again from the server, and the form
 * was rebuilt when the answers came back, so a search felt slow and words typed meanwhile were
 * lost; it also matched whole words of the answer only. Now the page hands over every shared
 * answer once (`listAnswersForFindHelp`) and no request is made while typing:
 * - the box finds an answer by ANY typed word that meets a word of the answer, of its topic or
 *   of its subtopic, capitals and accents ignored, related forms included ("pricing" finds
 *   "price"), the answers that hold more of the typed words first (Preksha, 11 Dec;
 *   `@/lib/word-search`). The blocker an answer closed is not searched: an answer carries no
 *   blocker (`SharedAnswer`), and that blocker may have been shared with Volta only;
 * - "Topic" and "Subtopic" narrow to one topic or one subtopic;
 * - the address keeps `?q=` and `?topic=` in step with `history.replaceState`, so a reload or a
 *   shared link opens the same search, without a page load per keystroke. The words typed are
 *   therefore in the address, and they do reach the server when the page is next loaded (a
 *   reload, a link that was passed on): the page reads `?q=` to start the search with them.
 *   "See all answers on this topic" still opens with that subtopic picked (spec 03 R45).
 *
 * The search's state, its filtering and the address are in `./use-find-help-search.ts`.
 *
 * "This helped" (Preksha, 30 Nov; ASSUMPTIONS F7): each answer carries its count and whether the
 * founder's own mark is on it. What a press saved is kept here, by answer, so an answer a search
 * hides and shows again keeps its new state; pressing the button loads nothing and leaves the
 * search as it is. The order of the answers is not changed by the count.
 *
 * A Client Component because it holds what is typed and picked.
 */

import { useCallback, useState, type ReactElement } from 'react';

import { EmptyState, Stack, Text } from '@/ui';

import { boardCopy } from '../copy';
import { withSavedState, type ThisHelpedState } from '../this-helped';
import type { FindHelpAnswer, TopicRef } from '../types';

import { SharedAnswerItem } from './SharedAnswerItem';
import { TopicSearchControls } from './TopicSearchControls';
import { useFindHelpSearch } from './use-find-help-search';

/** Props of `FindHelpSearch`. */
export interface FindHelpSearchProps {
  /** Every shared answer, newest first, with its "This helped" marks (`listAnswersForFindHelp`). */
  readonly answers: readonly FindHelpAnswer[];
  /** The words of the address's `?q=`, or null. */
  readonly initialQuery: string | null;
  /** The subtopic of the address's `?topic=` as the service accepted it, or null. */
  readonly initialTopic: TopicRef | null;
  /** The present instant, from `ctx.clock.now()`: what "Shared 2 days ago" is counted from. */
  readonly now: Date;
}

/** Renders the controls, how many answers are shown, and the answers. */
export function FindHelpSearch({
  answers,
  initialQuery,
  initialTopic,
  now,
}: FindHelpSearchProps): ReactElement {
  const { query, selection, choices, shown, isNarrowed, changeQuery, changeSelection } =
    useFindHelpSearch({ answers, initialQuery, initialTopic });
  const [savedHelpful, setSavedHelpful] = useState<ReadonlyMap<string, ThisHelpedState>>(
    () => new Map(),
  );
  const keepSavedHelpful = useCallback((answerId: string, saved: ThisHelpedState): void => {
    setSavedHelpful((before) => new Map(before).set(answerId, saved));
  }, []);

  return (
    <Stack gap="4">
      <TopicSearchControls
        searchLabel={boardCopy.searchLabel}
        query={query}
        onQueryChange={changeQuery}
        choices={choices}
        selection={selection}
        onSelectionChange={changeSelection}
      />
      <div role="status">
        {isNarrowed && (
          <Text size="sm" tone="muted">
            {boardCopy.answersShown(shown.length, answers.length)}
          </Text>
        )}
      </div>
      {shown.length === 0 ? (
        <EmptyState
          title={isNarrowed ? boardCopy.answersNoneFoundTitle : boardCopy.answersEmptyTitle}
        >
          {isNarrowed ? boardCopy.answersNoneFoundText : boardCopy.answersEmptyText}
        </EmptyState>
      ) : (
        <Stack as="ul" gap="2h">
          {shown.map((answer) => (
            <SharedAnswerItem
              key={answer.answerId}
              answer={answer}
              helpful={withSavedState(answer.helpful, savedHelpful.get(answer.answerId))}
              onHelpfulSaved={keepSavedHelpful}
              now={now}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
