/**
 * STAND-IN. What a page inside the shell shows after `notFound()`: a blocker that was taken
 * down, or one that is not this person's to open (CONTRACTS, section 4). With this file inside
 * the `(os)` group the message appears in the shell, with the menu still there.
 *
 * It exports no `metadata`: Next.js reads a title from the root `not-found` file only.
 */

import type { ReactElement } from 'react';

import { NotFoundMessage } from '@/shell';

/** Renders the not-found message inside the shell's `<main>`. */
export default function OsNotFound(): ReactElement {
  return <NotFoundMessage />;
}
