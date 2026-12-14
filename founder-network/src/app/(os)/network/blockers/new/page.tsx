/**
 * `/network/blockers/new`: add a blocker during the month (F1; spec 01 B-1; spec 02 A1.7, A1.8;
 * ASSUMPTIONS B2, B10; Laura 20 Nov, L1; CONTRACTS section 4).
 *
 * The same box and the same preview cards as the monthly update, with no update around them:
 * "Next" opens the cards on this page, "Submit" under them is the last button, and the founder
 * then lands on the network page. At 4 open blockers the cap message stands in place of the box.
 *
 * The page holds no rule. It asks the guard who is here, loads the view through the blockers
 * feature's service and hands it to the feature's component:
 * - nobody signed in: the guard redirects to sign-in and back to this address (spec 07 A1.5);
 * - signed in but without the network (the off switch, a founder off the pilot list, staff or a
 *   coach): the one shared notice and nothing of the feature (CONTRACTS section 0, rule 7; I3).
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { accessError } from '@/app-context/access';
import { requireFounderWithNetwork } from '@/app-context/page';
import { AddBlockerPanel, blockersPageMetadata, getAddBlockerPage } from '@/features/blockers';
import { NotAvailableNotice, PageContainer } from '@/ui';

export const metadata: Metadata = blockersPageMetadata.add;

/** This page's own address (CONTRACTS section 4), for coming back to after sign-in. */
const ADD_BLOCKER_PAGE_PATH = '/network/blockers/new';

/** Renders the add-a-blocker page for the signed-in founder. */
export default async function AddBlockerPage(): Promise<ReactElement> {
  const access = await requireFounderWithNetwork(ADD_BLOCKER_PAGE_PATH);
  if (access.kind === 'not_available') {
    return <NotAvailableNotice width="narrow" message={accessError(access.reason).message} />;
  }

  const view = await getAddBlockerPage(access.ctx);
  return (
    <PageContainer width="narrow">
      <AddBlockerPanel view={view} />
    </PageContainer>
  );
}
