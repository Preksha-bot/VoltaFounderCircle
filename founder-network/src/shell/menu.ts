/**
 * STAND-IN. The stand-in Founder OS's menu and page names, as pure functions (spec 09 Part B,
 * "Page shell"; connection C4).
 *
 * The real Founder OS has its own menu. What carries over is the one row that is ours: the
 * `network` row, whose inside is the board feature's `NetworkMenuItem`.
 */

import type { PersonRole } from '@/connections/types';
import type { NetworkMenuItemView } from '@/features/board';

import { shellCopy } from './copy';
import type { ShellMenuRow } from './types';

/** The addresses of the stand-in OS's own pages, and of the pages the menu links to. */
export const SHELL_PATHS = {
  dashboard: '/dashboard',
  monthlyUpdate: '/monthly-update',
  network: '/network',
  settings: '/settings',
  staffDashboard: '/staff/dashboard',
} as const;

/** What the menu depends on. */
export interface ShellMenuInput {
  readonly role: PersonRole;
  /**
   * From `board.getNetworkMenuItem(ctx)`. Null when the off switch is set or the person does
   * not have the network (I3; spec 08 H6): the row is then left out.
   */
  readonly networkItem: NetworkMenuItemView | null;
  /** C7, I1: whether the person may open the staff dashboard. */
  readonly canOpenStaffDashboard: boolean;
}

function link(id: string, label: string, href: string): ShellMenuRow {
  return { kind: 'link', id, label, href };
}

function inert(id: string, label: string): ShellMenuRow {
  return { kind: 'inert', id, label };
}

function networkRows(item: NetworkMenuItemView | null): ShellMenuRow[] {
  return item === null ? [] : [{ kind: 'network', id: 'network', item }];
}

/**
 * The founder's menu: "the menu the Founder OS has today, plus one new item: Founders Circle"
 * (spec 09 Part B). The OS's own rows keep the OS's order, and ours comes last, after
 * "Settings" (Preksha, 11 Dec: at the very end, so it reads as a little apart from the OS's own
 * tabs; `ShellMenu` draws the thin line above it). The OS's own pages that the prototype does
 * not have are inert rows.
 */
function founderMenu(networkItem: NetworkMenuItemView | null): ShellMenuRow[] {
  const { menu } = shellCopy;
  return [
    link('dashboard', menu.dashboard, SHELL_PATHS.dashboard),
    inert('sales-funnels', menu.salesFunnels),
    inert('assumptions', menu.assumptions),
    inert('transcripts', menu.transcripts),
    link('your-updates', menu.yourUpdates, SHELL_PATHS.monthlyUpdate),
    inert('office-hours', menu.officeHours),
    inert('company', menu.company),
    link('settings', menu.settings, SHELL_PATHS.settings),
    ...networkRows(networkItem),
  ];
}

/**
 * Builds the menu for the signed-in person.
 *
 * - A founder gets the OS's menu with the "Founders Circle" row at the end, when
 *   `networkItem` is not null (C4; I3).
 * - Staff and coaches get the dashboard, "Staff dashboard" when they may open it (C7), and
 *   settings. The off switch hides "Staff dashboard" too (spec 08 H7).
 * - Whoever it is for, the "Founders Circle" row is the last one (Preksha, 11 Dec).
 */
export function buildShellMenu(input: ShellMenuInput): ShellMenuRow[] {
  if (input.role === 'founder') return founderMenu(input.networkItem);
  const { menu } = shellCopy;
  return [
    link('dashboard', menu.dashboard, SHELL_PATHS.dashboard),
    ...(input.canOpenStaffDashboard
      ? [link('staff-dashboard', shellCopy.staffDashboard, SHELL_PATHS.staffDashboard)]
      : []),
    link('settings', menu.settings, SHELL_PATHS.settings),
    ...networkRows(input.networkItem),
  ];
}

/**
 * True when `pathname` is the page at `href` or a page under it, so "/network/past" marks the
 * "Founders Circle" row as the current one.
 */
export function isCurrentPath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Where Volta's own pages sit: the dashboard, and a blocker's own page for the staff role
 * (`/staff/blockers/<blockerId>`; Laura 20 Nov, L2), which is beside the dashboard, not under
 * it.
 */
const STAFF_AREA_PATH = '/staff';

/**
 * True when the menu row that leads to `href` stands for the page at `pathname`: the row's own
 * page or a page under it. The "Staff dashboard" row also stands for a blocker's own page
 * (L2), which is reached from the dashboard and has no row of its own (CHANGES-laura-20-nov,
 * shell, item 2).
 */
export function isCurrentMenuRow(pathname: string, href: string): boolean {
  if (href === SHELL_PATHS.staffDashboard) return isCurrentPath(pathname, STAFF_AREA_PATH);
  return isCurrentPath(pathname, href);
}

/** The page name the top bar shows for an address (spec 09 Part B: the "crumb"). */
export function pageNameFor(pathname: string): string {
  const { pageNames } = shellCopy;
  if (isCurrentPath(pathname, SHELL_PATHS.dashboard)) return pageNames.dashboard;
  if (isCurrentPath(pathname, SHELL_PATHS.monthlyUpdate)) return pageNames.monthlyUpdate;
  if (isCurrentPath(pathname, SHELL_PATHS.network)) return pageNames.network;
  if (isCurrentPath(pathname, SHELL_PATHS.settings)) return pageNames.settings;
  if (isCurrentPath(pathname, STAFF_AREA_PATH)) return shellCopy.staffDashboard;
  return shellCopy.productName;
}
