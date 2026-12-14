/**
 * The bare, centred page behind the three no-login email actions: stopping the email,
 * "Not this time", and "Did you and … talk?" (spec 07, A1.3 to A1.8).
 *
 * It has no app shell and no menu, because the person is not signed in. It shows a title, one
 * line, and one button slot. It renders no script of its own and submits nothing by itself:
 * opening the page must never count as an answer, so only the button in the `action` slot (a
 * form's submit button) records anything.
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './ConfirmLayout.module.css';

/** Props for {@link ConfirmLayout}. */
export interface ConfirmLayoutProps {
  /** The page's title, rendered as the `<h1>`. */
  readonly title: string;
  /** The one line under the title: the answer about to be recorded, or what was recorded. */
  readonly children: ReactNode;
  /** The one button, usually a form with a submit `Button`. Left out once the answer is saved. */
  readonly action?: ReactNode;
  /** Optional small print at the bottom, such as who the email came from. */
  readonly footer?: ReactNode;
}

/** Renders a centred panel as the page's `<main>`, with a title, a line and one action. */
export function ConfirmLayout({
  title,
  children,
  action,
  footer,
}: ConfirmLayoutProps): ReactElement {
  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.body}>{children}</div>
        {action !== undefined && <div className={styles.action}>{action}</div>}
      </div>
      {footer !== undefined && <div className={styles.footer}>{footer}</div>}
    </main>
  );
}
