/**
 * STAND-IN. One row of the stand-in Founder OS's menu (spec 09 Part B, "Page shell"): a link to
 * a page of the prototype, the Founders Circle's own item (connection C4), or an inert stand-in
 * for a page the real Founder OS has and the prototype does not.
 */

import type { ReactElement } from 'react';

import { NetworkMenuItem } from '@/features/board';
import { VisuallyHidden } from '@/ui';

import { shellCopy } from '../copy';
import type { ShellMenuRow as ShellMenuRowView } from '../types';

import { ShellIcon, type ShellIconName } from './ShellIcon';
import styles from './ShellMenu.module.css';
import { ShellMenuLink } from './ShellMenuLink';

/** The icon of each menu row, by the row's id. */
const ICON_BY_ROW_ID: Readonly<Record<string, ShellIconName>> = {
  dashboard: 'dashboard',
  'sales-funnels': 'funnel',
  assumptions: 'assumptions',
  transcripts: 'transcripts',
  'your-updates': 'updates',
  network: 'network',
  'office-hours': 'office-hours',
  company: 'company',
  settings: 'settings',
  'staff-dashboard': 'staff-dashboard',
};

/** Props of `ShellMenuRow`. */
export interface ShellMenuRowProps {
  /** One row of `ShellView.menu`. */
  readonly row: ShellMenuRowView;
}

function iconOf(row: ShellMenuRowView): ReactElement | null {
  const name = ICON_BY_ROW_ID[row.id];
  return name === undefined ? null : <ShellIcon name={name} />;
}

/**
 * Renders one menu row.
 *
 * C4: the "Founders Circle" row is the host's own link around the board feature's
 * `NetworkMenuItem`, which draws the label and the count. That is the whole of the seam: the
 * real Founder OS wraps the same component in its own menu link.
 */
export function ShellMenuRow({ row }: ShellMenuRowProps): ReactElement {
  if (row.kind === 'network') {
    return (
      <ShellMenuLink href={row.item.href} icon={iconOf(row)}>
        <NetworkMenuItem item={row.item} />
      </ShellMenuLink>
    );
  }
  if (row.kind === 'link') {
    return (
      <ShellMenuLink href={row.href} icon={iconOf(row)}>
        {row.label}
      </ShellMenuLink>
    );
  }
  // A page the real Founder OS has and the prototype does not: shown, and does nothing.
  return (
    <span className={styles.inertRow}>
      {iconOf(row)}
      <span className={styles.label}>
        {row.label}
        <VisuallyHidden>, {shellCopy.inertMenuItem}</VisuallyHidden>
      </span>
    </span>
  );
}
