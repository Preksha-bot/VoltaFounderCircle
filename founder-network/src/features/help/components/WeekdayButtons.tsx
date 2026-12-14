'use client';

/**
 * The seven day buttons of the time picker, for "A day of the week", Monday to Sunday
 * (ASSUMPTIONS G8; the owner's change of 27 Nov).
 *
 * The picked day is marked `aria-pressed` and carries a check mark, so the state is not colour
 * alone. Controlled, and a Client Component because its buttons call back.
 */

import { useId, type ReactElement } from 'react';

import { Button, Icon, Inline, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import { WEEKDAYS } from '../offered-times';
import type { Weekday } from '../types';

/** Props of `WeekdayButtons`. */
export interface WeekdayButtonsProps {
  /** The picked day, or null. */
  readonly selected: Weekday | null;
  readonly onSelect: (weekday: Weekday) => void;
}

/** Renders the group's name and the seven buttons. */
export function WeekdayButtons({ selected, onSelect }: WeekdayButtonsProps): ReactElement {
  const legendId = useId();
  return (
    <div role="group" aria-labelledby={legendId}>
      <Stack gap="1h">
        <Text as="span" size="sm" weight="semibold">
          <span id={legendId}>{helpCopy.weekdaysLegend}</span>
        </Text>
        <Inline gap="1h">
          {WEEKDAYS.map((weekday) => (
            <Button
              key={weekday}
              size="sm"
              aria-pressed={weekday === selected}
              onClick={() => onSelect(weekday)}
            >
              {weekday === selected && <Icon name="check" />}
              {helpCopy.weekdayNames[weekday]}
            </Button>
          ))}
        </Inline>
      </Stack>
    </div>
  );
}
