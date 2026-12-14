/**
 * `/network/past`: the founder's company's ended blockers, for 6 months after each closed (spec
 * 01 P-5; ASSUMPTIONS B13, B19; CONTRACTS section 4). A blocker that was taken down is never
 * here: it is gone (B18).
 *
 * Each entry shows only the headline and topic, the final status, when it closed, who helped (if
 * the founder said) and the "What helped?" line. No conversation appears here: the service reads
 * no reply and no call offer, and this page loads nothing from the help feature.
 *
 * The page holds no rule. It asks the guard who is here, loads the list through the blockers
 * feature's service and hands it to the feature's component:
 * - nobody signed in: the guard redirects to sign-in and back to this address (spec 07 A1.5);
 * - signed in but without the network (the off switch, a founder off the pilot list, staff or a
 *   coach): the one shared notice and nothing of the feature (CONTRACTS section 0, rule 7; I3).
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { accessError } from '@/app-context/access';
import { requireFounderWithNetwork } from '@/app-context/page';
import { blockersPageMetadata, listPastBlockers, PastBlockersPanel } from '@/features/blockers';
import { NotAvailableNotice, PageContainer } from '@/ui';

export const metadata: Metadata = blockersPageMetadata.past;

/** This page's own address (CONTRACTS section 4), for coming back to after sign-in. */
const PAST_BLOCKERS_PAGE_PATH = '/network/past';

/** Renders the Past blockers page for the signed-in founder. */
export default async function PastBlockersPage(): Promise<ReactElement> {
  const access = await requireFounderWithNetwork(PAST_BLOCKERS_PAGE_PATH);
  if (access.kind === 'not_available') {
    return <NotAvailableNotice width="narrow" message={accessError(access.reason).message} />;
  }

  const blockers = await listPastBlockers(access.ctx);
  return (
    <PageContainer width="narrow">
      <PastBlockersPanel blockers={blockers} />
    </PageContainer>
  );
}
