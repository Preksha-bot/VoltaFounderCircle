/**
 * Tabs that are links.
 *
 * The network page's three tabs are driven by the `?tab=` search parameter (ARCHITECTURE,
 * section 6), so each tab is a link to the same page and the page decides which panel to
 * render. That keeps this a Server Component, makes every tab an address that can be opened or
 * shared, and works with no script.
 *
 * Because they are links, they are marked up as navigation with `aria-current` on the open one,
 * not as an ARIA tablist (which would promise arrow-key behaviour links do not have).
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import { classNames } from './class-names';
import styles from './Tabs.module.css';
import { VisuallyHidden } from './VisuallyHidden';

/** One tab in {@link Tabs}. */
export interface TabItem {
  /** A stable name for the tab, compared with `currentId`. */
  readonly id: string;
  /** The address the tab opens, such as `/network?tab=find`. */
  readonly href: string;
  /** The tab's words. */
  readonly label: string;
  /** An optional number shown in a badge after the label, such as how many blockers wait. */
  readonly count?: number;
  /**
   * What the number means, as a sentence for a screen reader ("3 blockers you may be able to
   * help with"). With it the bare number is hidden from a screen reader, which would otherwise
   * read the tab as "How can I help? 3".
   */
  readonly countLabel?: string;
}

/** Props for {@link Tabs}. */
export interface TabsProps {
  /** A name for the set of tabs, read by screen readers ("Founders Circle sections"). */
  readonly label: string;
  /** The tabs, in order. */
  readonly items: readonly TabItem[];
  /** The `id` of the tab whose panel is on screen. */
  readonly currentId: string;
}

/**
 * Renders a tab's number. With a label the number is for the eye and the sentence for a screen
 * reader; without one the number is read as it is.
 */
function TabCount({ count, label }: { count: number; label: string | undefined }): ReactElement {
  if (label === undefined) return <span className={styles.count}>{count}</span>;
  return (
    <span className={styles.count}>
      <span aria-hidden="true">{count}</span>
      <VisuallyHidden>{label}</VisuallyHidden>
    </span>
  );
}

/** Renders a segmented strip of links, the current one raised and marked `aria-current`. */
export function Tabs({ label, items, currentId }: TabsProps): ReactElement {
  return (
    <nav aria-label={label} className={styles.tabs}>
      <ul role="list" className={styles.strip}>
        {items.map((item) => {
          const isCurrent = item.id === currentId;
          return (
            <li key={item.id} className={styles.item}>
              <Link
                href={item.href}
                aria-current={isCurrent ? 'page' : undefined}
                className={classNames(styles.tab, isCurrent && styles.current)}
              >
                {item.label}
                {item.count !== undefined && (
                  <TabCount count={item.count} label={item.countLabel} />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
