/**
 * The browser-tab titles of the staff feature's own two pages. Each page file exports one of these as its `metadata`, so
 * the wording stays in `copy.ts` and a page holds none. The root layout adds the product's name
 * ("Blockers and outcomes · Founder OS").
 *
 * A title is the same for everyone who opens the page: it never holds a headline or a name,
 * because a tab's title is kept in the browser's history (privacy rules 2 and 6).
 */

import type { Metadata } from 'next';

import { staffCopy } from './copy';

/** The `metadata` of `/staff/dashboard` and `/staff/blockers/[blockerId]`. */
export const staffPageMetadata = {
  dashboard: { title: staffCopy.pageTitle },
  blocker: { title: staffCopy.blockerPage.metadataTitle },
} as const satisfies Readonly<Record<string, Metadata>>;
