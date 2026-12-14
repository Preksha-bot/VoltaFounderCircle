'use client';

/**
 * A multi-line text field with its label, hint, error and an optional character counter.
 *
 * Used for the blocker box, the short reply and the "What helped?" line. It is a Client
 * Component only because the counter has to follow what is typed.
 *
 * Nothing typed here is stored by this component: the value stays in the page until the form
 * around it is submitted (privacy rule 5: an unfinished blocker is stored nowhere).
 */

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';

import { classNames } from './class-names';
import { Field } from './Field';
import styles from './Field.module.css';
import { fieldDescribedBy } from './field-ids';

/**
 * Props for {@link TextArea}. Every native `<textarea>` attribute is accepted as well (`name`,
 * `value`, `defaultValue`, `onChange`, `required`, `rows`, `autoFocus`), except `className`,
 * `style`, `ref` and the two ARIA attributes this component sets itself.
 */
export interface TextAreaProps extends Omit<
  ComponentProps<'textarea'>,
  'className' | 'style' | 'ref' | 'aria-describedby' | 'aria-invalid'
> {
  /** The label. */
  readonly label: ReactNode;
  /** Keep the label for screen readers and hide it from sight. */
  readonly labelHidden?: boolean;
  /** A short mark after the label for a field that may be left empty, such as "optional". */
  readonly optionalMark?: string;
  /** Guidance shown above the box at all times. */
  readonly hint?: ReactNode;
  /** What is wrong with the value. Marks the box invalid and is announced. */
  readonly error?: ReactNode;
  /**
   * The most characters the box takes. When set, the browser stops typing at the limit and a
   * counter ("120 / 500") is shown under the box and read with it.
   */
  readonly maxLength?: number;
}

/** Returns the length of a textarea's `value` or `defaultValue` prop. */
function lengthOf(value: ComponentProps<'textarea'>['value']): number {
  return value === undefined || value === null ? 0 : String(value).length;
}

/** Renders a `<textarea>` inside a `Field`. Works controlled (`value`) or uncontrolled. */
export function TextArea({
  label,
  labelHidden,
  optionalMark,
  hint,
  error,
  maxLength,
  id,
  rows = 4,
  value,
  defaultValue,
  onChange,
  ...textareaProps
}: TextAreaProps): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const counterId = `${controlId}-count`;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const defaultLength = lengthOf(defaultValue);
  const [typedLength, setTypedLength] = useState(defaultLength);

  // React resets an uncontrolled form after a successful action; the counter must follow.
  useEffect(() => {
    const form = textareaRef.current?.form;
    if (form === null || form === undefined) {
      return undefined;
    }
    const handleReset = (): void => setTypedLength(defaultLength);
    form.addEventListener('reset', handleReset);
    return () => form.removeEventListener('reset', handleReset);
  }, [defaultLength]);

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>): void {
    setTypedLength(event.currentTarget.value.length);
    onChange?.(event);
  }

  const hasError = error !== undefined;
  const hasCounter = maxLength !== undefined;
  const length = value === undefined ? typedLength : lengthOf(value);
  return (
    <Field
      controlId={controlId}
      label={label}
      labelHidden={labelHidden}
      optionalMark={optionalMark}
      hint={hint}
      error={error}
      footnote={hasCounter ? <span id={counterId}>{`${length} / ${maxLength}`}</span> : undefined}
    >
      <textarea
        {...textareaProps}
        ref={textareaRef}
        id={controlId}
        rows={rows}
        value={value}
        defaultValue={defaultValue}
        maxLength={maxLength}
        onChange={handleChange}
        className={classNames(styles.control, styles.textarea)}
        aria-invalid={hasError ? true : undefined}
        aria-describedby={fieldDescribedBy(controlId, {
          hasHint: hint !== undefined,
          hasError,
          extraId: hasCounter ? counterId : undefined,
        })}
      />
    </Field>
  );
}
