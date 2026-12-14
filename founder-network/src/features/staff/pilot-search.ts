/**
 * The search above the pilot list, run in the browser as a member of staff types (F14;
 * ASSUMPTIONS I3, I6; Preksha, 11 Dec).
 *
 * One box narrows both lists of the section, the founders on the pilot list and the founders
 * named on the page who are off it, by the founder's name or their company. The words are
 * matched by the app's one set of word rules (`@/lib/word-search`): any typed word is enough,
 * capitals and accents are ignored, and the founders who hold more of the typed words come
 * first. Nothing is sent while typing.
 *
 * Pure, and free of anything server-only: the editor is a Client Component and imports this
 * file.
 */

import { bestMatchesFirst, searchTermsOf, searchTextOf } from '@/lib/word-search';

/** What of a founder the search reads: the two things a row of either list shows. */
export interface PilotSearchFounder {
  readonly fullName: string;
  readonly companyName: string;
}

/** True when a word was typed. Spaces and punctuation alone are not a word. */
export function isPilotSearchNarrowed(typed: string): boolean {
  return searchTermsOf(typed).length > 0;
}

/**
 * The founders whose name or company holds at least one of the typed words: those that hold more
 * of them first, the rest in the order given. With nothing typed, every founder, as given.
 */
export function filterPilotFounders<Founder extends PilotSearchFounder>(
  founders: readonly Founder[],
  typed: string,
): Founder[] {
  return bestMatchesFirst(
    founders,
    (founder) => searchTextOf(founder.fullName, founder.companyName),
    searchTermsOf(typed),
  );
}
