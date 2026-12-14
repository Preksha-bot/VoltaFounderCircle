/**
 * A one-line text field with its label, hint and error.
 *
 * Used for the search box in Find help, a contact detail in settings, and the optional
 * one-line fields on the help screens.
 */

import { useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';

import { Field } from './Field';
import styles from './Field.module.css';
import { fieldDescribedBy } from './field-ids';

/**
 * Props for {@link TextInput}. Every native `<input>` attribute is accepted as well (`name`,
 * `type`, `value`, `defaultValue`, `onChange`, `required`, `autoComplete`, `maxLength`, `ref`),
 * except `className`, `style` and the two ARIA attributes this component sets itself.
 */
export interface TextInputProps extends Omit<
  ComponentProps<'input'>,
  'className' | 'style' | 'aria-describedby' | 'aria-invalid'
> {
  /** The label. */
  readonly label: ReactNode;
  /** Keep the label for screen readers and hide it from sight. */
  readonly labelHidden?: boolean;
  /** A short mark after the label for a field that may be left empty, such as "optional". */
  readonly optionalMark?: string;
  /** Guidance shown above the input at all times. */
  readonly hint?: ReactNode;
  /** What is wrong with the value. Marks the input invalid and is announced. */
  readonly error?: ReactNode;
}

/** Renders an `<input>` inside a `Field`. The `id` is generated unless one is passed. */
export function TextInput({
  label,
  labelHidden,
  optionalMark,
  hint,
  error,
  id,
  type = 'text',
  ...inputProps
}: TextInputProps): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hasError = error !== undefined;
  return (
    <Field
      controlId={controlId}
      label={label}
      labelHidden={labelHidden}
      optionalMark={optionalMark}
      hint={hint}
      error={error}
    >
      <input
        {...inputProps}
        id={controlId}
        type={type}
        className={styles.control}
        aria-invalid={hasError ? true : undefined}
        aria-describedby={fieldDescribedBy(controlId, { hasHint: hint !== undefined, hasError })}
      />
    </Field>
  );
}
