/**
 * `/staff/dashboard`: the one read-only dashboard for Volta staff and coaches (F14; connection
 * C7; spec 01 L-1, L-3, L-5; ASSUMPTIONS I1), with, for the staff role, the "New topics" and
 * "Subtopic pile" sections (D5, D6; Laura 20 Nov, L5; Laura's main list, 30 Nov) and the pilot
 * list (I3).
 *
 * It sits in the `(os)` route group, so it gets the stand-in shell (CONTRACTS, position 17).
 *
 * The page holds no rule. It asks the guard who is here, loads the dashboard through the staff
 * feature's service and, for a member of staff, the staff role's own parts, and hands them to
 * the feature's own component. The guard is a courtesy: the row rules decide what the services
 * can read, and each Server Action checks the person again by itself (spec 08 S11, H6).
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { accessError } from '@/app-context/access';
import { requireStaffOrCoach } from '@/app-context/page';
import type { PersonContext } from '@/app-context/types';
import {
  getAddedTopicsReview,
  getStaffDashboard,
  listPilotMembers,
  StaffDashboard,
  staffPageMetadata,
  type StaffOnlyParts,
} from '@/features/staff';
import { listTopicsGroupedByBroad } from '@/features/topics';
import { NotAvailableNotice, PageContainer } from '@/ui';

export const metadata: Metadata = staffPageMetadata.dashboard;

/** This page's own address: where sign-in returns to (spec 07 A1.5). */
const STAFF_DASHBOARD_ADDRESS = '/staff/dashboard';

/**
 * Loads what the dashboard shows to a member of Volta staff alone: the pilot list (I3), the
 * review of the topics waiting off the main list, and the main list a topic can be merged into
 * (L5; 30 Nov).
 *
 * @returns null for a coach, who can read none of the three: the parts are then left out.
 */
async function loadStaffOnlyParts(ctx: PersonContext): Promise<StaffOnlyParts | null> {
  if (ctx.person.role !== 'staff') return null;
  const [pilotMembers, topicsReview, mergeTargets] = await Promise.all([
    listPilotMembers(ctx),
    getAddedTopicsReview(ctx),
    listTopicsGroupedByBroad(ctx),
  ]);
  return { pilotMembers, topicsReview, mergeTargets };
}

/**
 * Renders the dashboard for the signed-in member of staff or coach.
 *
 * Nobody signed in: the guard redirects to sign-in and back here. Signed in but not allowed (the
 * off switch, or a founder): the one shared notice and nothing else of the feature (CONTRACTS
 * section 0, rule 7).
 */
export default async function StaffDashboardPage(): Promise<ReactElement> {
  const access = await requireStaffOrCoach(STAFF_DASHBOARD_ADDRESS);
  if (access.kind === 'not_available') {
    return <NotAvailableNotice message={accessError(access.reason).message} />;
  }

  const { ctx } = access;
  const [view, staffOnly] = await Promise.all([getStaffDashboard(ctx), loadStaffOnlyParts(ctx)]);
  return (
    <PageContainer width="wide">
      <StaffDashboard view={view} staffOnly={staffOnly} />
    </PageContainer>
  );
}
