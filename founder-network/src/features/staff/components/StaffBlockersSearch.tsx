'use client';

/**
 * The staff dashboard's table of blockers with the search above it, narrowed in the browser as a
 * member of staff or a coach picks and types (F14; ASSUMPTIONS I6; Preksha, 11 Dec: search the
 * blockers by the same categories as the numbers).
 *
 * - "Show" lists the categories the numbers at the top of the page count blockers by, each under
 *   its tile's name and with its tile's number (`../blocker-categories.ts`).
 * - "Search blockers" finds a row by any typed word that meets its headline, the founder who
 *   posted it, their company, its topic or its subtopic (`../blocker-search.ts`).
 * - The two combine. Nothing is sent and the page does not reload: every row is already here.
 * - A line under the controls, announced as it changes, says how many blockers are shown. When
 *   none is, a short message takes the table's place, with a button that resets both controls.
 *
 * The same for a coach, whose rows have no link (L2). Privacy rule 4: the rows hold no reply's
 * words and no call offer's details, so the search cannot read either.
 *
 * A Client Component because it holds what is picked and typed. Its rows are plain data, dates
 * included. The search is not kept in the address: the page opens on every blocker.
 */

import { useMemo, useRef, useState, type ReactElement } from 'react';

import { Button, EmptyState, Inline, Select, Stack, Text, TextInput } from '@/ui';

import {
  BLOCKER_CATEGORIES,
  countByCategory,
  isBlockerCategory,
  type BlockerCategory,
} from '../blocker-categories';
import {
  buildBlockerSearchIndex,
  filterBlockers,
  isBlockerSearchNarrowed,
} from '../blocker-search';
import { staffCopy } from '../copy';
import type { StaffBlockerRow } from '../types';

import { StaffBlockersTable } from './StaffBlockersTable';

/** Props of `StaffBlockersSearch`. */
export interface StaffBlockersSearchProps {
  /** Every row of the view, in the order the page lists them. At least one. */
  readonly blockers: readonly StaffBlockerRow[];
  /** True for the staff role: each headline links to the blocker's own page (L2). */
  readonly linksToBlockerPages: boolean;
}

const copy = staffCopy.filters;

/** Renders the two controls, how many blockers are shown, and the table of those blockers. */
export function StaffBlockersSearch({
  blockers,
  linksToBlockerPages,
}: StaffBlockersSearchProps): ReactElement {
  const [category, setCategory] = useState<BlockerCategory>('all');
  const [typed, setTyped] = useState('');
  const searchBox = useRef<HTMLInputElement>(null);

  const index = useMemo(() => buildBlockerSearchIndex(blockers), [blockers]);
  const counts = useMemo(() => countByCategory(blockers), [blockers]);
  const shown = filterBlockers(index, category, typed);
  const isNarrowed = isBlockerSearchNarrowed(category, typed);

  function pickCategory(value: string): void {
    if (isBlockerCategory(value)) setCategory(value);
  }

  function clear(): void {
    setCategory('all');
    setTyped('');
    // The button that was pressed leaves the page with its message: focus goes to the box.
    searchBox.current?.focus();
  }

  return (
    <Stack gap="3">
      <div role="search" aria-label={staffCopy.table.heading}>
        <Inline gap="3" align="end" grow>
          <Select
            label={copy.showLabel}
            value={category}
            options={BLOCKER_CATEGORIES.map((choice) => ({
              value: choice,
              label: copy.categoryChoice(staffCopy.categoryLabels[choice], counts[choice]),
            }))}
            onChange={(event) => pickCategory(event.currentTarget.value)}
          />
          <TextInput
            ref={searchBox}
            label={copy.searchLabel}
            type="search"
            autoComplete="off"
            value={typed}
            onChange={(event) => setTyped(event.currentTarget.value)}
          />
        </Inline>
      </div>
      <div role="status">
        <Text size="sm" tone="muted">
          {isNarrowed
            ? copy.blockersShown(shown.length, blockers.length)
            : copy.blockerCount(blockers.length)}
        </Text>
      </div>
      {shown.length === 0 ? (
        <EmptyState
          title={copy.noneFoundTitle}
          action={<Button onClick={clear}>{copy.clear}</Button>}
        >
          {copy.noneFoundText}
        </EmptyState>
      ) : (
        <StaffBlockersTable
          blockers={shown}
          linksToBlockerPages={linksToBlockerPages}
          caption={isNarrowed ? copy.narrowedCaption : undefined}
        />
      )}
    </Stack>
  );
}
