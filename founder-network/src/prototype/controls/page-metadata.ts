/**
 * PROTOTYPE ONLY. The browser-tab title of the controls page. The page file exports it as its
 * `metadata`, so the wording stays in `copy.ts` and the page holds none.
 */

import type { Metadata } from 'next';

import { controlsCopy } from './copy';

/** The `metadata` of `/prototype/controls`. The root layout adds the product's name. */
export const controlsPageMetadata: Metadata = { title: controlsCopy.metadataTitle };
