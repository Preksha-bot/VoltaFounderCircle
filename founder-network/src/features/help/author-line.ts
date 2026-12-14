/**
 * Who posted a shared blocker, as the help feature's screens write it (spec 03 B2; spec 04 M13;
 * privacy rule 2): the helper's page and the "Help you've given" list (G19).
 *
 * Kept apart from the components so the one place that decides whether a name is written can be
 * tested by itself. Pure: it imports only the wording and a type.
 */

import type { BlockerAuthor } from '@/features/board';

import { helpCopy } from './copy';

/**
 * Says who posted a shared blocker: "Mei Tanaka, Lumen Health" for an author of kind `named`,
 * which exists only for a blocker shared "with my name and company" (spec 01 S-1); otherwise the
 * fixed "a founder (name not shared)" (spec 03 B2).
 */
export function authorLine(author: BlockerAuthor): string {
  return author.kind === 'named'
    ? helpCopy.nameAndCompany(author.fullName, author.companyName)
    : helpCopy.unnamedFounder;
}
