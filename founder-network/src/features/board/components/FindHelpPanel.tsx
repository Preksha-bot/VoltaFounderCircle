/**
 * The "Find help" tab of the network page: a search over the "What helped?" lines founders chose
 * to share, with a Topic and a Subtopic filter (F13; spec 01 P-9, K-1; spec 03 R37, R45;
 * ASSUMPTIONS F4; Preksha, 30 Nov).
 *
 * WHERE IT GOES: `src/app/(os)/network/page.tsx`, under the tabs, when `?tab=find` is open. The
 * page passes what `listAnswersForFindHelp(ctx, { topicId })` returned (every shared answer, and
 * the subtopic of `?topic=` as the service accepted it), the words of `?q=`, and the present
 * instant.
 *
 * WHAT IT RENDERS: `FindHelpSearch`, which filters the answers in the browser as the founder
 * types (no page load per search: 30 Nov), each with "This helped" and its count (Preksha, 30
 * Nov; ASSUMPTIONS F7). The answers are the only thing searched: replies between founders are
 * never here (spec 01 K-2).
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { boardCopy } from '../copy';
import type { FindHelpList } from '../types';

import { FindHelpSearch } from './FindHelpSearch';

/** Props of `FindHelpPanel`. */
export interface FindHelpPanelProps {
  /** From `listAnswersForFindHelp(ctx, { topicId })`. */
  readonly search: FindHelpList;
  /** The words of the address's `?q=`, or null for none. The search starts with them. */
  readonly query: string | null;
  /** The present instant, from `ctx.clock.now()`: what "Shared 2 days ago" is counted from. */
  readonly now: Date;
}

/**
 * Renders Find help.
 *
 * The search is given a `key` made of the address's words and subtopic: it holds what is typed
 * as its own state, so opening the tab again, or following "See all answers on this topic", with
 * another search in the address starts it afresh from that address (spec 03 R45). An id in the
 * address that is not a known subtopic was ignored by the service: the filter then starts on
 * "All topics" over every answer.
 */
export function FindHelpPanel({ search, query, now }: FindHelpPanelProps): ReactElement {
  return (
    <section aria-label={boardCopy.tabFind}>
      <FindHelpSearch
        key={JSON.stringify([query, search.topic?.id ?? null])}
        answers={search.answers}
        initialQuery={query}
        initialTopic={search.topic}
        now={now}
      />
    </section>
  );
}
