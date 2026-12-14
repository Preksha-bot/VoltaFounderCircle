/**
 * One small line of supporting text beside or under something: who can read a reply, what
 * happens after sharing, "Saved", or why a button did nothing.
 *
 * `error` is announced at once (`role="alert"`) and `success` politely (`role="status"`), since
 * both report the result of something the person just did. `muted` and `warning` are ordinary
 * text with no live role: they are part of the screen, not news. Every tone but `muted` has an
 * icon, so the meaning never rests on colour alone.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import { Icon, type IconName } from './Icon';
import styles from './InlineMessage.module.css';

/** What kind of line an inline message is. */
export type InlineMessageTone = 'muted' | 'success' | 'warning' | 'error';

/** Props for {@link InlineMessage}. */
export interface InlineMessageProps {
  /** The kind of line. Defaults to `muted`. */
  readonly tone?: InlineMessageTone;
  /** The text. */
  readonly children: ReactNode;
}

const ICONS: Readonly<Record<InlineMessageTone, IconName | null>> = {
  muted: null,
  success: 'check',
  warning: 'warning',
  error: 'error',
};

const ROLES: Readonly<Record<InlineMessageTone, 'alert' | 'status' | undefined>> = {
  muted: undefined,
  success: 'status',
  warning: undefined,
  error: 'alert',
};

/** Renders a single small line of text, with an icon for every tone but `muted`. */
export function InlineMessage({ tone = 'muted', children }: InlineMessageProps): ReactElement {
  const icon = ICONS[tone];
  return (
    <p className={classNames(styles.message, styles[tone])} role={ROLES[tone]}>
      {icon !== null && <Icon name={icon} />}
      <span>{children}</span>
    </p>
  );
}
