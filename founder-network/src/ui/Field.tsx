/**
 * The frame around one form control: its label, an always-visible hint, and its error.
 *
 * `TextInput`, `TextArea` and `Select` already include it. Use `Field` directly only to wrap a
 * control of your own, and give that control `id={controlId}` and
 * `aria-describedby={fieldDescribedBy(controlId, ...)}` so the hint and error are read with it.
 *
 * The hint sits above the control, not inside it as a placeholder: spec 02 (B1) asks for a hint
 * that stays visible while the founder types.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import styles from './Field.module.css';
import { fieldErrorId, fieldHintId } from './field-ids';
import { Icon } from './Icon';
import hiddenStyles from './VisuallyHidden.module.css';

/** Props for {@link Field}. */
export interface FieldProps {
  /** The `id` of the control inside, which the label points at. */
  readonly controlId: string;
  /** The label. Every control has one (phase2-code-standards, section 5). */
  readonly label: ReactNode;
  /** Keep the label for screen readers and hide it from sight, when the screen already says it. */
  readonly labelHidden?: boolean;
  /** A short mark after the label for a field that may be left empty, such as "optional". */
  readonly optionalMark?: string;
  /** Guidance shown above the control at all times. */
  readonly hint?: ReactNode;
  /** What is wrong with the value. Announced as soon as it appears. */
  readonly error?: ReactNode;
  /** Small text at the bottom right, under the control, such as a character counter. */
  readonly footnote?: ReactNode;
  /** The control itself. */
  readonly children: ReactNode;
}

/** Renders a label, a hint, the control passed as children, and an error, wired by id. */
export function Field({
  controlId,
  label,
  labelHidden = false,
  optionalMark,
  hint,
  error,
  footnote,
  children,
}: FieldProps): ReactElement {
  return (
    <div className={styles.field}>
      <label
        htmlFor={controlId}
        className={classNames(styles.label, labelHidden && hiddenStyles.hidden)}
      >
        {label}
        {optionalMark !== undefined && <span className={styles.optional}> {optionalMark}</span>}
      </label>
      {hint !== undefined && (
        <p id={fieldHintId(controlId)} className={styles.hint}>
          {hint}
        </p>
      )}
      {children}
      {footnote !== undefined && <div className={styles.footnote}>{footnote}</div>}
      {error !== undefined && (
        <p id={fieldErrorId(controlId)} className={styles.error} role="alert">
          <Icon name="error" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
