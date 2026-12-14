/**
 * `/network/help-given`: the replies and call offers the signed-in founder sent to other
 * founders, newest first, each with where it stands (Preksha, 30 Nov; ASSUMPTIONS G19; CONTRACTS
 * section 4).
 *
 * It is personal: the help feature's service reads the founder's own replies and offers only,
 * never a co-founder's, and each blocker only as it was shared (privacy rules 2 and 4).
 *
 * The page holds no rule. It asks the guard who is here, loads the list through the help
 * feature's service and hands it to the feature's component:
 * - nobody signed in: the guard redirects to sign-in and back to this address (spec 07 A1.5);
 * - signed in but without the network (the off switch, a founder off the pilot list, staff or a
 *   coach): the one shared notice and nothing of the feature (CONTRACTS section 0, rule 7; I3).
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { accessError } from '@/app-context/access';
import { requireFounderWithNetwork } from '@/app-context/page';
import { helpGivenPageMetadata, HelpGivenPanel, listHelpGiven } from '@/features/help';
import { NotAvailableNotice, PageContainer } from '@/ui';

export const metadata: Metadata = helpGivenPageMetadata;

/** This page's own address (CONTRACTS section 4), for coming back to after sign-in. */
const HELP_GIVEN_PAGE_PATH = '/network/help-given';

/** Renders the "Help you've given" page for the signed-in founder. */
export default async function HelpGivenPage(): Promise<ReactElement> {
  const access = await requireFounderWithNetwork(HELP_GIVEN_PAGE_PATH);
  if (access.kind === 'not_available') {
    return <NotAvailableNotice width="narrow" message={accessError(access.reason).message} />;
  }

  const view = await listHelpGiven(access.ctx);
  return (
    <PageContainer width="narrow">
      <HelpGivenPanel view={view} />
    </PageContainer>
  );
}
