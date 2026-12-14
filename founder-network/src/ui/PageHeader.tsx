/**
 * The top of a page: its one `<h1>`, an optional lead line, and optional actions.
 *
 * Every page inside the shell starts with one, so each has exactly one first-level heading.
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './PageHeader.module.css';

/** Props for {@link PageHeader}. */
export interface PageHeaderProps {
  /** The page's title, rendered as the `<h1>`. */
  readonly title: string;
  /** An optional line under the title saying what the page is for. */
  readonly lead?: ReactNode;
  /** Optional controls at the right of the title (under it on a narrow screen). */
  readonly actions?: ReactNode;
  /** An optional `BackLink` shown above the title. */
  readonly back?: ReactNode;
}

/** Renders the page title with its optional back link, lead line and actions. */
export function PageHeader({ title, lead, actions, back }: PageHeaderProps): ReactElement {
  return (
    <header className={styles.header}>
      {back !== undefined && <div className={styles.back}>{back}</div>}
      <div className={styles.row}>
        <div className={styles.text}>
          <h1 className={styles.title}>{title}</h1>
          {lead !== undefined && <p className={styles.lead}>{lead}</p>}
        </div>
        {actions !== undefined && <div className={styles.actions}>{actions}</div>}
      </div>
    </header>
  );
}
