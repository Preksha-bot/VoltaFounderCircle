'use client';

/**
 * STAND-IN. What a page inside the shell shows when rendering it failed unexpectedly. Next.js
 * wraps every page of the `(os)` group in this boundary, so the menu stays and the founder can
 * try again or go elsewhere.
 *
 * Next.js requires an error file to be a Client Component, so it imports the shell's message by
 * path: `@/shell` itself is server-only. The error is not shown and not logged from the
 * browser, because its message can quote what a founder typed (privacy rule 6). On the server
 * `src/instrumentation.ts` logs the failure by route, kind and digest. Next.js also prints the
 * error itself to the server's own output, which is not ours to switch off
 * (`docs/handover-checklist.md`).
 */

import type { ReactElement } from 'react';

import { ErrorMessage } from '@/shell/components/ErrorMessage';

/** Props Next.js 16 hands an error file. `error` is deliberately not read: see above. */
interface OsErrorProps {
  readonly error: unknown;
  readonly retry: () => void;
}

/** Renders the plain error message with "Try again". */
export default function OsError({ retry }: OsErrorProps): ReactElement {
  return <ErrorMessage onRetry={retry} />;
}
