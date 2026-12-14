'use client';

/**
 * The month calendar of the time picker, for "A date" (ASSUMPTIONS G8; the owner's change of 27
 * Nov).
 *
 * One month at a time, Monday first, with buttons for the month before and after. Today is
 * marked (`aria-current="date"`, a ring and bold figures). A day before today, or more than 60
 * days after it, cannot be picked; the month buttons stop at today's month and at the month of
 * the last day that can. The picked day is marked `aria-pressed` and drawn filled and
 * underlined, so the state is not colour alone. "Today" is the app's clock, passed in, never
 * the browser's date.
 *
 * Controlled: `OfferedTimePicker` holds the month shown and the day picked. A Client Component
 * because its buttons call back.
 */

import { useId, type ReactElement } from 'react';

import { Button, VisuallyHidden } from '@/ui';

import { helpCopy } from '../copy';
import {
  addMonths,
  dayOfMonth,
  formatCalendarMonth,
  isOfferableDay,
  lastOfferableDay,
  monthNameOf,
  monthOfDay,
  WEEKDAYS,
  weekdayOf,
  weeksOfMonth,
} from '../offered-times';

import styles from './MonthCalendar.module.css';

/** Props of `MonthCalendar`. */
export interface MonthCalendarProps {
  /** The month shown, `YYYY-MM`. */
  readonly month: string;
  readonly onMonthChange: (month: string) => void;
  /** Today in Atlantic time, `YYYY-MM-DD`, from the app's clock. */
  readonly today: string;
  /** The picked day, `YYYY-MM-DD`, or null. */
  readonly selected: string | null;
  readonly onSelect: (day: string) => void;
}

/** One day's button, read out in full: "Tuesday 1 December". */
function dayButton(
  day: string,
  { today, selected, onSelect }: Pick<MonthCalendarProps, 'today' | 'selected' | 'onSelect'>,
): ReactElement {
  return (
    <button
      type="button"
      className={styles.day}
      disabled={!isOfferableDay(day, today)}
      aria-pressed={day === selected}
      aria-current={day === today ? 'date' : undefined}
      aria-label={helpCopy.calendarDay(
        helpCopy.weekdayNames[weekdayOf(day)],
        dayOfMonth(day),
        monthNameOf(day),
      )}
      onClick={() => onSelect(day)}
    >
      {dayOfMonth(day)}
    </button>
  );
}

/** Renders the month's caption, the two month buttons and the grid of days. */
export function MonthCalendar({
  month,
  onMonthChange,
  today,
  selected,
  onSelect,
}: MonthCalendarProps): ReactElement {
  const captionId = useId();
  const canGoBack = month > monthOfDay(today);
  const canGoForward = month < monthOfDay(lastOfferableDay(today));

  return (
    <div className={styles.calendar}>
      <div className={styles.header}>
        <Button
          variant="quiet"
          size="xs"
          aria-label={helpCopy.previousMonth}
          disabled={!canGoBack}
          onClick={() => onMonthChange(addMonths(month, -1))}
        >
          <span aria-hidden="true">{helpCopy.previousMonthMark}</span>
        </Button>
        <p id={captionId} className={styles.caption} aria-live="polite">
          {formatCalendarMonth(month)}
        </p>
        <Button
          variant="quiet"
          size="xs"
          aria-label={helpCopy.nextMonth}
          disabled={!canGoForward}
          onClick={() => onMonthChange(addMonths(month, 1))}
        >
          <span aria-hidden="true">{helpCopy.nextMonthMark}</span>
        </Button>
      </div>
      <table className={styles.grid} aria-labelledby={captionId}>
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday} scope="col" className={styles.weekday}>
                <span aria-hidden="true">{helpCopy.weekdayShortNames[weekday]}</span>
                <VisuallyHidden>{helpCopy.weekdayNames[weekday]}</VisuallyHidden>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOfMonth(month).map((week) => (
            // A week's first day is unique in the month; the first week may start with blanks.
            <tr key={week.find((day) => day !== null) ?? month}>
              {week.map((day, column) => (
                <td key={WEEKDAYS[column]} className={styles.cell}>
                  {day !== null && dayButton(day, { today, selected, onSelect })}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
