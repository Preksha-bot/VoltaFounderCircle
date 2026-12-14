/**
 * Text that only a screen reader gets.
 *
 * Used where the screen shows meaning by position or shape alone (a count badge, an icon) and
 * the words still need to be there for someone who cannot see it.
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './VisuallyHidden.module.css';

/** Props for {@link VisuallyHidden}. */
export interface VisuallyHiddenProps {
  /** The element to render. A `span` unless the content is a block. */
  readonly as?: 'span' | 'div';
  /** The text to hide from sight and keep for assistive technology. */
  readonly children: ReactNode;
}

/** Renders its children off-screen: read aloud, never seen, and taking no room in the layout. */
export function VisuallyHidden({ as = 'span', children }: VisuallyHiddenProps): ReactElement {
  const Element = as;
  return <Element className={styles.hidden}>{children}</Element>;
}
