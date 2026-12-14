/**
 * STAND-IN. The frame of one question on the monthly form, as the Founder OS draws it today
 * (Preksha's screenshot, 27 Nov): the label, the box, and the hint UNDER the box.
 *
 * The UI kit's `Field` puts its hint above the control (spec 02 B1 asks that for the blocker
 * box); the OS's own questions have theirs below, so the shell draws its own frame. The control
 * is passed as `children` with `id={controlId}` and, when there is a hint,
 * `aria-describedby={checkInHintId(controlId)}`.
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './CheckInField.module.css';

/** The id of a question's hint, for the control's `aria-describedby`. */
export function checkInHintId(controlId: string): string {
  return `${controlId}-hint`;
}

/** Props of `CheckInField`. */
export interface CheckInFieldProps {
  /** The `id` of the control inside, which the label points at. */
  readonly controlId: string;
  readonly label: string;
  /** Shown under the control. */
  readonly hint?: string;
  /** The control itself. */
  readonly children: ReactNode;
}

/** Renders the label, the control and the hint under it. */
export function CheckInField({
  controlId,
  label,
  hint,
  children,
}: CheckInFieldProps): ReactElement {
  return (
    <div className={styles.field}>
      <label htmlFor={controlId} className={styles.label}>
        {label}
      </label>
      {children}
      {hint !== undefined && (
        <p id={checkInHintId(controlId)} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}
