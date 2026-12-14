'use client';

/**
 * The Founder directory's search and its companies, filtered in the browser as the founder types
 * (Preksha, 30 Nov: "search by company name, founder name"; the company card; 11 Dec: also by
 * what the company does, with related words).
 *
 * - The box finds a company by any typed word that meets its name, one of its listed founders'
 *   names or the description its card shows, capitals and accents ignored, the best matches
 *   first (`../directory-search.ts`). Nothing is sent to the server and the page does not
 *   reload: every listed company is already here.
 * - A line under the box, announced as it changes, says how many companies the list holds, or
 *   how many of them match. When none does, the list gives way to a short empty state.
 * - Pressing a company opens its card under it; pressing it again, or another company, closes
 *   it. One card is open at a time.
 *
 * A Client Component because it holds what is typed and which card is open. It is given the
 * entries as plain data and keeps nothing in browser storage.
 */

import { useMemo, useState, type ReactElement } from 'react';

import { normaliseForSearch } from '@/lib/word-search';
import { EmptyState, Stack, Text, TextInput } from '@/ui';

import { boardCopy } from '../copy';
import { buildDirectorySearchIndex, filterDirectory } from '../directory-search';
import type { DirectoryEntry } from '../types';

import { DirectoryCompanyItem } from './DirectoryCompanyItem';

/** Props of `DirectoryList`. */
export interface DirectoryListProps {
  /** From `getFounderDirectory(ctx)`, in its order. Not empty: the panel says so when it is. */
  readonly entries: readonly DirectoryEntry[];
}

/** Renders the search box, the count line and the companies that match. */
export function DirectoryList({ entries }: DirectoryListProps): ReactElement {
  const [query, setQuery] = useState('');
  // The open card, by its place in the full list; null when every card is closed.
  const [openPosition, setOpenPosition] = useState<number | null>(null);

  const index = useMemo(() => buildDirectorySearchIndex(entries), [entries]);
  const shown = useMemo(() => filterDirectory(index, query), [index, query]);
  const isNarrowed = normaliseForSearch(query) !== '';

  function toggle(position: number): void {
    setOpenPosition((current) => (current === position ? null : position));
  }

  return (
    <Stack gap="3">
      <div role="search">
        <TextInput
          label={boardCopy.directorySearchLabel}
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </div>
      <div role="status">
        <Text size="sm" tone="muted">
          {isNarrowed
            ? boardCopy.directoryCompaniesShown(shown.length, entries.length)
            : boardCopy.directoryCompanyCount(entries.length)}
        </Text>
      </div>
      {shown.length === 0 ? (
        <EmptyState title={boardCopy.directoryNoneFoundTitle}>
          {boardCopy.directoryNoneFoundText}
        </EmptyState>
      ) : (
        <Stack as="ul" gap="2h">
          {shown.map((item) => (
            <DirectoryCompanyItem
              key={item.position}
              entry={item.entry}
              isOpen={openPosition === item.position}
              onToggle={() => toggle(item.position)}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
