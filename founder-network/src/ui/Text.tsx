/**
 * A run of text in one of the product's sizes and tones.
 *
 * Covers the lines every card is made of (a blocker's headline, its wording, the muted meta
 * line under it), so features do not each write their own font rules.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import styles from './Text.module.css';

/** Props for {@link Text}. */
export interface TextProps {
  /** The element to render. Defaults to `p`; use `span` inside another line of text. */
  readonly as?: 'p' | 'span' | 'div';
  /**
   * The size: `xs` 12px (meta lines), `sm` 13px, `md` 14px (the default, body), `lg` 15px
   * (a blocker's text in a list), `xl` 17px (a blocker's text on its own page).
   */
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** The colour: the default text colour, or `soft`, `muted` and `faint` in falling strength. */
  readonly tone?: 'default' | 'soft' | 'muted' | 'faint';
  /** The weight. Defaults to `regular`. */
  readonly weight?: 'regular' | 'medium' | 'semibold';
  /**
   * Keep the line breaks the writer typed. For text a founder wrote: a blocker's wording, a
   * reply, a "What helped?" line.
   */
  readonly preserveLineBreaks?: boolean;
  /** The text. */
  readonly children: ReactNode;
}

/** Renders text with the chosen size, tone and weight. Long words wrap instead of overflowing. */
export function Text({
  as = 'p',
  size = 'md',
  tone = 'default',
  weight = 'regular',
  preserveLineBreaks = false,
  children,
}: TextProps): ReactElement {
  const Element = as;
  return (
    <Element
      className={classNames(
        styles.text,
        styles[`size-${size}`],
        styles[`tone-${tone}`],
        styles[`weight-${weight}`],
        preserveLineBreaks && styles.preserve,
      )}
    >
      {children}
    </Element>
  );
}
