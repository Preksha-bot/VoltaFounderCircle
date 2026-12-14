'use client';

/**
 * The picker that opens under a time box of the call-offer form (spec 04 C3; ASSUMPTIONS G8; the
 * owner's change of 27 Nov).
 *
 * Top to bottom:
 * - the choice "A date" or "A day of the week"; an empty box opens on "A date", with the calendar;
 * - for a date, a month calendar (`./MonthCalendar.tsx`): from today to 60 days after it, today
 *   being the app's clock, never the browser's;
 * - for a day of the week, seven buttons, Monday to Sunday (`./WeekdayButtons.tsx`);
 * - the span: "From" and "To", on the half hour from 7:00 am to 9:00 pm (`./TimeSpanSelects.tsx`);
 * - "Done", which works only once the time is complete and would be accepted, and "Cancel".
 * Escape anywhere in the picker is "Cancel".
 *
 * What is picked here stays here until "Done": "Cancel" leaves the box as it was. A Client
 * Component because it holds the time being picked.
 */

import { useState, type KeyboardEvent, type ReactElement } from 'react';

import { Button, ChoiceGroup, Inline, Stack, type ChoiceOption } from '@/ui';

import { helpCopy } from '../copy';
import { completedTime, draftOf, monthOfDay, withFrom } from '../offered-times';
import type { OfferedTime } from '../types';

import { MonthCalendar } from './MonthCalendar';
import styles from './OfferedTimePicker.module.css';
import { TimeSpanSelects } from './TimeSpanSelects';
import { WeekdayButtons } from './WeekdayButtons';

/** The two ways a time can be given, in the order they are shown. */
const TIME_KINDS: readonly ChoiceOption<OfferedTime['kind']>[] = [
  { value: 'date', label: helpCopy.aDate },
  { value: 'weekday', label: helpCopy.aDayOfTheWeek },
];

/** Props of `OfferedTimePicker`. */
export interface OfferedTimePickerProps {
  /** The panel's id, which the time box names in `aria-controls`. */
  readonly id: string;
  /** The id of the box's label ("Time 1"), which names the panel. */
  readonly labelledBy: string;
  /** The box's time when the picker opened, or null for an empty box. */
  readonly initial: OfferedTime | null;
  /** Today in Atlantic time, `YYYY-MM-DD`, from the app's clock. */
  readonly today: string;
  /** Called with the complete time when "Done" is pressed. */
  readonly onDone: (time: OfferedTime) => void;
  /** Called on "Cancel" and on Escape. */
  readonly onCancel: () => void;
}

/** Renders the picker panel. */
export function OfferedTimePicker({
  id,
  labelledBy,
  initial,
  today,
  onDone,
  onCancel,
}: OfferedTimePickerProps): ReactElement {
  const [draft, setDraft] = useState(() => draftOf(initial));
  const [shownMonth, setShownMonth] = useState(() => monthOfDay(draft.date ?? today));
  const time = completedTime(draft, today);

  function finish(): void {
    if (time !== null) onDone(time);
  }

  function cancelOnEscape(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    onCancel();
  }

  return (
    <div
      id={id}
      role="group"
      aria-labelledby={labelledBy}
      className={styles.panel}
      onKeyDown={cancelOnEscape}
    >
      <Stack gap="3">
        <ChoiceGroup<OfferedTime['kind']>
          legend={helpCopy.timeKindLegend}
          legendHidden
          options={TIME_KINDS}
          value={draft.kind}
          onChange={(kind) => setDraft({ ...draft, kind })}
        />
        {draft.kind === 'date' && (
          <MonthCalendar
            month={shownMonth}
            onMonthChange={setShownMonth}
            today={today}
            selected={draft.date}
            onSelect={(date) => setDraft({ ...draft, date })}
          />
        )}
        {draft.kind === 'weekday' && (
          <WeekdayButtons
            selected={draft.weekday}
            onSelect={(weekday) => setDraft({ ...draft, weekday })}
          />
        )}
        <TimeSpanSelects
          from={draft.from}
          to={draft.to}
          onFromChange={(from) => setDraft(withFrom(draft, from))}
          onToChange={(to) => setDraft({ ...draft, to })}
        />
        <Inline gap="2">
          <Button size="sm" disabled={time === null} onClick={finish}>
            {helpCopy.done}
          </Button>
          <Button variant="quiet" size="sm" onClick={onCancel}>
            {helpCopy.cancel}
          </Button>
        </Inline>
      </Stack>
    </div>
  );
}
