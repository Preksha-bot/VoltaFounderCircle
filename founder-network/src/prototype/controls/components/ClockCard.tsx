/**
 * PROTOTYPE ONLY. The clock control (ASSUMPTIONS J5): the prototype's "now", how far ahead of
 * the real time it runs, three buttons that move it forward and one that puts it back.
 *
 * A Server Component. Each button is its own plain `<form>` on this folder's Server Actions, so
 * it works with no script; one tap, no confirm (standards, section 5).
 */

import type { ReactElement } from 'react';

import { Card, DefinitionList, Inline, InlineMessage, Stack, Text } from '@/ui';

import { formatDateTime } from '../../frame/format-date-time';
import { moveClockForwardFromForm, returnClockToRealTimeFromForm } from '../actions';
import { controlsCopy } from '../copy';
import { CLOCK_STEP_VALUES } from '../schemas';
import type { ClockView } from '../types';

import { SubmitButton } from './SubmitButton';

/** Props of `ClockCard`. */
export interface ClockCardProps {
  readonly clock: ClockView;
}

/** Renders where the clock stands and the four buttons that move it. */
export function ClockCard({ clock }: ClockCardProps): ReactElement {
  const copy = controlsCopy.clock;
  return (
    <Card as="section" heading={copy.heading}>
      <Stack gap="4">
        <Text size="sm" tone="muted">
          {copy.hint}
        </Text>
        <DefinitionList
          items={[
            { term: copy.now, description: copy.nowValue(formatDateTime(clock.now)) },
            { term: copy.offset, description: copy.offsetValue(clock.secondsAhead) },
          ]}
        />
        <Inline gap="2">
          {CLOCK_STEP_VALUES.map((step) => (
            <form key={step} action={moveClockForwardFromForm}>
              <input type="hidden" name="step" value={step} />
              <SubmitButton pendingLabel={copy.moving}>{copy.step(step)}</SubmitButton>
            </form>
          ))}
          {clock.secondsAhead > 0 && (
            <form action={returnClockToRealTimeFromForm}>
              <SubmitButton variant="quiet" pendingLabel={copy.moving}>
                {copy.backToRealTime}
              </SubmitButton>
            </form>
          )}
        </Inline>
        {clock.secondsAhead > 0 && <InlineMessage>{copy.backHint}</InlineMessage>}
      </Stack>
    </Card>
  );
}
