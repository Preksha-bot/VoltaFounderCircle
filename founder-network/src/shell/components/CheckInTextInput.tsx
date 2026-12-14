/**
 * STAND-IN. A one-line question of the monthly form (the two numbers of the "Residency
 * Check-In"), as the Founder OS draws it: label, box with a placeholder, hint under the box.
 *
 * Uncontrolled, filled from the saved draft: what the founder types stays in the open page until
 * Save or Submit. Every native `<input>` attribute may be passed (`required`, `pattern`,
 * `inputMode`, `title`); the browser checks them when the form's submit button is pressed.
 */

import type { ComponentProps, ReactElement } from 'react';

import { CheckInField, checkInHintId } from './CheckInField';
import styles from './CheckInField.module.css';

/** Props of `CheckInTextInput`. */
export interface CheckInTextInputProps extends Omit<
  ComponentProps<'input'>,
  'className' | 'style' | 'id' | 'aria-describedby'
> {
  /** The control's name: the question's key in the update's answers. Also gives its id. */
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
}

/** Renders the question with its box. */
export function CheckInTextInput({
  name,
  label,
  hint,
  type = 'text',
  ...inputProps
}: CheckInTextInputProps): ReactElement {
  const controlId = `monthly-update-${name}`;
  return (
    <CheckInField controlId={controlId} label={label} hint={hint}>
      <input
        {...inputProps}
        id={controlId}
        name={name}
        type={type}
        className={styles.control}
        aria-describedby={hint === undefined ? undefined : checkInHintId(controlId)}
      />
    </CheckInField>
  );
}
