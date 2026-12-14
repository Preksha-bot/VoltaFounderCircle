'use client';

/**
 * The "How can I help?" board with its search (F12; spec 03 R19 to R28; Preksha, 30 Nov: "search
 * by topic/subtopic"; 11 Dec: also by the words of the blocker itself, with related words).
 *
 * The page hands over the whole board (`getHelpBoard`); this component filters it in the browser
 * as the founder types or picks, with nothing sent (`../topic-search.ts`, `@/lib/word-search`):
 * - the box finds a card by ANY typed word that meets a word of the blocker's description, its
 *   "Would help" line, its topic, its subtopic or, on a card shared with a name, the founder's
 *   name and company; capitals and accents are ignored and related forms count ("hiring" finds
 *   "hire");
 * - "Topic" and "Subtopic" narrow to one topic or one subtopic.
 * Both groups are filtered the same way; inside a group the cards that hold more of the typed
 * words come first and the rest keep their order. A group with no match left is not shown, and
 * when neither has one a plain line says so. With nothing typed or picked the board is exactly
 * as before (spec 03 R21, R22).
 *
 * Privacy rule 2: a card shared without a name has no name or company in its data, so the search
 * cannot find it by either. The description is the wording as shared, which the same founder
 * reads on the card's own page.
 *
 * The search is not kept in the address: the board is the tab that opens by default, and it
 * opens on every card. A Client Component because it holds what is typed and picked.
 */

import { useMemo, useState, type ReactElement } from 'react';

import { searchTermsOf, searchTextOf } from '@/lib/word-search';
import { EmptyState, Stack, Text } from '@/ui';

import { boardCopy } from '../copy';
import {
  EVERY_TOPIC,
  filterSearchable,
  topicChoicesOf,
  type Searchable,
  type TopicSelection,
} from '../topic-search';
import type { HelpBoard, HelpBoardCard } from '../types';

import { BoardCardGroup } from './BoardCardGroup';
import { TopicSearchControls } from './TopicSearchControls';

/** Props of `HelpBoardSearch`. */
export interface HelpBoardSearchProps {
  /** From `getHelpBoard(ctx)`. At least one card. */
  readonly board: HelpBoard;
  /** The present instant, from `ctx.clock.now()`. */
  readonly now: Date;
}

function searchableCards(cards: readonly HelpBoardCard[]): Searchable<HelpBoardCard>[] {
  return cards.map((card) => ({
    item: card,
    topic: card.topic,
    searchText: searchTextOf(
      card.headline,
      card.wording,
      card.wouldHelp,
      card.topic.broadName,
      card.topic.specificName,
      ...(card.author.kind === 'named' ? [card.author.fullName, card.author.companyName] : []),
    ),
  }));
}

/** Renders the controls, how many cards are shown, and the board's two groups, filtered. */
export function HelpBoardSearch({ board, now }: HelpBoardSearchProps): ReactElement {
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<TopicSelection>(EVERY_TOPIC);

  const beenThere = useMemo(() => searchableCards(board.beenThere), [board.beenThere]);
  const rest = useMemo(() => searchableCards(board.rest), [board.rest]);
  const choices = useMemo(
    () => topicChoicesOf([...board.beenThere, ...board.rest].map((card) => card.topic)),
    [board],
  );

  const terms = searchTermsOf(query);
  const shownBeenThere = filterSearchable(beenThere, terms, selection);
  const shownRest = filterSearchable(rest, terms, selection);
  const total = board.beenThere.length + board.rest.length;
  const shownCount = shownBeenThere.length + shownRest.length;
  const isNarrowed = query.trim() !== '' || selection.topicName !== '';

  return (
    <Stack gap="5">
      <Stack gap="2">
        <TopicSearchControls
          searchLabel={boardCopy.boardSearchLabel}
          query={query}
          onQueryChange={setQuery}
          choices={choices}
          selection={selection}
          onSelectionChange={setSelection}
        />
        <div role="status">
          {isNarrowed && (
            <Text size="sm" tone="muted">
              {boardCopy.cardsShown(shownCount, total)}
            </Text>
          )}
        </div>
      </Stack>
      {shownCount === 0 && (
        <EmptyState title={boardCopy.boardNoneFoundTitle}>
          {boardCopy.boardNoneFoundText}
        </EmptyState>
      )}
      {shownBeenThere.length > 0 && (
        <BoardCardGroup
          label={boardCopy.beenThereGroup}
          cards={shownBeenThere}
          isBeenThere
          now={now}
        />
      )}
      {shownRest.length > 0 && (
        <BoardCardGroup
          label={boardCopy.newestFirstGroup}
          cards={shownRest}
          isBeenThere={false}
          now={now}
        />
      )}
    </Stack>
  );
}
