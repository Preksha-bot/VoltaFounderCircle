'use client';

/**
 * STAND-IN. The frame of the stand-in Founder OS: the sidebar, the top bar and the content pane
 * (spec 09 Part B, "Page shell"). The real Founder OS has its own; this file goes with the
 * stand-in.
 *
 * A Client Component for two reasons only: the menu can be shown and hidden, and the top bar
 * names the page that is open. Everything it shows arrives as rendered slots, so no data and no
 * feature code crosses to the browser through it.
 *
 * How the menu shows and hides (spec 09 Part B):
 * - On a wide screen it is a column beside the page, shown until the button collapses it.
 * - Under 760px it is a drawer over the page that starts closed, and following a menu link
 *   closes it again. That needs no effect: the drawer is open only for the address it was
 *   opened on. The row of the page that is already open leaves the address as it is, so a tap
 *   on any link in the menu closes the drawer as well. The Escape key and a tap on the page
 *   behind it close it too.
 * Which of the two applies is the style sheet's decision (a media query), so each has its own
 * button, and the style sheet shows the one that fits the screen.
 */

import { usePathname } from 'next/navigation';
import {
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import { shellCopy } from '../copy';
import { pageNameFor } from '../menu';

import { joinClassNames } from './join-class-names';
import styles from './ShellFrame.module.css';
import { ShellIcon } from './ShellIcon';

/** The id of the content pane: where the "Skip to the page" link goes. */
const CONTENT_ID = 'page-content';

/** The id of the sidebar: what the two menu buttons control. */
const SIDEBAR_ID = 'shell-menu';

/** Props of `ShellFrame`. */
export interface ShellFrameProps {
  /** The sidebar's content: the menu and its foot, already rendered (`ShellMenu`). */
  readonly menu: ReactNode;
  /** What the top bar shows at its far right: who is signed in (`AccountLink`). */
  readonly account: ReactNode;
  /** The page. */
  readonly children: ReactNode;
}

/** Renders the stand-in Founder OS's frame around a page. The page sits in the one `<main>`. */
export function ShellFrame({ menu, account, children }: ShellFrameProps): ReactElement {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [drawerOpenedOn, setDrawerOpenedOn] = useState<string | null>(null);
  const isDrawerOpen = drawerOpenedOn === pathname;

  const closeDrawer = (): void => setDrawerOpenedOn(null);
  const closeDrawerOnEscape = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') closeDrawer();
  };
  // Spec 09 Part B: "tapping a menu item closes the drawer", the open page's own row included.
  const closeDrawerOnMenuLink = (event: MouseEvent<HTMLDivElement>): void => {
    if (event.target instanceof Element && event.target.closest('a') !== null) closeDrawer();
  };

  return (
    <div className={styles.frame} data-collapsed={isCollapsed} data-drawer-open={isDrawerOpen}>
      <a className={styles.skipLink} href={`#${CONTENT_ID}`}>
        {shellCopy.skipToContent}
      </a>

      <header className={styles.topBar}>
        <button
          type="button"
          className={joinClassNames(styles.menuButton, styles.wideOnly)}
          aria-label={shellCopy.menuToggle}
          aria-controls={SIDEBAR_ID}
          aria-expanded={!isCollapsed}
          onClick={() => setIsCollapsed((wasCollapsed) => !wasCollapsed)}
        >
          <ShellIcon name="menu" />
        </button>
        <button
          type="button"
          className={joinClassNames(styles.menuButton, styles.narrowOnly)}
          aria-label={shellCopy.menuToggle}
          aria-controls={SIDEBAR_ID}
          aria-expanded={isDrawerOpen}
          onClick={() => setDrawerOpenedOn(isDrawerOpen ? null : pathname)}
        >
          <ShellIcon name="menu" />
        </button>
        <span className={styles.separator} aria-hidden="true" />
        <span className={styles.pageName}>{pageNameFor(pathname)}</span>
        <div className={styles.account}>{account}</div>
      </header>

      {/* Not a landmark of its own: the menus inside it are (`ShellMenu` renders the `<nav>`s). */}
      <div
        id={SIDEBAR_ID}
        className={styles.sidebar}
        onKeyDown={closeDrawerOnEscape}
        onClick={closeDrawerOnMenuLink}
      >
        {menu}
      </div>

      {/* Closes the drawer when the page behind it is tapped. The keyboard uses Escape. */}
      <button
        type="button"
        className={styles.backdrop}
        aria-hidden="true"
        tabIndex={-1}
        onClick={closeDrawer}
      />

      <main id={CONTENT_ID} className={styles.content} tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
