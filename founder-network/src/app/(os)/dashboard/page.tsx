/**
 * STAND-IN. `/dashboard`: a stand-in for the Founder OS dashboard, carrying the Founder
 * network's one card (connection C4).
 *
 * The page is the OS's own, so it opens for any signed-in person, with the off switch set or
 * not. Our card is there exactly when `blockers.getNetworkDashboardCard` gives one: null means
 * the off switch, a founder off the pilot list, or Volta staff (I3; spec 08 H6), and the page
 * then shows nothing of ours. To place the card in the real dashboard, render the same
 * component from the same call.
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { requirePerson } from '@/app-context/page';
import { getNetworkDashboardCard, NetworkDashboardCard } from '@/features/blockers';
import {
  DashboardUpdateCard,
  getMonthlyUpdateState,
  pageMetadata,
  SHELL_PATHS,
  StandinPage,
} from '@/shell';

export const metadata: Metadata = pageMetadata.dashboard;

/** Renders the stand-in dashboard: its own update card, then the Founders Circle's card. */
export default async function DashboardPage(): Promise<ReactElement> {
  const ctx = await requirePerson(SHELL_PATHS.dashboard);
  const update = await getMonthlyUpdateState(ctx);
  const card = await getNetworkDashboardCard(ctx);
  return (
    <StandinPage page="dashboard">
      <DashboardUpdateCard update={update} />
      {card !== null && <NetworkDashboardCard card={card} />}
    </StandinPage>
  );
}
