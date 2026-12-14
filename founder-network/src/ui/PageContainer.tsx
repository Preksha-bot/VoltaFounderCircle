/**
 * The centred column a page's content sits in, inside the app shell.
 *
 * Widths are the stand-in Founder OS's (spec 09, Part B): 880px by default, 688px for a form or
 * a single blocker, 1080px for the staff dashboard's table.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import styles from './PageContainer.module.css';

/** Props for {@link PageContainer}. */
export interface PageContainerProps {
  /** The column's greatest width. Defaults to `default` (880px). */
  readonly width?: 'default' | 'narrow' | 'wide';
  /** The page's content. */
  readonly children: ReactNode;
}

/** Renders a centred column with the page's padding. It is a `div`: the shell owns `<main>`. */
export function PageContainer({ width = 'default', children }: PageContainerProps): ReactElement {
  return <div className={classNames(styles.page, styles[width])}>{children}</div>;
}
