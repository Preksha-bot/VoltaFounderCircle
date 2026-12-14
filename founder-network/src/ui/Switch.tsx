/**
 * An on/off switch with its label.
 *
 * Used in the settings section: one switch for each part of the weekly email, one for the whole
 * email, and the directory switch (spec 01, E-3 and P-10).
 *
 * It is a native checkbox with the `switch` role, so it works in a plain form (`name`,
 * `defaultChecked`) with no script, and controlled (`checked`, `onChange`) from a Client
 * Component. On and off are shown by the knob's position as well as the track's colour.
 */

import { useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';

import styles from './Switch.module.css';

/**
 * Props for {@link Switch}. Every native checkbox attribute is accepted as well (`name`,
 * `checked`, `defaultChecked`, `onChange`, `disabled`, `value`, `ref`), except `className`,
 * `style`, `type`, `role`, `children` and `aria-describedby`.
 */
export interface SwitchProps extends Omit<
  ComponentProps<'input'>,
  'className' | 'style' | 'type' | 'role' | 'children' | 'aria-describedby'
> {
  /** What the switch turns on or off. */
  readonly label: ReactNode;
  /** An optional line under the label saying what the setting does. */
  readonly hint?: ReactNode;
}

/** Renders a labelled checkbox drawn as a switch. The whole row is the touch target. */
export function Switch({ label, hint, id, ...inputProps }: SwitchProps): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const hasHint = hint !== undefined;
  return (
    <div className={styles.switch}>
      <label htmlFor={controlId} className={styles.row}>
        <span className={styles.label}>{label}</span>
        <input
          {...inputProps}
          id={controlId}
          type="checkbox"
          role="switch"
          className={styles.input}
          aria-describedby={hasHint ? hintId : undefined}
        />
      </label>
      {hasHint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}
