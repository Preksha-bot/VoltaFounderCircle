/**
 * The four status buttons and "Take down", as the founder's own open blocker shows them before
 * any card is open (F11; spec 01 B-2, B-6, B-7; ASSUMPTIONS B18).
 *
 * It holds no state and carries no directive of its own: it is rendered only inside
 * `BlockerStatusPanel`, a Client Component, which decides what each press does.
 */

import type { ReactElement } from 'react';

import { Button, Card, ChoiceGroup, InlineMessage, Notice, Stack } from '@/ui';

import { ownBlockersCopy, pagesCopy } from '../copy';
import type { StatusTap } from '../types';

import { STATUS_OPTIONS } from './status-options';

/** Props of `BlockerStatusButtons`. */
export interface BlockerStatusButtonsProps {
  /** True once "Still stuck" was saved on this open page: the button shows as picked. */
  readonly isStillStuckSaved: boolean;
  /** True while a save is running: every button waits. */
  readonly isWorking: boolean;
  /** The message of the save that failed, or null. */
  readonly failure: string | null;
  /** Called with the status button that was pressed. */
  readonly onPressStatus: (status: StatusTap) => void;
  /** Called when "Take down" is pressed: the panel opens its warning. */
  readonly onPressTakeDown: () => void;
}

/** Renders the status buttons with what the last press led to, and "Take down" with its hint. */
export function BlockerStatusButtons({
  isStillStuckSaved,
  isWorking,
  failure,
  onPressStatus,
  onPressTakeDown,
}: BlockerStatusButtonsProps): ReactElement {
  return (
    <Card as="section" heading={pagesCopy.statusHeading}>
      <Stack gap="4">
        <Stack gap="2">
          <ChoiceGroup<StatusTap>
            legend={pagesCopy.statusHeading}
            legendHidden
            options={STATUS_OPTIONS}
            value={isStillStuckSaved ? 'still_stuck' : null}
            disabled={isWorking}
            onChange={onPressStatus}
          />
          {isStillStuckSaved && (
            <InlineMessage tone="success">{pagesCopy.stillStuckSaved}</InlineMessage>
          )}
          {failure !== null && <Notice tone="error">{failure}</Notice>}
        </Stack>
        <Stack gap="1h">
          <div>
            <Button variant="danger" disabled={isWorking} onClick={onPressTakeDown}>
              {ownBlockersCopy.takeDown}
            </Button>
          </div>
          <InlineMessage>{pagesCopy.takeDownHint}</InlineMessage>
        </Stack>
      </Stack>
    </Card>
  );
}
