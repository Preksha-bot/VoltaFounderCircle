/**
 * The looks a button can take, shared by `Button` (a real `<button>`) and `LinkButton`
 * (a link drawn as a button), so the two cannot drift apart.
 *
 * Styles follow the stand-in Founder OS (spec 09, Part B): black primary, white outlined
 * secondary, transparent quiet, red-on-white danger, and an underlined text-link look.
 */

import styles from './Button.module.css';
import { classNames } from './class-names';

/**
 * How a button looks.
 * - `primary`: the one main action on a screen (black).
 * - `secondary`: any other action (white with a hairline).
 * - `quiet`: a low-key action (no border until hovered).
 * - `danger`: an action that removes something (red text).
 * - `link`: an action that reads as a text link inside a sentence or a row.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'link';

/** How tall a button is on a mouse-driven screen. On touch screens every size is at least 44px. */
export type ButtonSize = 'md' | 'sm' | 'xs';

/** The options that decide a button's classes. */
export interface ButtonStyleOptions {
  readonly variant: ButtonVariant;
  readonly size: ButtonSize;
  readonly fullWidth: boolean;
}

/** Returns the class names for a button with the given look. */
export function buttonClassName({ variant, size, fullWidth }: ButtonStyleOptions): string {
  return classNames(styles.button, styles[variant], styles[size], fullWidth && styles.fullWidth);
}
