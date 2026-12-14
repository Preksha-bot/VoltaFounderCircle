/**
 * Horizontal layout primitive: children side by side with an even gap, wrapping onto a new
 * line when a narrow screen runs out of room.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import styles from './Inline.module.css';
import { gapClass, type SpaceStep } from './space';

/** Props for {@link Inline}. */
export interface InlineProps {
  /** The gap between children, as a step on the spacing scale. Defaults to `'2'` (8px). */
  readonly gap?: SpaceStep;
  /** How children line up top to bottom. Defaults to `center`. */
  readonly align?: 'start' | 'center' | 'end' | 'baseline';
  /** How children are spread left to right. `between` pushes the first and last to the edges. */
  readonly justify?: 'start' | 'center' | 'end' | 'between';
  /** Let children wrap onto further lines. On by default, so a row never overflows at 360px. */
  readonly wrap?: boolean;
  /**
   * Make the children share the row's width equally (each wrapping to its own line when it
   * would get too narrow). For a search box beside a filter, or a row of time buttons.
   */
  readonly grow?: boolean;
  /** The element to render. `ul` and `ol` keep their list role and lose their bullets. */
  readonly as?: 'div' | 'span' | 'ul' | 'ol';
  /** The content of the row. With `ul` or `ol`, each child must be an `li`. */
  readonly children: ReactNode;
}

/** Lays its children out in a row with one gap between them. */
export function Inline({
  gap = '2',
  align = 'center',
  justify = 'start',
  wrap = true,
  grow = false,
  as = 'div',
  children,
}: InlineProps): ReactElement {
  const Element = as;
  const isList = as === 'ul' || as === 'ol';
  return (
    <Element
      className={classNames(
        styles.inline,
        styles[`align-${align}`],
        styles[`justify-${justify}`],
        wrap && styles.wrap,
        grow && styles.grow,
        gapClass(gap),
      )}
      role={isList ? 'list' : undefined}
    >
      {children}
    </Element>
  );
}
