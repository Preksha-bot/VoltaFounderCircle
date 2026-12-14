'use client';

/**
 * STAND-IN. What a page shows when rendering it failed unexpectedly (a bug, or the database not
 * answering). Rendered by the two error files, `src/app/(os)/error.tsx` (inside the shell) and
 * `src/app/error.tsx` (the pages outside it), which Next.js requires to be Client Components.
 *
 * It shows a plain sentence and "Try again", and nothing about the failure itself: an error's
 * message can quote what a founder typed (privacy rule 6), so it is neither shown nor logged
 * from the browser. On the server `src/instrumentation.ts` logs the failure by route, kind and
 * digest, never by message.
 */

import type { ReactElement } from 'react';

import { Button, Notice, PageContainer } from '@/ui';

import { problemCopy } from '../copy';

/** Props of `ErrorMessage`. */
export interface ErrorMessageProps {
  /** Renders the failed part of the page again (Next.js's `retry`). */
  readonly onRetry: () => void;
}

/** Renders the error message, announced at once, with a button to try again. */
export function ErrorMessage({ onRetry }: ErrorMessageProps): ReactElement {
  return (
    <PageContainer width="narrow">
      <Notice
        tone="error"
        title={problemCopy.errorTitle}
        action={
          <Button size="sm" onClick={onRetry}>
            {problemCopy.retry}
          </Button>
        }
      >
        {problemCopy.error}
      </Notice>
    </PageContainer>
  );
}
