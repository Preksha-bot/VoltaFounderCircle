/**
 * Reads the network page's own address: which tab is open and, for Find help, what to search for
 * (CONTRACTS section 4: `/network`, `?tab=help | find | directory`, `&topic=<topic id>`).
 *
 * Private to `./page.tsx`. Everything in an address is written by whoever made the link, so
 * nothing here is trusted: an unknown tab word opens the default tab, and the search words and
 * the topic id are passed on as plain strings for the board's service to tidy and to check
 * against the topic list (`searchSharedAnswers`). No rule lives here.
 *
 * Pure, with a type-only import.
 */

import type { NetworkTab } from '@/features/board';

/** What Next.js hands a page as `searchParams`, once awaited. */
export type PageSearchParams = Readonly<Record<string, string | string[] | undefined>>;

/** What the network page was asked to show. */
export interface NetworkPageRequest {
  /** The tab to open. "How can I help?" when the address names none, or none we know (F5). */
  readonly tab: NetworkTab;
  /** Find help only: the words of `?q=`, or null for none. Always null on the other tabs. */
  readonly query: string | null;
  /**
   * Find help only: the `?topic=` of the address as given, or null (spec 03 R37, R45). Not yet
   * checked against the topic list: the board's service does that.
   */
  readonly topicId: string | null;
  /**
   * This page's own address, query included, for the page guard: where a founder who had to
   * sign in first is brought back to (spec 07 A1.5).
   */
  readonly returnTo: string;
}

const NETWORK_PATH = '/network';

/**
 * The page's search parameters: the same words the board feature's own links and its search form
 * write (`src/features/board/network-addresses.ts`).
 *
 * Not in the drafts: `q`, the words typed in Find help's search box. CONTRACTS section 4 names
 * `tab` and `topic` only.
 */
const PARAM = { tab: 'tab', query: 'q', topic: 'topic' } as const;

const DEFAULT_TAB: NetworkTab = 'help';

/** Every tab word. A `Record`, so a tab added to `NetworkTab` cannot be forgotten here. */
const TAB_WORDS: Readonly<Record<NetworkTab, true>> = { help: true, find: true, directory: true };

function isNetworkTab(word: string): word is NetworkTab {
  return Object.hasOwn(TAB_WORDS, word);
}

/** One parameter as trimmed text: the first value when it was given twice, null when blank. */
function readText(params: PageSearchParams, name: string): string | null {
  const given = params[name];
  const first = Array.isArray(given) ? given[0] : given;
  const text = first?.trim() ?? '';
  return text === '' ? null : text;
}

/** Writes the page's address back from what was understood of it. */
function addressOf(request: Omit<NetworkPageRequest, 'returnTo'>, isTabNamed: boolean): string {
  const search = new URLSearchParams();
  if (isTabNamed) search.set(PARAM.tab, request.tab);
  if (request.query !== null) search.set(PARAM.query, request.query);
  if (request.topicId !== null) search.set(PARAM.topic, request.topicId);
  const written = search.toString();
  return written === '' ? NETWORK_PATH : `${NETWORK_PATH}?${written}`;
}

/**
 * Reads what the network page was asked to show.
 *
 * - `tab`: one of the three tab words; anything else, or nothing, is "How can I help?" (F5: the
 *   default, and where the one redirect after the monthly update lands: spec 03 R30).
 * - `query` and `topicId` are read for Find help only (CONTRACTS section 4: `&topic=` "with
 *   `tab=find`"), so Find help opened from its tab has an empty box and no topic (spec 03 R45).
 * - `returnTo` carries only what was understood: a parameter this page does not know is dropped.
 *
 * @param params the page's awaited `searchParams`.
 */
export function readNetworkPageRequest(params: PageSearchParams): NetworkPageRequest {
  const tabWord = readText(params, PARAM.tab);
  const isTabNamed = tabWord !== null && isNetworkTab(tabWord);
  const tab = isTabNamed ? tabWord : DEFAULT_TAB;
  const isFindHelp = tab === 'find';
  const request = {
    tab,
    query: isFindHelp ? readText(params, PARAM.query) : null,
    topicId: isFindHelp ? readText(params, PARAM.topic) : null,
  };
  return { ...request, returnTo: addressOf(request, isTabNamed) };
}
