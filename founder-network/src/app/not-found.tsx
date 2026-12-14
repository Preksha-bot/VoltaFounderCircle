/**
 * STAND-IN. What an address that matches no page shows. It sits outside the `(os)` group, so
 * it has no shell around it and renders its own `<main>` (CONTRACTS, section 4). A `notFound()`
 * raised by a page inside the shell shows `src/app/(os)/not-found.tsx` instead.
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { NotFoundMessage, pageMetadata } from '@/shell';

export const metadata: Metadata = pageMetadata.notFound;

/** Renders the not-found message on a bare page. */
export default function RootNotFound(): ReactElement {
  return (
    <main>
      <NotFoundMessage />
    </main>
  );
}
