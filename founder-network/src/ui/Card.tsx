/**
 * The bordered container most content sits in.
 *
 * Three looks from the stand-in Founder OS (spec 09, Part B): the padded section card, the
 * tighter list-item card (a blocker, an answer, a directory entry), and the quiet grey panel the
 * founder's own blockers sit in.
 */

import { useId, type ReactElement, type ReactNode } from 'react';

import styles from './Card.module.css';
import { classNames } from './class-names';

/** Props for {@link Card}. */
export interface CardProps {
  /**
   * The look. `section` (the default) is the padded white card; `item` is the tighter white
   * card used in lists; `quiet` is the grey panel for the founder's own blockers.
   */
  readonly variant?: 'section' | 'item' | 'quiet';
  /**
   * The element to render. Use `li` inside a list, `article` for a self-contained item, and
   * `section` for a titled part of a page. Defaults to `div`.
   */
  readonly as?: 'div' | 'section' | 'article' | 'li';
  /** An optional title at the top of the card. When given, it names the card for screen readers. */
  readonly heading?: ReactNode;
  /** The heading's level in the page outline. Defaults to 2. */
  readonly headingLevel?: 2 | 3 | 4;
  /** Controls placed at the right of the heading, such as one small button. */
  readonly headingActions?: ReactNode;
  /** Optional content under a hairline at the bottom, such as the card's buttons. */
  readonly footer?: ReactNode;
  /** The card's content. */
  readonly children: ReactNode;
}

/** Renders a bordered container with optional heading and footer slots. */
export function Card({
  variant = 'section',
  as = 'div',
  heading,
  headingLevel = 2,
  headingActions,
  footer,
  children,
}: CardProps): ReactElement {
  const headingId = useId();
  const Element = as;
  const Heading = `h${headingLevel}` as const;
  const hasHeading = heading !== undefined;
  return (
    <Element
      className={classNames(styles.card, styles[variant])}
      aria-labelledby={hasHeading && as !== 'div' ? headingId : undefined}
    >
      {hasHeading && (
        <div className={styles.header}>
          <Heading id={headingId} className={styles.heading}>
            {heading}
          </Heading>
          {headingActions !== undefined && <div className={styles.actions}>{headingActions}</div>}
        </div>
      )}
      <div className={styles.body}>{children}</div>
      {footer !== undefined && <div className={styles.footer}>{footer}</div>}
    </Element>
  );
}
