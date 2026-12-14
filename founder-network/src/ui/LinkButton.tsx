/**
 * A link drawn as a button.
 *
 * For anything that takes the founder somewhere: another page of ours, or an outside tool opened
 * as a link (Slack, an email draft, a booking page). It renders an `<a>` through `next/link`,
 * so it is a link to assistive technology and to the keyboard. For an action, use `Button`.
 */

import Link from 'next/link';
import type { ReactElement, ReactNode } from 'react';

import { buttonClassName, type ButtonSize, type ButtonVariant } from './button-style';

/** Props for {@link LinkButton}. */
export interface LinkButtonProps {
  /** Where the link goes: a path of ours, or a full `https:`, `mailto:` or `slack:` address. */
  readonly href: string;
  /** The look. Defaults to `secondary`. */
  readonly variant?: ButtonVariant;
  /** The size. Defaults to `md`. */
  readonly size?: ButtonSize;
  /** Stretch to the width of the container. */
  readonly fullWidth?: boolean;
  /**
   * Open in a new tab, without handing the opened page a reference back to ours. For outside
   * tools, so the founder does not lose their place in the OS.
   */
  readonly opensInNewTab?: boolean;
  /** An accessible name, when the visible label alone would not say where the link goes. */
  readonly ariaLabel?: string;
  /** The link's label. */
  readonly children: ReactNode;
}

/** Renders a `next/link` anchor with a button's look. */
export function LinkButton({
  href,
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  opensInNewTab = false,
  ariaLabel,
  children,
}: LinkButtonProps): ReactElement {
  return (
    <Link
      href={href}
      className={buttonClassName({ variant, size, fullWidth })}
      aria-label={ariaLabel}
      target={opensInNewTab ? '_blank' : undefined}
      rel={opensInNewTab ? 'noopener noreferrer' : undefined}
    >
      {children}
    </Link>
  );
}
