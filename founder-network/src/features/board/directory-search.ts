/**
 * The Founder directory's search, run in the browser as the founder types (Preksha, 30 Nov:
 * "search by company name, founder name"; 11 Dec: also by the words of what the company does,
 * and with related words, not only the exact name).
 *
 * The page hands over every listed company once; nothing is sent to the server while typing.
 * A company comes up when ANY typed word meets a word of its name, of one of its listed
 * founders' names, or of its description when the company shows one: capitals and accents are
 * ignored ("LÉILA" and "rahim" both find Ferrybill, through its founder Leila Rahimi), and so
 * are the forms of a word ("invoices" finds "invoicing"). The companies that hold more of the
 * typed words come first. The rules are in `@/lib/word-search`, shared with Find help and the
 * board.
 *
 * The description is searched only when the entry carries it, which is only when the company
 * chose to show it in the directory (`DirectoryEntry.companyDescription`): the search reads
 * nothing the card does not show. The text each entry is matched against is worked out once
 * (`buildDirectorySearchIndex`), so a list of a few hundred companies filters at every keystroke.
 *
 * Pure, and safe to import from a Client Component.
 */

import { bestMatchesFirst, searchTermsOf, searchTextOf, type SearchText } from '@/lib/word-search';

import type { DirectoryEntry } from './types';

/** One entry of the directory with the text a search is matched against. */
export interface DirectorySearchItem {
  readonly entry: DirectoryEntry;
  /** The entry's place in the full list: a stable key while the list is filtered. */
  readonly position: number;
  /** The company's name, each listed founder's name and the description the card shows. */
  readonly searchText: SearchText;
}

/** Works out, once per list, the text each entry is matched against. */
export function buildDirectorySearchIndex(
  entries: readonly DirectoryEntry[],
): DirectorySearchItem[] {
  return entries.map((entry, position) => ({
    entry,
    position,
    searchText: searchTextOf(
      entry.companyName,
      ...entry.founders.map((founder) => founder.fullName),
      entry.companyDescription,
    ),
  }));
}

/**
 * The entries that hold at least one of the typed words in the company's name, a listed
 * founder's name or the company's description: those that hold more of them first, the rest in
 * the list's own order. A query with nothing in it but spaces matches every entry.
 */
export function filterDirectory(
  index: readonly DirectorySearchItem[],
  query: string,
): readonly DirectorySearchItem[] {
  return bestMatchesFirst(index, (item) => item.searchText, searchTermsOf(query));
}
