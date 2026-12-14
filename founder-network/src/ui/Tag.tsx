/**
 * A label pill, a little larger than a `Badge`, for what something is about: most often a
 * topic on a blocker, an answer or a preview card (wrap a `TopicLabel` in it).
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './Tag.module.css';

/** Props for {@link Tag}. */
export interface TagProps {
  /** The tag's text. */
  readonly children: ReactNode;
}

/** Renders its children as an outlined pill. The text may wrap on a narrow screen. */
export function Tag({ children }: TagProps): ReactElement {
  return <span className={styles.tag}>{children}</span>;
}
