/**
 * A drop-down list with its label, hint and error.
 *
 * Used for the topic filter in Find help and for changing a blocker's topic: the list of
 * specific topics, grouped under their broad topic.
 */

import { useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';

import { Field } from './Field';
import styles from './Field.module.css';
import { fieldDescribedBy } from './field-ids';

/** One choice in a {@link Select}. */
export interface SelectOption {
  /** The value submitted with the form. */
  readonly value: string;
  /** The words shown in the list. */
  readonly label: string;
  /** Show the choice but do not let it be picked. */
  readonly disabled?: boolean;
}

/** A titled group of choices, such as a broad topic and its specific topics. */
export interface SelectOptionGroup {
  /** The group's title. It cannot be picked. */
  readonly label: string;
  /** The choices in the group. */
  readonly options: readonly SelectOption[];
}

/**
 * Props for {@link Select}. Every native `<select>` attribute is accepted as well (`name`,
 * `value`, `defaultValue`, `onChange`, `required`, `ref`), except `className`, `style`,
 * `children`, `multiple` and the two ARIA attributes this component sets itself.
 */
export interface SelectProps extends Omit<
  ComponentProps<'select'>,
  'className' | 'style' | 'children' | 'multiple' | 'aria-describedby' | 'aria-invalid'
> {
  /** The label. */
  readonly label: ReactNode;
  /** Keep the label for screen readers and hide it from sight. */
  readonly labelHidden?: boolean;
  /** Guidance shown above the list at all times. */
  readonly hint?: ReactNode;
  /** What is wrong with the choice. Marks the list invalid and is announced. */
  readonly error?: ReactNode;
  /** The choices, in order. A group is drawn as a titled block of choices. */
  readonly options: readonly (SelectOption | SelectOptionGroup)[];
  /** The words for an empty first choice (value `""`), such as "All topics". */
  readonly emptyOptionLabel?: string;
}

/** Renders one `<option>`. */
function renderOption(option: SelectOption): ReactElement {
  return (
    <option key={option.value} value={option.value} disabled={option.disabled}>
      {option.label}
    </option>
  );
}

/** Renders a native `<select>` inside a `Field`. The `id` is generated unless one is passed. */
export function Select({
  label,
  labelHidden,
  hint,
  error,
  options,
  emptyOptionLabel,
  id,
  ...selectProps
}: SelectProps): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hasError = error !== undefined;
  return (
    <Field controlId={controlId} label={label} labelHidden={labelHidden} hint={hint} error={error}>
      <select
        {...selectProps}
        id={controlId}
        className={styles.control}
        aria-invalid={hasError ? true : undefined}
        aria-describedby={fieldDescribedBy(controlId, { hasHint: hint !== undefined, hasError })}
      >
        {emptyOptionLabel !== undefined && <option value="">{emptyOptionLabel}</option>}
        {options.map((entry) =>
          'options' in entry ? (
            <optgroup key={entry.label} label={entry.label}>
              {entry.options.map(renderOption)}
            </optgroup>
          ) : (
            renderOption(entry)
          ),
        )}
      </select>
    </Field>
  );
}
