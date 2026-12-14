'use client';

/**
 * A set of equal-width buttons of which one can be selected, and none is selected to start with.
 *
 * Used for the three "who sees this" buttons on the preview card (spec 02, B3: equal weight,
 * none pre-selected), the four status buttons on a blocker, the reply-or-call choice, and the
 * share-or-keep choice on a "What helped?" line.
 *
 * To assistive technology it is a radio group: one tab stop, arrow keys move between the
 * options, and the selected option is marked `aria-checked` and drawn with a filled dot and a
 * heavier border, so the state never rests on colour alone.
 *
 * Arrow keys move focus only; Space or Enter selects. A native radio group selects as the
 * arrows move, which is wrong here: some of these choices save on selection ("one tap wherever
 * a tap will do"), and passing over "Solved" on the way to another status must not record it.
 */

import { useId, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';

import styles from './ChoiceGroup.module.css';
import { classNames } from './class-names';
import { Icon } from './Icon';
import hiddenStyles from './VisuallyHidden.module.css';

/** One option in a {@link ChoiceGroup}. */
export interface ChoiceOption<Value extends string> {
  /** The value reported when this option is selected. */
  readonly value: Value;
  /** The words on the button. */
  readonly label: string;
  /** An optional second line in smaller type. */
  readonly description?: string;
}

/** Props for {@link ChoiceGroup}. */
export interface ChoiceGroupProps<Value extends string> {
  /** The question the options answer. It names the group for screen readers. */
  readonly legend: string;
  /** Keep the legend for screen readers and hide it from sight. */
  readonly legendHidden?: boolean;
  /** The options, in order. They share the width equally. */
  readonly options: readonly ChoiceOption<Value>[];
  /** The selected value, or `null` while nothing has been chosen. Never defaulted here. */
  readonly value: Value | null;
  /** Called with the option's value when the person selects it. */
  readonly onChange: (value: Value) => void;
  /**
   * A form field name. When set and a value is selected, the value is submitted with the
   * surrounding form through a hidden input.
   */
  readonly name?: string;
  /** Guidance shown under the legend at all times. */
  readonly hint?: ReactNode;
  /** What is wrong, such as a choice still missing. Announced as soon as it appears. */
  readonly error?: ReactNode;
  /** Switch every option off, for example while a save is running. */
  readonly disabled?: boolean;
  /**
   * `horizontal` (the default) puts the options side by side on a wide screen and stacks them
   * on a narrow one. `vertical` always stacks them.
   */
  readonly orientation?: 'horizontal' | 'vertical';
}

/** How far each navigation key moves focus. Home and End are handled apart. */
const KEY_STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** Returns the index focus should move to for a key press, or `null` for any other key. */
function targetIndex(key: string, currentIndex: number, count: number): number | null {
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return count - 1;
  }
  const step = KEY_STEPS[key];
  return step === undefined ? null : (currentIndex + step + count) % count;
}

/** Moves focus between the radios of one group on arrow, Home and End keys. */
function moveFocus(event: KeyboardEvent<HTMLButtonElement>): void {
  const group = event.currentTarget.closest('[role="radiogroup"]');
  if (group === null) {
    return;
  }
  const radios = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
  const next = targetIndex(event.key, radios.indexOf(event.currentTarget), radios.length);
  if (next === null) {
    return;
  }
  event.preventDefault();
  radios[next]?.focus();
}

/** Renders a controlled radio group drawn as equal-width buttons. */
export function ChoiceGroup<Value extends string>({
  legend,
  legendHidden = false,
  options,
  value,
  onChange,
  name,
  hint,
  error,
  disabled = false,
  orientation = 'horizontal',
}: ChoiceGroupProps<Value>): ReactElement {
  const baseId = useId();
  const legendId = `${baseId}-legend`;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const hasHint = hint !== undefined;
  const hasError = error !== undefined;
  const describedBy = [hasHint ? hintId : null, hasError ? errorId : null]
    .filter((id) => id !== null)
    .join(' ');
  const selectedIndex = options.findIndex((option) => option.value === value);
  // One tab stop for the group: the selected option, or the first while nothing is selected.
  const tabStopIndex = selectedIndex === -1 ? 0 : selectedIndex;

  return (
    <div className={styles.group}>
      <div id={legendId} className={classNames(styles.legend, legendHidden && hiddenStyles.hidden)}>
        {legend}
      </div>
      {hasHint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      <div
        role="radiogroup"
        aria-labelledby={legendId}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        aria-invalid={hasError ? true : undefined}
        aria-orientation={orientation}
        className={classNames(styles.options, styles[orientation])}
      >
        {options.map((option, index) => {
          const isSelected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              tabIndex={index === tabStopIndex ? 0 : -1}
              disabled={disabled}
              className={classNames(styles.option, isSelected && styles.selected)}
              onClick={() => onChange(option.value)}
              onKeyDown={moveFocus}
            >
              <span className={styles.dot} aria-hidden="true" />
              <span className={styles.text}>
                <span className={styles.label}>{option.label}</span>
                {option.description !== undefined && (
                  <span className={styles.description}>{option.description}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {name !== undefined && value !== null && <input type="hidden" name={name} value={value} />}
      {hasError && (
        <p id={errorId} className={styles.error} role="alert">
          <Icon name="error" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
