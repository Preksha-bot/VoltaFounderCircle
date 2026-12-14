/**
 * STAND-IN. What a page that does not exist shows (CONTRACTS, section 4: other owners' pages
 * end in `notFound()` for a contract's `not_found` result, for example a blocker that was taken
 * down or is not the founder's to open).
 *
 * The message gives no reason and no detail: it must read the same whether the thing never
 * existed or is simply not this person's to see.
 */

import type { ReactElement } from 'react';

import { EmptyState, LinkButton, PageContainer } from '@/ui';

import { problemCopy } from '../copy';
import { SHELL_PATHS } from '../menu';

/** Renders the not-found message with a link to the dashboard. */
export function NotFoundMessage(): ReactElement {
  return (
    <PageContainer width="narrow">
      <EmptyState
        title={problemCopy.notFoundTitle}
        action={<LinkButton href={SHELL_PATHS.dashboard}>{problemCopy.toDashboard}</LinkButton>}
      >
        {problemCopy.notFound}
      </EmptyState>
    </PageContainer>
  );
}
