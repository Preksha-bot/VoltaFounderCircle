/**
 * `/staff/blockers/<blockerId>`: one blocker with its reply and call offer in full, for the
 * staff role only (F14; connection C7; ASSUMPTIONS G15, I1; Laura 20 Nov, L2). Since 11 Dec it
 * is also where Volta staff name a founder to ask about the blocker (E14), mark it as closed or
 * take it down (I5): the feature's own component carries those controls and their Server
 * Actions.
 *
 * It sits in the `(os)` route group, so it gets the stand-in shell (CONTRACTS, position 17).
 *
 * The page holds no rule. It asks the guard who is here, loads the blocker through the staff
 * feature's service and hands the result to the feature's own component. The guard lets staff
 * and coaches through; the service then refuses a coach (`staff_only`), who gets the one
 * not-allowed notice and nothing of the blocker (privacy rule 4). The guard and the role check
 * are a courtesy: the row rules decide in the database who reads the words (spec 08 S11, P12).
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';

import { accessError } from '@/app-context/access';
import { requireStaffOrCoach } from '@/app-context/page';
import { getStaffBlocker, StaffBlockerDetail, staffPageMetadata } from '@/features/staff';
import { NotAvailableNotice, Notice, PageContainer } from '@/ui';

export const metadata: Metadata = staffPageMetadata.blocker;

/** What Next.js passes the page: the dynamic segment of its address, as a promise. */
interface StaffBlockerPageProps {
  readonly params: Promise<{ readonly blockerId: string }>;
}

/** This page's own address (CONTRACTS section 4): where sign-in returns to (spec 07 A1.5). */
function staffBlockerAddress(blockerId: string): string {
  return `/staff/blockers/${encodeURIComponent(blockerId)}`;
}

/**
 * Renders one blocker for the signed-in member of Volta staff.
 *
 * Nobody signed in: the guard redirects to sign-in and back here. Signed in but not allowed (the
 * off switch, a founder, or a coach): the one shared notice and nothing else of the feature
 * (CONTRACTS section 0, rule 7). No such blocker: the shell's "not found" page.
 */
export default async function StaffBlockerPage({
  params,
}: StaffBlockerPageProps): Promise<ReactElement> {
  const { blockerId } = await params;
  const access = await requireStaffOrCoach(staffBlockerAddress(blockerId));
  if (access.kind === 'not_available') {
    return <NotAvailableNotice message={accessError(access.reason).message} />;
  }

  const blocker = await getStaffBlocker(access.ctx, { blockerId });
  if (!blocker.ok) {
    if (blocker.error.code === 'not_found') notFound();
    // `staff_only`: a coach. The same notice a founder gets on a staff page, and no more.
    const message =
      blocker.error.code === 'not_allowed'
        ? accessError('staff_or_coach_only').message
        : blocker.error.message;
    return (
      <PageContainer>
        <Notice>{message}</Notice>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <StaffBlockerDetail view={blocker.value} />
    </PageContainer>
  );
}
