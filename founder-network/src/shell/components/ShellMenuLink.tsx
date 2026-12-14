'use client';

/**
 * STAND-IN. One link of the stand-in Founder OS's menu, marked as the current page when it is
 * (spec 09 Part B: "active item background ..., weight 500").
 *
 * A Client Component only because the current address is known in the browser. What it shows
 * arrives already rendered, so the Founders Circle's own menu item (connection C4) passes
 * through it untouched.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactElement, ReactNode } from 'react';

import { isCurrentMenuRow } from '../menu';

import styles from './ShellMenu.module.css';

/** Props of `ShellMenuLink`. */
export interface ShellMenuLinkProps {
  /** Where the row leads. */
  readonly href: string;
  /** The row's icon, already rendered. */
  readonly icon: ReactNode;
  /** The row's label, already rendered. */
  readonly children: ReactNode;
}

/**
 * Renders a menu row as a link. The current page is marked with `aria-current="page"`, which
 * the style sheet also uses, so the mark is never colour alone. A page under the row's own, and
 * for "Staff dashboard" a blocker's own page (L2), marks the row too (`isCurrentMenuRow`).
 */
export function ShellMenuLink({ href, icon, children }: ShellMenuLinkProps): ReactElement {
  const pathname = usePathname();
  return (
    <Link
      href={href}
      className={styles.row}
      aria-current={isCurrentMenuRow(pathname, href) ? 'page' : undefined}
    >
      {icon}
      <span className={styles.label}>{children}</span>
    </Link>
  );
}
