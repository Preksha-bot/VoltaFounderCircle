/**
 * A boxed message about the screen it sits on: something saved, something to be aware of,
 * something that went wrong.
 *
 * An `error` notice is announced at once (`role="alert"`, phase2-code-standards section 5); the
 * other tones are announced politely (`role="status"`). Each tone has its own icon as well as
 * its own colour. For a quiet line of supporting text that needs no box, use `InlineMessage`.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import { Icon, type IconName } from './Icon';
import styles from './Notice.module.css';

/** What kind of message a notice carries. */
export type NoticeTone = 'info' | 'success' | 'warning' | 'error';

/** Props for {@link Notice}. */
export interface NoticeProps {
  /** The kind of message. Defaults to `info`. */
  readonly tone?: NoticeTone;
  /** An optional short title in heavier type above the message. */
  readonly title?: string;
  /** An optional control at the right, such as one small button. */
  readonly action?: ReactNode;
  /** The message. */
  readonly children: ReactNode;
}

const ICONS: Readonly<Record<NoticeTone, IconName>> = {
  info: 'info',
  success: 'check',
  warning: 'warning',
  error: 'error',
};

/** Renders a tinted box with an icon, the message, and an optional title and action. */
export function Notice({ tone = 'info', title, action, children }: NoticeProps): ReactElement {
  return (
    <div
      className={classNames(styles.notice, styles[tone])}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <span className={styles.icon}>
        <Icon name={ICONS[tone]} />
      </span>
      <div className={styles.content}>
        {title !== undefined && <p className={styles.title}>{title}</p>}
        <div>{children}</div>
      </div>
      {action !== undefined && <div className={styles.action}>{action}</div>}
    </div>
  );
}
