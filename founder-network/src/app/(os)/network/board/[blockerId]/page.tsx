/**
 * `/network/board/[blockerId]`: someone else's shared blocker, where a founder writes the one
 * short reply or offers a short call (F9; spec 04 M1, screens U3-H and U4-H; CONTRACTS section 4).
 *
 * "I can help" on a board card, and in the weekly email, is a link to this page. Opening it
 * records nothing (spec 07 A1.7): "I can help" is recorded when the reply or the offer is sent.
 *
 * The page holds no rule. It reads its address, asks the guard who is here, loads the view
 * through the help feature's service and hands it to the feature's component:
 * - nobody signed in: the guard redirects to sign-in and back to this exact address (spec 07
 *   A1.5);
 * - signed in but without the network (the off switch, a founder off the pilot list, staff or a
 *   coach): the one shared notice and nothing of the blocker (CONTRACTS section 0, rule 7; I3);
 * - the founder's own company's blocker: on to their own page for it, `/network/blockers/<id>`;
 * - a blocker that is Only Volta, closed, or unknown: the not-found page, the same for all three,
 *   so the address cannot be used to learn that an Only Volta blocker exists.
 */

import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { ReactElement } from 'react';

import { accessError } from '@/app-context/access';
import { requireFounderWithNetwork } from '@/app-context/page';
import { getHelpPage, HelpPage, helpPageMetadata } from '@/features/help';
import { NotAvailableNotice, Notice, PageContainer } from '@/ui';

export const metadata: Metadata = helpPageMetadata;

/** What Next.js passes the page: the dynamic segment of its address, as a promise. */
interface HelpBlockerPageProps {
  readonly params: Promise<{ readonly blockerId: string }>;
}

/** This page's own address (CONTRACTS section 4), for coming back to after sign-in. */
function helpPagePath(blockerId: string): string {
  return `/network/board/${encodeURIComponent(blockerId)}`;
}

/** The founder's own blocker page (CONTRACTS section 4), owned by the blockers feature. */
function ownBlockerPath(blockerId: string): string {
  return `/network/blockers/${encodeURIComponent(blockerId)}`;
}

/** Renders the helper's page for one shared blocker, for the signed-in founder. */
export default async function HelpBlockerPage({
  params,
}: HelpBlockerPageProps): Promise<ReactElement> {
  const { blockerId } = await params;
  const access = await requireFounderWithNetwork(helpPagePath(blockerId));
  if (access.kind === 'not_available') {
    return <NotAvailableNotice width="narrow" message={accessError(access.reason).message} />;
  }

  const page = await getHelpPage(access.ctx, { blockerId });
  if (!page.ok) {
    if (page.error.reason === 'cannot_help_own_company') redirect(ownBlockerPath(blockerId));
    if (page.error.code === 'not_found') notFound();
    return (
      <PageContainer width="narrow">
        <Notice tone="error">{page.error.message}</Notice>
      </PageContainer>
    );
  }

  return (
    <PageContainer width="narrow">
      <HelpPage view={page.value} />
    </PageContainer>
  );
}
