/**
 * `/network/blockers/[blockerId]`: one of the founder's own company's blockers (F11; spec 01 P-3,
 * b.2; ASSUMPTIONS B12, B13, B14; CONTRACTS section 4).
 *
 * An open blocker shows the blocker as posted, its replies and call offers (the help feature's
 * `RepliesAndOffersPanel`), the four status buttons and "Take down". A closed one shows how it
 * ended and no conversation: the help feature is not asked for anything (B13).
 *
 * The page holds no rule. It reads its address, asks the guard who is here, loads the views
 * through the two features' services and hands them to their components:
 * - nobody signed in: the guard redirects to sign-in and back to this exact address (spec 07
 *   A1.5);
 * - signed in but without the network (the off switch, a founder off the pilot list, staff or a
 *   coach): the one shared notice and nothing of the blocker (CONTRACTS section 0, rule 7; I3);
 * - a blocker of another company, or an id that names none: the not-found page, the same for
 *   both, so the address cannot be used to learn that a blocker exists.
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactElement, ReactNode } from 'react';

import { accessError } from '@/app-context/access';
import { requireFounderWithNetwork } from '@/app-context/page';
import type { PersonContext } from '@/app-context/types';
import { blockersPageMetadata, getMyBlocker, MyBlockerPanel } from '@/features/blockers';
import { getRepliesAndOffers, RepliesAndOffersPanel } from '@/features/help';
import { NotAvailableNotice, Notice, PageContainer } from '@/ui';

export const metadata: Metadata = blockersPageMetadata.ownBlocker;

/** What Next.js passes the page: the dynamic segment of its address, as a promise. */
interface MyBlockerPageProps {
  readonly params: Promise<{ readonly blockerId: string }>;
}

/** This page's own address (CONTRACTS section 4), for coming back to after sign-in. */
function myBlockerPagePath(blockerId: string): string {
  return `/network/blockers/${encodeURIComponent(blockerId)}`;
}

/**
 * Loads the replies and call offers on an open blocker, as the help feature's panel.
 *
 * `getMyBlocker` has already said the blocker is the viewer's company's and open, so the help
 * feature can refuse here only when a co-founder closed it between this page's two reads. The
 * page then shows the blocker without the panel, which is what a closed blocker shows (B13).
 */
async function loadRepliesAndOffers(ctx: PersonContext, blockerId: string): Promise<ReactNode> {
  const help = await getRepliesAndOffers(ctx, { blockerId });
  return help.ok ? <RepliesAndOffersPanel view={help.value} /> : null;
}

/** Renders the founder's own blocker page for the signed-in founder. */
export default async function MyBlockerPage({ params }: MyBlockerPageProps): Promise<ReactElement> {
  const { blockerId } = await params;
  const access = await requireFounderWithNetwork(myBlockerPagePath(blockerId));
  if (access.kind === 'not_available') {
    return <NotAvailableNotice width="narrow" message={accessError(access.reason).message} />;
  }

  const { ctx } = access;
  const blocker = await getMyBlocker(ctx, { blockerId });
  if (!blocker.ok) {
    if (blocker.error.code === 'not_found') notFound();
    return (
      <PageContainer width="narrow">
        <Notice tone="error">{blocker.error.message}</Notice>
      </PageContainer>
    );
  }

  const isOpen = blocker.value.outcome === null;
  return (
    <PageContainer width="narrow">
      <MyBlockerPanel view={blocker.value} now={ctx.clock.now()}>
        {isOpen ? await loadRepliesAndOffers(ctx, blockerId) : null}
      </MyBlockerPanel>
    </PageContainer>
  );
}
