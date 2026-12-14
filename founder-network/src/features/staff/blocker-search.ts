/**
 * The search above the staff dashboard's table of blockers, run in the browser as a member of
 * staff or a coach picks and types (F14; ASSUMPTIONS I6; Preksha, 11 Dec: search the blockers by
 * the same categories as the numbers).
 *
 * Two things narrow the table, and they combine:
 * - the category picked under "Show": one of the categories the numbers count blockers by
 *   (`./blocker-categories.ts`);
 * - the words typed in the box, matched against the blocker's headline, the name and company of
 *   the founder who posted it, and its topic and subtopic, by the app's one set of word rules
 *   (`@/lib/word-search`): any typed word is enough, related forms count, joining words are left
 *   out, and the rows that hold more of the typed words come first.
 *
 * The page already holds every row, so nothing is sent while typing and the page never reloads.
 *
 * Privacy rule 4: the search reads what a row shows and nothing else. A row has no field for a
 * reply's words or a call offer's details, so neither can be searched.
 *
 * Pure, and free of anything server-only: the search is a Client Component and imports this file.
 */

import { bestMatchesFirst, searchTermsOf, searchTextOf, type SearchText } from '@/lib/word-search';

import { isInCategory, type BlockerCategory } from './blocker-categories';
import type { StaffBlockerRow } from './types';

/** One row of the table with the text the typed words are matched against. */
export interface SearchableBlocker {
  readonly row: StaffBlockerRow;
  /** The headline, the asker's name and company, the topic and the subtopic. */
  readonly searchText: SearchText;
}

/** Works out, once per set of rows, the text each row is matched against. */
export function buildBlockerSearchIndex(rows: readonly StaffBlockerRow[]): SearchableBlocker[] {
  return rows.map((row) => ({
    row,
    searchText: searchTextOf(
      row.headline,
      row.asker.fullName,
      row.asker.companyName,
      row.topic.broadName,
      row.topic.specificName,
    ),
  }));
}

/**
 * True when the search hides, or could hide, a row: a category other than "all" is picked, or a
 * word was typed. Spaces and punctuation alone are not a word.
 */
export function isBlockerSearchNarrowed(category: BlockerCategory, typed: string): boolean {
  return category !== 'all' || searchTermsOf(typed).length > 0;
}

/**
 * The rows of the picked category that hold at least one of the typed words. With nothing typed,
 * every row of the category, in the table's own order (open ones first, then newest first). With
 * words typed, the rows that hold more of them come first and the rest keep that order.
 */
export function filterBlockers(
  index: readonly SearchableBlocker[],
  category: BlockerCategory,
  typed: string,
): StaffBlockerRow[] {
  const inCategory = index.filter((entry) => isInCategory(entry.row, category));
  return bestMatchesFirst(inCategory, (entry) => entry.searchText, searchTermsOf(typed)).map(
    (entry) => entry.row,
  );
}
