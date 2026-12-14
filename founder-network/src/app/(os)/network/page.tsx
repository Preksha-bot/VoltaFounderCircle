/**
 * `/network`: the Founders Circle page (F5, F6, F12, F13; spec 01 P-1, b.1; spec 03 A3 to A5).
 *
 * Top to bottom (spec 01 P-1; spec 03 R41): the title; the founder's own open blocker cards with
 * "+ Add a blocker" and "Past blockers" (the blockers feature's `MyOpenBlockersSection`, shown
 * whichever tab is open); the three tabs; the open tab's panel. `?tab=` picks the tab; with none
 * it is "How can I help?", which is also where the one redirect after the monthly update lands
 * (spec 03 R30, R31). `?tab=find&topic=<topic id>` opens Find help with that topic picked (spec
 * 03 R37).
 *
 * The page holds no rule. It reads its address, asks the guard who is here, loads each part
 * through its feature's service, and hands the result to that feature's component.
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { accessError } from '@/app-context/access';
import { requireFounderWithNetwork } from '@/app-context/page';
import type { PersonContext } from '@/app-context/types';
import { getMyOpenBlockersSection, MyOpenBlockersSection } from '@/features/blockers';
import {
  countBeenThereBlockers,
  FindHelpPanel,
  FounderDirectoryPanel,
  getFounderDirectory,
  getHelpBoard,
  HelpBoardPanel,
  listAnswersForFindHelp,
  NetworkPageHeader,
  networkPageMetadata,
  NetworkTabs,
} from '@/features/board';
import { NotAvailableNotice, PageContainer, Stack } from '@/ui';

import {
  readNetworkPageRequest,
  type NetworkPageRequest,
  type PageSearchParams,
} from './network-page-request';

export const metadata: Metadata = networkPageMetadata;

/** What Next.js passes the page: the search parameters of its address, as a promise. */
interface NetworkPageProps {
  readonly searchParams: Promise<PageSearchParams>;
}

/** The open tab, loaded: its panel, and the number every tab strip shows (F2). */
interface OpenTab {
  /** The size of the "You've been there" group, shown after "How can I help?". */
  readonly beenThereCount: number;
  readonly panel: ReactElement;
}

/**
 * Loads the open tab and nothing of the other two.
 *
 * F2: on "How can I help?" the number is the size of the group on screen; on the other tabs the
 * same number is counted without loading the cards (`countBeenThereBlockers`).
 */
async function loadOpenTab(ctx: PersonContext, request: NetworkPageRequest): Promise<OpenTab> {
  switch (request.tab) {
    case 'help': {
      const board = await getHelpBoard(ctx);
      return {
        beenThereCount: board.beenThere.length,
        panel: <HelpBoardPanel board={board} now={ctx.clock.now()} />,
      };
    }
    case 'find': {
      // 30 Nov: every shared answer once; the founder's words are matched in the browser.
      const [beenThereCount, search] = await Promise.all([
        countBeenThereBlockers(ctx),
        listAnswersForFindHelp(ctx, { topicId: request.topicId }),
      ]);
      return {
        beenThereCount,
        panel: <FindHelpPanel search={search} query={request.query} now={ctx.clock.now()} />,
      };
    }
    case 'directory': {
      const [beenThereCount, entries] = await Promise.all([
        countBeenThereBlockers(ctx),
        getFounderDirectory(ctx),
      ]);
      return { beenThereCount, panel: <FounderDirectoryPanel entries={entries} /> };
    }
  }
}

/**
 * Renders the Founders Circle page for the signed-in founder.
 *
 * Nobody signed in: the guard redirects to sign-in and back to this exact address (spec 07
 * A1.5). Signed in but without the network (the off switch, a founder off the pilot list, staff
 * or a coach): the one shared notice and nothing else of the feature (CONTRACTS section 0, rule
 * 7; I3).
 */
export default async function NetworkPage({
  searchParams,
}: NetworkPageProps): Promise<ReactElement> {
  const request = readNetworkPageRequest(await searchParams);
  const access = await requireFounderWithNetwork(request.returnTo);
  if (access.kind === 'not_available') {
    return <NotAvailableNotice message={accessError(access.reason).message} />;
  }

  const { ctx } = access;
  const [ownBlockers, openTab] = await Promise.all([
    getMyOpenBlockersSection(ctx),
    loadOpenTab(ctx, request),
  ]);
  return (
    <PageContainer>
      <NetworkPageHeader />
      <Stack gap="5">
        <MyOpenBlockersSection view={ownBlockers} />
        <NetworkTabs currentTab={request.tab} beenThereCount={openTab.beenThereCount} />
        {openTab.panel}
      </Stack>
    </PageContainer>
  );
}
