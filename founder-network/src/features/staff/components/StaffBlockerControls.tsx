'use client';

/**
 * "Mark as closed" and "Take down" at the foot of a blocker's own page, for the staff role only
 * (F14; ASSUMPTIONS I5, B18; Preksha, 11 Dec).
 *
 * - "Mark as closed", while the blocker is open: staff pick one of the three final statuses,
 *   which opens a warning in the page; the warning's "Close blocker" saves it. Staff say how it
 *   ended and nothing more: there is no "What helped?" line and nobody is named as helper.
 * - "Take down", for a blocker in any status: opens a warning; the warning's "Take down" removes
 *   the blocker from everywhere, and the action moves on to the dashboard.
 *
 * A Client Component because it holds which warning is open, shows that the request is running
 * and, when it fails, why. Its props are plain values. Nothing is saved by opening a warning.
 * The state and the two requests are in `./use-blocker-controls.ts`; the controls as they stand
 * before a press are `StaffBlockerControlButtons`; each warning is a `StaffWarningCard`.
 *
 * A coach never gets this far: the page shows a coach the one notice. Should the request be
 * forged, both Server Actions refuse a coach, and so does the database.
 *
 * Safe to press twice: the same status again changes nothing, and a second take-down finds
 * nothing left to remove and ends on the dashboard like the first.
 */

import type { ReactElement } from 'react';

import { staffCopy } from '../copy';

import { StaffBlockerControlButtons } from './StaffBlockerControlButtons';
import { StaffWarningCard } from './StaffWarningCard';
import { NO_WARNING, useBlockerControls } from './use-blocker-controls';

/** Props of `StaffBlockerControls`. */
export interface StaffBlockerControlsProps {
  readonly blockerId: string;
  /** True while the blocker is open: only then can it be marked as closed. */
  readonly isOpen: boolean;
}

const copy = staffCopy.blockerControls;

/** Renders the two controls, or the warning one of them opened. */
export function StaffBlockerControls({
  blockerId,
  isOpen,
}: StaffBlockerControlsProps): ReactElement {
  const { warning, failure, isWorking, open, close, takeDown } = useBlockerControls(blockerId);

  if (warning.kind === 'close' && isOpen) {
    const { status } = warning;
    return (
      <StaffWarningCard
        heading={copy.closeWarningHeading(staffCopy.statusLabels[status])}
        body={copy.closeWarningBody}
        confirmLabel={copy.closeConfirm}
        workingLabel={copy.closing}
        confirmVariant="primary"
        keepLabel={copy.closeKeep}
        isWorking={isWorking}
        failure={failure}
        onConfirm={() => close(status)}
        onKeep={() => open(NO_WARNING)}
      />
    );
  }

  if (warning.kind === 'take_down') {
    return (
      <StaffWarningCard
        heading={copy.takeDownWarningHeading}
        body={copy.takeDownWarningBody}
        confirmLabel={copy.takeDownConfirm}
        workingLabel={copy.takingDown}
        confirmVariant="danger"
        keepLabel={copy.takeDownKeep}
        isWorking={isWorking}
        failure={failure}
        onConfirm={takeDown}
        onKeep={() => open(NO_WARNING)}
      />
    );
  }

  return (
    <StaffBlockerControlButtons
      isOpen={isOpen}
      onPickStatus={(status) => open({ kind: 'close', status })}
      onTakeDown={() => open({ kind: 'take_down' })}
    />
  );
}
