/**
 * The browser-tab titles of the help feature's own pages. Each page file exports one of these as
 * its `metadata`, so the wording stays in `copy.ts` and a page holds none. The root layout adds
 * the product's name ("You said you can help · Founder OS").
 *
 * A title is the same for everyone who opens the page: it never holds a headline or a name,
 * because a tab's title is kept in the browser's history (privacy rules 2 and 6).
 */

import type { Metadata } from 'next';

import { helpCopy } from './copy';

/** The `metadata` of `/network/board/[blockerId]`. */
export const helpPageMetadata: Metadata = { title: helpCopy.pageTitle };

/** The `metadata` of `/network/help-given` (G19). */
export const helpGivenPageMetadata: Metadata = { title: helpCopy.helpGivenTitle };
