'use client';

/**
 * PROTOTYPE ONLY. The submit button of one control's form on the controls page.
 *
 * The one Client Component of the page, and only for this: while its form's Server Action runs
 * (a job or a reset takes a moment) the button is disabled and says so, which is what stops a
 * second press. With no script the form still submits and the button simply stays as it is.
 */

import type { ReactElement } from 'react';
import { useFormStatus } from 'react-dom';

import { Button, type ButtonVariant } from '@/ui';

/** Props of `SubmitButton`. Plain strings only: they cross to the browser. */
export interface SubmitButtonProps {
  /** The button's label. */
  readonly children: string;
  /** What the button says while its form's action runs. */
  readonly pendingLabel: string;
  /** The look. Defaults to the kit's `secondary`. */
  readonly variant?: ButtonVariant;
  /** A fuller name for a screen reader, when several buttons on the page share one label. */
  readonly ariaLabel?: string;
}

/** Renders a submit button that follows the state of the `<form>` it sits in. */
export function SubmitButton({
  children,
  pendingLabel,
  variant,
  ariaLabel,
}: SubmitButtonProps): ReactElement {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      pending={pending}
      pendingLabel={pendingLabel}
      aria-label={ariaLabel}
    >
      {children}
    </Button>
  );
}
