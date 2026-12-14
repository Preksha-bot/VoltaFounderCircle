/**
 * The small "back to where you came from" link above a page title, as on a blocker's own page
 * or the past-blockers list.
 */

import Link from 'next/link';
import type { ReactElement, ReactNode } from 'react';

import styles from './BackLink.module.css';
import { Icon } from './Icon';

/** Props for {@link BackLink}. */
export interface BackLinkProps {
  /** The page to go back to. */
  readonly href: string;
  /** The link's words, naming that page. */
  readonly children: ReactNode;
}

/** Renders a small muted link with a left arrow. Pass it to `PageHeader`'s `back` slot. */
export function BackLink({ href, children }: BackLinkProps): ReactElement {
  return (
    <Link href={href} className={styles.back}>
      <Icon name="arrow-left" />
      <span>{children}</span>
    </Link>
  );
}
