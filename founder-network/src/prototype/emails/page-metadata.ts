/**
 * PROTOTYPE ONLY. The browser-tab title of the outbox page. The page file exports it as its
 * `metadata`, so the wording stays in `copy.ts` and the page holds none.
 */

import type { Metadata } from 'next';

import { outboxCopy } from './copy';

/** The `metadata` of `/prototype/emails`. The root layout adds the product's name. */
export const outboxPageMetadata: Metadata = { title: outboxCopy.metadataTitle };
