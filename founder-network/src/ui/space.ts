/**
 * The spacing steps a layout primitive (`Stack`, `Inline`) may use as its gap.
 *
 * Each step is one of the `--space-*` tokens in `src/app/globals.css`. Gaps are set by class,
 * not by inline style, so the list of steps is closed.
 */

import styles from './space.module.css';

/**
 * A step on the spacing scale, named after its token: `'3'` is `--space-3` (12px) and `'3h'`
 * is `--space-3h` (14px, half a step more). `'0'` means no gap.
 */
export type SpaceStep = '0' | '1' | '1h' | '2' | '2h' | '3' | '3h' | '4' | '5' | '6' | '7';

/** Returns the class that sets `gap` to the given step. */
export function gapClass(step: SpaceStep): string | undefined {
  return styles[`gap-${step}`];
}
