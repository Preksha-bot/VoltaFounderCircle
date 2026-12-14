/**
 * Vertical layout primitive: children one under another with an even gap.
 *
 * Screens are built by nesting `Stack` and `Inline`, so no feature needs its own spacing rules.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import { gapClass, type SpaceStep } from './space';
import styles from './Stack.module.css';

/** Props for {@link Stack}. */
export interface StackProps {
  /** The gap between children, as a step on the spacing scale. Defaults to `'4'` (16px). */
  readonly gap?: SpaceStep;
  /** How children sit across the stack. `stretch` (the default) makes them full width. */
  readonly align?: 'stretch' | 'start' | 'center' | 'end';
  /** The element to render. `ul` and `ol` keep their list role and lose their bullets. */
  readonly as?: 'div' | 'ul' | 'ol';
  /** The stacked content. With `ul` or `ol`, each child must be an `li`. */
  readonly children: ReactNode;
}

/** Lays its children out in a column with one gap between them. */
export function Stack({
  gap = '4',
  align = 'stretch',
  as = 'div',
  children,
}: StackProps): ReactElement {
  const Element = as;
  return (
    <Element
      className={classNames(styles.stack, styles[align], gapClass(gap))}
      role={as === 'div' ? undefined : 'list'}
    >
      {children}
    </Element>
  );
}
