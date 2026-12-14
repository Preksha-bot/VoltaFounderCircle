/**
 * STAND-IN. A free-text question of the monthly form ("Where are you seeing traction?" and the
 * like), as the Founder OS draws it: label, a two-line box with a placeholder, no counter.
 *
 * Uncontrolled, filled from the saved draft: what the founder types stays in the open page until
 * Save or Submit.
 */

import type { ComponentProps, ReactElement } from 'react';

import { CheckInField, checkInHintId } from './CheckInField';
import styles from './CheckInField.module.css';
import { joinClassNames } from './join-class-names';

/** Props of `CheckInTextArea`. */
export interface CheckInTextAreaProps extends Omit<
  ComponentProps<'textarea'>,
  'className' | 'style' | 'id' | 'aria-describedby'
> {
  /** The control's name: the question's key in the update's answers. Also gives its id. */
  readonly name: string;
  readonly label: string;
  readonly hint?: string;
}

/** Renders the question with its box. */
export function CheckInTextArea({
  name,
  label,
  hint,
  rows = 2,
  ...textareaProps
}: CheckInTextAreaProps): ReactElement {
  const controlId = `monthly-update-${name}`;
  return (
    <CheckInField controlId={controlId} label={label} hint={hint}>
      <textarea
        {...textareaProps}
        id={controlId}
        name={name}
        rows={rows}
        className={joinClassNames(styles.control, styles.textarea)}
        aria-describedby={hint === undefined ? undefined : checkInHintId(controlId)}
      />
    </CheckInField>
  );
}
