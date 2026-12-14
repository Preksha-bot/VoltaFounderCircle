/**
 * The addresses the board feature links to (`phase2-build-kit/CONTRACTS.md`, section 4).
 *
 * Pure, with a type-only import: safe in a Server Component, a Client Component and a Server
 * Action alike. Other features write the same addresses themselves; these are the board's own
 * copies of the words in that table.
 */

import type { NetworkTab } from './types';

/** The network page. `revalidatePath` takes this after an "I've been through this" tap. */
export const NETWORK_PATH = '/network';

/** The page the been-there list sits on: the Settings page (connection C9). */
export const SETTINGS_PATH = '/settings';

/** Our section of the Settings page, where a founder switches their listing on or off (F6). */
export const NETWORK_SETTINGS_ADDRESS = `${SETTINGS_PATH}#founder-network`;

/**
 * The names of the page's search parameters. The Find help form submits the last two.
 *
 * Not in the drafts: `q`. CONTRACTS section 4 names `tab` and `topic` only; the search box needs
 * a parameter of its own for its words, so that a search is an address like any other.
 */
export const NETWORK_SEARCH_PARAMS = { tab: 'tab', query: 'q', topic: 'topic' } as const;

/** The three tabs in the order they are shown (spec 01 P-1). The first is the default (F5). */
export const NETWORK_TABS: readonly NetworkTab[] = ['help', 'find', 'directory'];

/**
 * The address of one tab of the network page, with nothing pre-set: Find help reached this way
 * opens with an empty search box (spec 03 R45).
 */
export function networkTabAddress(tab: NetworkTab): string {
  return `${NETWORK_PATH}?${NETWORK_SEARCH_PARAMS.tab}=${tab}`;
}

/**
 * The address of another founder's shared blocker: the help feature's page, where a helper
 * writes a reply or offers a call (spec 03 R25; CONTRACTS section 7, position 1).
 */
export function helpPageAddress(blockerId: string): string {
  return `${NETWORK_PATH}/board/${encodeURIComponent(blockerId)}`;
}
