/**
 * The two staff controls at the foot of a blocker's own page as they stand before either is
 * pressed: the three final statuses under "Mark as closed", while the blocker is open, and "Take
 * down" (F14; ASSUMPTIONS I5, B18; Preksha, 11 Dec).
 *
 * Pressing either saves nothing: it tells `StaffBlockerControls` which warning to open.
 *
 * It holds no state and carries no directive of its own: it is rendered only inside
 * `StaffBlockerControls`, a Client Component, which hands it the two handlers.
 */

import type { ReactElement } from 'react';

import type { FinalStatus } from '@/features/blockers';
import { Button, Card, ChoiceGroup, InlineMessage, Stack } from '@/ui';

import { staffCopy } from '../copy';

/** Props of `StaffBlockerControlButtons`. */
export interface StaffBlockerControlButtonsProps {
  /** True while the blocker is open: only then can it be marked as closed. */
  readonly isOpen: boolean;
  /** Called with the final status staff picked: opens the warning before a close. */
  readonly onPickStatus: (status: FinalStatus) => void;
  /** Called by "Take down": opens the warning before a take-down. */
  readonly onTakeDown: () => void;
}

const copy = staffCopy.blockerControls;

/** The three final statuses, in the order their buttons have everywhere (spec 01 b.2). */
const FINAL_STATUS_OPTIONS: readonly { readonly value: FinalStatus; readonly label: string }[] = [
  { value: 'solved', label: staffCopy.statusLabels.solved },
  { value: 'solved_with_help', label: staffCopy.statusLabels.solved_with_help },
  { value: 'no_longer_priority', label: staffCopy.statusLabels.no_longer_priority },
];

/** Renders the card with the three statuses, for an open blocker, and "Take down". */
export function StaffBlockerControlButtons({
  isOpen,
  onPickStatus,
  onTakeDown,
}: StaffBlockerControlButtonsProps): ReactElement {
  return (
    <Card as="section" heading={isOpen ? copy.heading : copy.headingClosed}>
      <Stack gap="4">
        {isOpen && (
          <ChoiceGroup<FinalStatus>
            legend={copy.closeLegend}
            hint={copy.closeHint}
            options={FINAL_STATUS_OPTIONS}
            value={null}
            onChange={onPickStatus}
          />
        )}
        <Stack gap="1h">
          <div>
            <Button variant="danger" onClick={onTakeDown}>
              {copy.takeDown}
            </Button>
          </div>
          <InlineMessage>{copy.takeDownHint}</InlineMessage>
        </Stack>
      </Stack>
    </Card>
  );
}
