/**
 * The three tabs of the network page: "How can I help?", "Find help", "Founder directory" (spec
 * 01 P-1, b.1; spec 03 B2, B5; ASSUMPTIONS F2, F5).
 *
 * WHERE IT GOES: `src/app/(os)/network/page.tsx`, under the founder's own blocker cards and
 * above the open tab's panel (spec 03 R41). The page reads `?tab=` and passes the tab that is
 * open; this renders the links, not a panel.
 *
 * Each tab is a link to the same page (`?tab=help`, `?tab=find`, `?tab=directory`), so a tab is
 * an address that can be opened from an email or after sign-in, and works with no script. A tab
 * reached this way has nothing pre-set: Find help opens with an empty search box (spec 03 R45).
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { Tabs, type TabItem } from '@/ui';

import { boardCopy } from '../copy';
import { NETWORK_TABS, networkTabAddress } from '../network-addresses';
import type { NetworkTab } from '../types';

/** Props of `NetworkTabs`. */
export interface NetworkTabsProps {
  /** The tab whose panel is on screen. */
  readonly currentTab: NetworkTab;
  /**
   * F2: the size of the "You've been there" group, from `getHelpBoard(ctx).beenThere.length` or
   * `countBeenThereBlockers(ctx)`. Shown after "How can I help?" on every tab.
   */
  readonly beenThereCount: number;
}

const TAB_LABELS: Readonly<Record<NetworkTab, string>> = {
  help: boardCopy.tabHelp,
  find: boardCopy.tabFind,
  directory: boardCopy.tabDirectory,
};

/**
 * Renders the three tabs, the open one marked.
 *
 * Spec 03 R23: the number after "How can I help?" is the count of blockers in the top group.
 * Not in the drafts: what the tab shows for a count of 0 (spec 03 O15). No number is shown, as
 * on the menu item (`NetworkMenuItemView`): at launch every founder's count is 0. A screen
 * reader is given the same sentence as on the menu item, not the bare number.
 */
export function NetworkTabs({ currentTab, beenThereCount }: NetworkTabsProps): ReactElement {
  const items: TabItem[] = NETWORK_TABS.map((tab) => ({
    id: tab,
    href: networkTabAddress(tab),
    label: TAB_LABELS[tab],
    ...(tab === 'help' && beenThereCount > 0
      ? { count: beenThereCount, countLabel: boardCopy.menuCountLabel(beenThereCount) }
      : {}),
  }));
  return <Tabs label={boardCopy.tabsLabel} items={items} currentId={currentTab} />;
}
