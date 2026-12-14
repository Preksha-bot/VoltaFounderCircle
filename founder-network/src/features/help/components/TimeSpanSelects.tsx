'use client';

/**
 * "From" and "To" in the time picker: the span of an offered time (ASSUMPTIONS G8; the owner's
 * change of 27 Nov).
 *
 * Both lists hold the half hours from 7:00 am to 9:00 pm, on a 12-hour clock. "From" stops at
 * 8:30 pm; "To" offers only the times after "From", so a span can never be backwards. A "From"
 * that leaves "To" no longer after it clears "To" (`withFrom` in `offered-times.ts`, applied by
 * `OfferedTimePicker`).
 *
 * Controlled, and a Client Component because the two lists call back.
 */

import type { ReactElement } from 'react';

import { Inline, Select, type SelectOption } from '@/ui';

import { helpCopy } from '../copy';
import { endTimesAfter, formatClockTime, START_TIMES } from '../offered-times';

/** Props of `TimeSpanSelects`. */
export interface TimeSpanSelectsProps {
  /** The start, `HH:MM`, or null while none is chosen. */
  readonly from: string | null;
  /** The end, `HH:MM`, or null while none is chosen. */
  readonly to: string | null;
  readonly onFromChange: (from: string | null) => void;
  readonly onToChange: (to: string | null) => void;
}

/** One list entry per grid time: the value `HH:MM`, shown as "7:30 am". */
function clockOptions(times: readonly string[]): SelectOption[] {
  return times.map((time) => ({ value: time, label: formatClockTime(time) }));
}

/** The empty first entry of a list is "none chosen". */
function chosenOrNull(value: string): string | null {
  return value === '' ? null : value;
}

/** Renders "From" and "To" side by side. */
export function TimeSpanSelects({
  from,
  to,
  onFromChange,
  onToChange,
}: TimeSpanSelectsProps): ReactElement {
  return (
    <Inline gap="3" align="start" grow>
      <Select
        label={helpCopy.fromLabel}
        value={from ?? ''}
        emptyOptionLabel={helpCopy.noClockTime}
        options={clockOptions(START_TIMES)}
        onChange={(event) => onFromChange(chosenOrNull(event.currentTarget.value))}
      />
      <Select
        label={helpCopy.toLabel}
        value={to ?? ''}
        emptyOptionLabel={helpCopy.noClockTime}
        options={clockOptions(endTimesAfter(from))}
        onChange={(event) => onToChange(chosenOrNull(event.currentTarget.value))}
      />
    </Inline>
  );
}
