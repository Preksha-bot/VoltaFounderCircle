/**
 * STAND-IN. The stand-in Founder OS's menu as pure rules (spec 09 Part B, "Page shell";
 * connections C4 and C7).
 */

import { describe, expect, it } from 'vitest';

import {
  buildShellMenu,
  isCurrentMenuRow,
  isCurrentPath,
  pageNameFor,
  SHELL_PATHS,
} from '@/shell/menu';
import type { ShellMenuRow } from '@/shell/types';

const NETWORK_ITEM = { href: '/network', beenThereCount: 2 } as const;

function labelsOf(menu: readonly ShellMenuRow[]): string[] {
  return menu.map((row) => (row.kind === 'network' ? 'Founders Circle' : row.label));
}

describe('buildShellMenu', () => {
  it("gives a founder the Founder OS's menu with Founders Circle at the very end", () => {
    const menu = buildShellMenu({
      role: 'founder',
      networkItem: NETWORK_ITEM,
      canOpenStaffDashboard: false,
    });

    expect(labelsOf(menu)).toEqual([
      'Dashboard',
      'Sales Funnels',
      'Assumptions',
      'Transcripts',
      'Your updates',
      'Office Hours',
      'Company',
      'Settings',
      'Founders Circle',
    ]);
  });

  it('leaves the Founders Circle row out when the board feature gives no item', () => {
    const menu = buildShellMenu({
      role: 'founder',
      networkItem: null,
      canOpenStaffDashboard: false,
    });

    expect(menu.some((row) => row.kind === 'network')).toBe(false);
    expect(labelsOf(menu)).toContain('Your updates');
  });

  it('hands the board feature its own item unchanged', () => {
    const menu = buildShellMenu({
      role: 'founder',
      networkItem: NETWORK_ITEM,
      canOpenStaffDashboard: false,
    });

    expect(menu.find((row) => row.kind === 'network')).toEqual({
      kind: 'network',
      id: 'network',
      item: NETWORK_ITEM,
    });
  });

  it("keeps the Founder OS's own pages that the prototype does not have as inert rows", () => {
    const menu = buildShellMenu({
      role: 'founder',
      networkItem: NETWORK_ITEM,
      canOpenStaffDashboard: false,
    });

    const inertLabels = menu.filter((row) => row.kind === 'inert').map((row) => row.label);
    expect(inertLabels).toEqual([
      'Sales Funnels',
      'Assumptions',
      'Transcripts',
      'Office Hours',
      'Company',
    ]);
  });

  it('links a founder to the pages the prototype has', () => {
    const menu = buildShellMenu({
      role: 'founder',
      networkItem: null,
      canOpenStaffDashboard: false,
    });

    const links = menu.flatMap((row) => (row.kind === 'link' ? [[row.label, row.href]] : []));
    expect(links).toEqual([
      ['Dashboard', '/dashboard'],
      ['Your updates', '/monthly-update'],
      ['Settings', '/settings'],
    ]);
  });

  it.each(['staff', 'coach'] as const)('shows a %s the Staff dashboard row', (role) => {
    const menu = buildShellMenu({ role, networkItem: null, canOpenStaffDashboard: true });

    expect(menu).toEqual([
      { kind: 'link', id: 'dashboard', label: 'Dashboard', href: '/dashboard' },
      {
        kind: 'link',
        id: 'staff-dashboard',
        label: 'Staff dashboard',
        href: '/staff/dashboard',
      },
      { kind: 'link', id: 'settings', label: 'Settings', href: '/settings' },
    ]);
  });

  it('puts the Founders Circle row last for staff and coaches too', () => {
    const menu = buildShellMenu({
      role: 'staff',
      networkItem: NETWORK_ITEM,
      canOpenStaffDashboard: true,
    });

    expect(labelsOf(menu)).toEqual(['Dashboard', 'Staff dashboard', 'Settings', 'Founders Circle']);
  });

  it('hides the Staff dashboard row when the person may not open it', () => {
    const menu = buildShellMenu({ role: 'staff', networkItem: null, canOpenStaffDashboard: false });

    expect(labelsOf(menu)).toEqual(['Dashboard', 'Settings']);
  });

  it('never shows a founder the Staff dashboard row', () => {
    const menu = buildShellMenu({
      role: 'founder',
      networkItem: NETWORK_ITEM,
      canOpenStaffDashboard: true,
    });

    expect(labelsOf(menu)).not.toContain('Staff dashboard');
  });
});

describe('isCurrentPath', () => {
  it('is true for the page itself and for a page under it', () => {
    expect(isCurrentPath('/network', '/network')).toBe(true);
    expect(isCurrentPath('/network/past', '/network')).toBe(true);
  });

  it('is false for a page that only starts with the same letters', () => {
    expect(isCurrentPath('/networking', '/network')).toBe(false);
    expect(isCurrentPath('/dashboard', '/network')).toBe(false);
  });
});

describe('isCurrentMenuRow', () => {
  it('marks a row for its own page and for a page under it', () => {
    expect(isCurrentMenuRow('/network/past', SHELL_PATHS.network)).toBe(true);
    expect(isCurrentMenuRow('/settings', SHELL_PATHS.settings)).toBe(true);
    expect(isCurrentMenuRow('/settings', SHELL_PATHS.dashboard)).toBe(false);
  });

  it('marks the Staff dashboard row on a blocker’s own staff page (L2)', () => {
    expect(isCurrentMenuRow('/staff/dashboard', SHELL_PATHS.staffDashboard)).toBe(true);
    expect(isCurrentMenuRow('/staff/blockers/b-1', SHELL_PATHS.staffDashboard)).toBe(true);
  });

  it('does not mark the Staff dashboard row on a page that is not Volta’s', () => {
    expect(isCurrentMenuRow('/dashboard', SHELL_PATHS.staffDashboard)).toBe(false);
    expect(isCurrentMenuRow('/staffing', SHELL_PATHS.staffDashboard)).toBe(false);
  });

  it('does not mark the stand-in dashboard row on Volta’s pages', () => {
    expect(isCurrentMenuRow('/staff/dashboard', SHELL_PATHS.dashboard)).toBe(false);
  });
});

describe('pageNameFor', () => {
  it.each([
    [SHELL_PATHS.dashboard, 'Dashboard'],
    [SHELL_PATHS.monthlyUpdate, 'Monthly update'],
    [SHELL_PATHS.network, 'Founders Circle'],
    ['/network/blockers/new', 'Founders Circle'],
    [SHELL_PATHS.settings, 'Settings'],
    [SHELL_PATHS.staffDashboard, 'Staff dashboard'],
    ['/staff/blockers/b-1', 'Staff dashboard'],
  ])('names %s as "%s" in the top bar', (pathname, name) => {
    expect(pageNameFor(pathname)).toBe(name);
  });

  it('falls back to the product name for an address it does not know', () => {
    expect(pageNameFor('/somewhere-else')).toBe('Founder OS');
  });
});
