/**
 * The "How can I help?" tab of the network page: other founders' shared blockers, in two groups
 * (F12; spec 03 R19 to R28, B2; ASSUMPTIONS F1).
 *
 * WHERE IT GOES: `src/app/(os)/network/page.tsx`, under the tabs, when `?tab=help` (or no tab)
 * is open. The page passes the board it loaded with `getHelpBoard(ctx)` and the present instant.
 *
 * WHAT IT RENDERS: the search (30 Nov and 11 Dec, `HelpBoardSearch`), then the "You've
 * been there" group when it has cards, then every other card under "Newest first". Both groups
 * arrive already ordered (newest day first, then by id). There is no group for blockers without
 * a reply and no sort control (R22, R27).
 *
 * A Server Component; the search is the Client Component it renders.
 */

import type { ReactElement } from 'react';

import { EmptyState } from '@/ui';

import { boardCopy } from '../copy';
import type { HelpBoard } from '../types';

import { HelpBoardSearch } from './HelpBoardSearch';

/** Props of `HelpBoardPanel`. */
export interface HelpBoardPanelProps {
  /** From `getHelpBoard(ctx)`. */
  readonly board: HelpBoard;
  /** The present instant, from `ctx.clock.now()`: what "Shared 2 days ago" is counted from. */
  readonly now: Date;
}

/**
 * Renders the board.
 *
 * Spec 03 R21: with an empty top group (always so at launch) the "You've been there" label is
 * not shown and the list is by date alone. With no card at all (no other founder has an open
 * shared blocker), one plain line says so.
 */
export function HelpBoardPanel({ board, now }: HelpBoardPanelProps): ReactElement {
  const hasCards = board.beenThere.length > 0 || board.rest.length > 0;
  return (
    <section aria-label={boardCopy.tabHelp}>
      {hasCards ? (
        <HelpBoardSearch board={board} now={now} />
      ) : (
        <EmptyState title={boardCopy.boardEmptyTitle}>{boardCopy.boardEmptyText}</EmptyState>
      )}
    </section>
  );
}
