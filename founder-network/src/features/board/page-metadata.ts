/**
 * The browser-tab titles of the network page. Each page file exports one of these as its `metadata`, so
 * the wording stays in `copy.ts` and a page holds none. The root layout adds the product's name
 * ("Founders Circle · Founder OS").
 *
 * A title is the same for everyone who opens the page: it never holds a headline or a name,
 * because a tab's title is kept in the browser's history (privacy rules 2 and 6).
 */

import type { Metadata } from 'next';

import { boardCopy } from './copy';

/** The `metadata` of `/network`. */
export const networkPageMetadata: Metadata = { title: boardCopy.pageTitle };
