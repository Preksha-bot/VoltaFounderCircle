'use client';

/**
 * STAND-IN. What a page OUTSIDE the shell shows when rendering it failed unexpectedly: the
 * no-login Confirm pages (`/email/...`), `/sign-in` and the two `/prototype/...` pages
 * (CONTRACTS, section 4). Without this file a founder who pressed "Stop these emails" while the
 * database was not answering would get Next.js's own error screen. Pages inside the `(os)` group
 * have `src/app/(os)/error.tsx`, which keeps the menu.
 *
 * Those pages render their own `<main>`, and so does this. Next.js requires an error file to be
 * a Client Component, so it imports the shell's message by path: `@/shell` itself is
 * server-only. The error is not shown and not logged from the browser, because its message can
 * quote what a founder typed (privacy rule 6); `src/instrumentation.ts` logs it on the server by
 * route, kind and digest.
 */

import type { ReactElement } from 'react';

import { ErrorMessage } from '@/shell/components/ErrorMessage';

/** Props Next.js 16 hands an error file. `error` is deliberately not read: see above. */
interface RootErrorProps {
  readonly error: unknown;
  readonly retry: () => void;
}

/** Renders the plain error message with "Try again", on a bare page. */
export default function RootError({ retry }: RootErrorProps): ReactElement {
  return (
    <main>
      <ErrorMessage onRetry={retry} />
    </main>
  );
}
