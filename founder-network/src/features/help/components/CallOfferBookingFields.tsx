'use client';

/**
 * "How to book", the first part of the call-offer form (spec 04 screen U4-H, C3; ASSUMPTIONS
 * G8; the owner's change of 27 Nov).
 *
 * Always both, together, and every box optional:
 * - three time boxes, "Time 1" to "Time 3", each opening a picker (`./OfferedTimeField.tsx`),
 *   with the server's refusal about the times, or about there being no way to book, under them;
 * - the booking link, "(optional)", filled in from the helper's Settings when they have one.
 *   Typing here changes this offer only, never Settings.
 *
 * It holds nothing: `CallOfferForm` keeps the times and the link. A Client Component because its
 * boxes call back.
 */

import { useId, type ReactElement } from 'react';

import { InlineMessage, SectionHeading, Stack, Text, TextInput } from '@/ui';

import { helpCopy } from '../copy';
import type { OfferedTime } from '../types';

import { OfferedTimeField } from './OfferedTimeField';

/** Props of `CallOfferBookingFields`. */
export interface CallOfferBookingFieldsProps {
  /** One entry per box, in order; null for an empty box. */
  readonly times: readonly (OfferedTime | null)[];
  /** Called with a box's place (0 for "Time 1") and its new time, or null once emptied. */
  readonly onTimeChange: (index: number, time: OfferedTime | null) => void;
  /** Today in Atlantic time, `YYYY-MM-DD`, from the app's clock. */
  readonly today: string;
  /** The booking link as typed; empty for none. */
  readonly bookingUrl: string;
  readonly onBookingUrlChange: (text: string) => void;
  /** What the server said of the booking link, if it refused it. */
  readonly bookingError: string | undefined;
  /** What the server said of a time, or that no way to book was given at all. */
  readonly timesError: string | undefined;
}

/** Renders the three time boxes and the booking link. */
export function CallOfferBookingFields({
  times,
  onTimeChange,
  today,
  bookingUrl,
  onBookingUrlChange,
  bookingError,
  timesError,
}: CallOfferBookingFieldsProps): ReactElement {
  const timesLegendId = useId();
  return (
    <Stack gap="3">
      <Text size="sm" tone="muted">
        {helpCopy.howToBook}
      </Text>
      <div role="group" aria-labelledby={timesLegendId}>
        <Stack gap="2h">
          <SectionHeading level={4} variant="label" id={timesLegendId}>
            {helpCopy.timesLegend}
          </SectionHeading>
          {times.map((time, index) => (
            <OfferedTimeField
              // The three boxes never move, so the place is a stable key.
              key={index}
              position={index + 1}
              value={time}
              onChange={(picked) => onTimeChange(index, picked)}
              today={today}
            />
          ))}
          {timesError !== undefined && <InlineMessage tone="error">{timesError}</InlineMessage>}
        </Stack>
      </div>
      <TextInput
        label={helpCopy.bookingLinkLabel}
        optionalMark={helpCopy.optionalMark}
        name="bookingUrl"
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={bookingUrl}
        onChange={(event) => onBookingUrlChange(event.currentTarget.value)}
        error={bookingError}
      />
    </Stack>
  );
}
