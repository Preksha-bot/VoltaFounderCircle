/**
 * A small pill for a state or a count: how a past blocker ended, "new", a number beside a title.
 *
 * The tone adds colour, but the words inside carry the meaning: never rely on the tone alone.
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './Badge.module.css';
import { classNames } from './class-names';

/**
 * A badge's colouring.
 * - `neutral`: grey fill, for a plain state.
 * - `outline`: white with a hairline.
 * - `dark`: black with white text, for a count that wants attention.
 * - `success`, `warning`, `danger`: green, amber and red.
 */
export type BadgeTone = 'neutral' | 'outline' | 'dark' | 'success' | 'warning' | 'danger';

/** Props for {@link Badge}. */
export interface BadgeProps {
  /** The colouring. Defaults to `neutral`. */
  readonly tone?: BadgeTone;
  /** The badge's short text. */
  readonly children: ReactNode;
}

/** Renders a short piece of text as a pill. */
export function Badge({ tone = 'neutral', children }: BadgeProps): ReactElement {
  return <span className={classNames(styles.badge, styles[tone])}>{children}</span>;
}
