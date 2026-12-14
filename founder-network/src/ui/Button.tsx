/**
 * The button every screen uses for an action.
 *
 * Renders a real `<button>` (phase2-code-standards, section 5: buttons are buttons, links are
 * links). For navigation drawn as a button, use `LinkButton`.
 */

import type { ComponentProps, ReactElement, ReactNode } from 'react';

import { buttonClassName, type ButtonSize, type ButtonVariant } from './button-style';

/**
 * Props for {@link Button}. Every native `<button>` attribute is accepted as well (`onClick`,
 * `name`, `value`, `formAction`, `aria-*`, `ref`), except `className` and `style`.
 */
export interface ButtonProps extends Omit<ComponentProps<'button'>, 'className' | 'style'> {
  /** The look. Defaults to `secondary`; a screen has at most one `primary`. */
  readonly variant?: ButtonVariant;
  /** The size. Defaults to `md`. */
  readonly size?: ButtonSize;
  /** Stretch to the width of the container. */
  readonly fullWidth?: boolean;
  /**
   * The action is running. The button is disabled, marked busy for assistive technology, and
   * shows `pendingLabel` when one is given. This is what stops a second press while a save is
   * on its way.
   */
  readonly pending?: boolean;
  /** The wording shown while `pending`, from the feature's `copy.ts`. */
  readonly pendingLabel?: string;
  /** The button's label. */
  readonly children: ReactNode;
}

/**
 * Renders a `<button>`. Its `type` defaults to `"button"`, so a button inside a form submits it
 * only when `type="submit"` is passed.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  pending = false,
  pendingLabel,
  type = 'button',
  disabled = false,
  children,
  ...buttonProps
}: ButtonProps): ReactElement {
  return (
    <button
      {...buttonProps}
      type={type}
      className={buttonClassName({ variant, size, fullWidth })}
      disabled={disabled || pending}
      aria-busy={pending ? true : undefined}
    >
      {pending && pendingLabel !== undefined ? pendingLabel : children}
    </button>
  );
}
