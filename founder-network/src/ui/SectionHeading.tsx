/**
 * A heading inside a page: the title of a section, or the small upper-case label over a group
 * of cards ("You've been there", "Newest first").
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import styles from './SectionHeading.module.css';

/** Props for {@link SectionHeading}. */
export interface SectionHeadingProps {
  /** The heading's level in the page outline. Defaults to 2. The look does not depend on it. */
  readonly level?: 2 | 3 | 4;
  /**
   * `section` (the default) is the 15px section title; `label` is the tiny upper-case label
   * used over a group inside a section.
   */
  readonly variant?: 'section' | 'label';
  /** An `id`, so a region or a list can point at this heading with `aria-labelledby`. */
  readonly id?: string;
  /** Optional small muted text after the heading, such as a count. */
  readonly aside?: ReactNode;
  /** Optional controls at the right of the heading. */
  readonly actions?: ReactNode;
  /** The heading's words. */
  readonly children: ReactNode;
}

/** Renders an `<h2>` to `<h4>` with an optional aside and actions on the same line. */
export function SectionHeading({
  level = 2,
  variant = 'section',
  id,
  aside,
  actions,
  children,
}: SectionHeadingProps): ReactElement {
  const Heading = `h${level}` as const;
  return (
    <div className={styles.row}>
      <div className={styles.text}>
        <Heading id={id} className={classNames(styles.heading, styles[variant])}>
          {children}
        </Heading>
        {aside !== undefined && <span className={styles.aside}>{aside}</span>}
      </div>
      {actions !== undefined && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
