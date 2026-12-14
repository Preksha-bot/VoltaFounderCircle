/**
 * What a list shows when it has nothing in it: no blockers to help with, no answers found, no
 * past blockers yet.
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './EmptyState.module.css';

/** Props for {@link EmptyState}. */
export interface EmptyStateProps {
  /** The one line that says the list is empty. */
  readonly title: string;
  /** An optional sentence on what will appear here, or what to do next. */
  readonly children?: ReactNode;
  /** An optional control, such as a link to add the first item. */
  readonly action?: ReactNode;
}

/** Renders a centred, dashed box with a title and optional text and action. */
export function EmptyState({ title, children, action }: EmptyStateProps): ReactElement {
  return (
    <div className={styles.empty}>
      <p className={styles.title}>{title}</p>
      {children !== undefined && <div>{children}</div>}
      {action !== undefined && <div className={styles.action}>{action}</div>}
    </div>
  );
}
