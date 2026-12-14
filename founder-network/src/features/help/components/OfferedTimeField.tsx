'use client';

/**
 * One time box of the call-offer form, "Time 1" to "Time 3" (spec 04 C3; ASSUMPTIONS G8; the
 * owner's change of 27 Nov: a time is picked, not typed).
 *
 * The box is a button, not a text field. Pressing it opens the picker inline under it
 * (`./OfferedTimePicker.tsx`): a disclosure that pushes what follows down, never a pop-up.
 * "Done" puts the picked time in the box, written exactly as the asker will see it
 * ("Tue 1 Dec, 10:00–11:00 am"); "Cancel" and Escape leave the box as it was. Either way the
 * focus comes back to the box. A filled box has a small × that empties it. An empty box says
 * "Pick a date or day".
 *
 * Controlled: `CallOfferForm` holds the three times. A Client Component because it opens and
 * closes the picker and moves the focus.
 */

import { useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';

import { helpCopy } from '../copy';
import { formatOfferedTime } from '../offered-times';
import type { OfferedTime } from '../types';

import styles from './OfferedTimeField.module.css';
import { OfferedTimePicker } from './OfferedTimePicker';

/** Props of `OfferedTimeField`. */
export interface OfferedTimeFieldProps {
  /** 1, 2 or 3: the box's place, for "Time 1" and "Clear time 1". */
  readonly position: number;
  /** The picked time, or null for an empty box. */
  readonly value: OfferedTime | null;
  readonly onChange: (time: OfferedTime | null) => void;
  /** Today in Atlantic time, `YYYY-MM-DD`, from the app's clock: the calendar's first day. */
  readonly today: string;
}

/** Renders the label, the box with its ×, and the picker while it is open. */
export function OfferedTimeField({
  position,
  value,
  onChange,
  today,
}: OfferedTimeFieldProps): ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const box = useRef<HTMLButtonElement>(null);
  const labelId = useId();
  const valueId = useId();
  const panelId = useId();

  /** Closes the picker and gives the focus back to the box. */
  function close(): void {
    setIsOpen(false);
    box.current?.focus();
  }

  function toggle(): void {
    if (isOpen) close();
    else setIsOpen(true);
  }

  function pick(time: OfferedTime): void {
    onChange(time);
    close();
  }

  function clear(): void {
    onChange(null);
    box.current?.focus();
  }

  function closeOnEscape(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className={styles.field}>
      <span id={labelId} className={styles.label}>
        {helpCopy.timeLabel(position)}
      </span>
      <div className={styles.box}>
        <button
          ref={box}
          type="button"
          className={styles.trigger}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-expanded={isOpen}
          aria-controls={isOpen ? panelId : undefined}
          onClick={toggle}
          onKeyDown={closeOnEscape}
        >
          <span id={valueId} className={value === null ? styles.placeholder : undefined}>
            {value === null ? helpCopy.pickATime : formatOfferedTime(value)}
          </span>
        </button>
        {value !== null && (
          <button
            type="button"
            className={styles.clear}
            aria-label={helpCopy.clearTime(position)}
            onClick={clear}
          >
            <span aria-hidden="true">{helpCopy.clearMark}</span>
          </button>
        )}
      </div>
      {isOpen && (
        <OfferedTimePicker
          id={panelId}
          labelledBy={labelId}
          initial={value}
          today={today}
          onDone={pick}
          onCancel={close}
        />
      )}
    </div>
  );
}
