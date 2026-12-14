/**
 * The browser-tab titles of the blockers feature's own three pages. Each page file exports one of these as its `metadata`, so
 * the wording stays in `copy.ts` and a page holds none. The root layout adds the product's name
 * ("Your blocker · Founder OS").
 *
 * A title is the same for everyone who opens the page: it never holds a headline or a name,
 * because a tab's title is kept in the browser's history (privacy rules 2 and 6).
 */

import type { Metadata } from 'next';

import { pagesCopy } from './copy';

/** The `metadata` of `/network/blockers/new`, `/network/blockers/[blockerId]` and `/network/past`. */
export const blockersPageMetadata = {
  add: { title: pagesCopy.addTitle },
  ownBlocker: { title: pagesCopy.blockerTitle },
  past: { title: pagesCopy.pastTitle },
} as const satisfies Readonly<Record<string, Metadata>>;
