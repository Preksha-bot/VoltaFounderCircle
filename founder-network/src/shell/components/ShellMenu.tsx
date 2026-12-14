/**
 * STAND-IN. What the stand-in Founder OS's sidebar holds (spec 09 Part B, "Page shell"): the
 * head, the OS's own menu with the Founders Circle's item at the end (connection C4), and the
 * foot with who is signed in and "Sign out".
 *
 * Since 27 Nov (Preksha) the sidebar looks as it would in production: the two tool pages,
 * `/prototype/emails` and `/prototype/controls`, are no longer listed here and are reached by
 * their address.
 *
 * The real Founder OS has its own menu. What carries over is one row: the board feature's
 * `NetworkMenuItem`, wrapped in the host's own link to `item.href` (`ShellMenuRow`).
 *
 * A Server Component. The only parts that run in the browser are the links, which mark the
 * current page (`ShellMenuLink`).
 */

import type { ReactElement } from 'react';

import { Button, VisuallyHidden } from '@/ui';

import { signOutFromForm } from '../actions';
import { shellCopy } from '../copy';
import type { ShellView } from '../types';

import { ShellIcon } from './ShellIcon';
import styles from './ShellMenu.module.css';
import { ShellMenuRow } from './ShellMenuRow';

/** Props of `ShellMenu`. */
export interface ShellMenuProps {
  /** From `getShellView(ctx)`. */
  readonly view: ShellView;
}

/**
 * Renders the sidebar for the signed-in person.
 *
 * - The menu rows come from `view.menu`, in order. The "Founders Circle" row is in it only when
 *   the board feature gave an item (C4; I3; spec 08 H6), and "Staff dashboard" only for Volta
 *   staff and coaches (C7).
 * - The "Founders Circle" row is the last one and sits under a thin line with a little space
 *   above it, so it reads as apart from the OS's own rows (Preksha, 11 Dec). Nothing else of the
 *   sidebar's look changes.
 * - "Sign out" is a plain form on the shell's own Server Action, so it works with no script.
 */
export function ShellMenu({ view }: ShellMenuProps): ReactElement {
  return (
    <>
      <p className={styles.head}>{shellCopy.sidebarHead}</p>

      <nav className={styles.menu} aria-label={shellCopy.menuLabel}>
        <ul className={styles.rows}>
          {view.menu.map((row) => (
            <li key={row.id} className={row.kind === 'network' ? styles.apart : undefined}>
              <ShellMenuRow row={row} />
            </li>
          ))}
        </ul>
      </nav>

      <div className={styles.foot}>
        <p className={styles.person}>
          <VisuallyHidden>{shellCopy.accountLabel} </VisuallyHidden>
          <span className={styles.personName}>{view.fullName}</span>
          <span className={styles.personAccount}>{view.accountLine}</span>
        </p>
        <form action={signOutFromForm}>
          <Button type="submit" variant="quiet" size="sm" fullWidth>
            <ShellIcon name="sign-out" />
            {shellCopy.signOut}
          </Button>
        </form>
      </div>
    </>
  );
}
