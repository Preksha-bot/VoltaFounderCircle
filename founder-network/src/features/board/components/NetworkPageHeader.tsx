/**
 * The top of the network page: its title and the one line under it (spec 01 b.1; spec 03 B5).
 *
 * WHERE IT GOES: `src/app/(os)/network/page.tsx`, first on the page, above the founder's own
 * blocker cards (spec 03 R41).
 *
 * A Server Component with no props: the wording is the feature's own (`../copy.ts`).
 */

import type { ReactElement } from 'react';

import { PageHeader } from '@/ui';

import { boardCopy } from '../copy';

/** Renders the page's one `<h1>`, "Founders Circle", and its intro line. */
export function NetworkPageHeader(): ReactElement {
  return <PageHeader title={boardCopy.pageTitle} lead={boardCopy.pageIntro} />;
}
