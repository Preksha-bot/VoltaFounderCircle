/**
 * What the staff controls at the foot of a blocker's own page hold and do: which warning is
 * open, whether a request is running, why the last one failed, and the two requests themselves,
 * "Close blocker" and "Take down" (F14; ASSUMPTIONS I5, B18; Preksha, 11 Dec).
 *
 * Used by `StaffBlockerControls` and by nothing else. All of it is React state: nothing is saved
 * by opening a warning, and nothing is kept once the page is left.
 *
 * A hook, so it runs in Client Components only.
 */

import { useState, useTransition } from 'react';

import type { FinalStatus } from '@/features/blockers';

import { closeStaffBlockerAction, takeDownStaffBlockerAction } from '../actions';
import { staffCopy } from '../copy';

import { sendStaffAction } from './send-staff-action';

/** Which warning is open, if any. */
export type OpenWarning =
  | { readonly kind: 'none' }
  | { readonly kind: 'close'; readonly status: FinalStatus }
  | { readonly kind: 'take_down' };

/** No warning is open: the two controls are shown. */
export const NO_WARNING: OpenWarning = { kind: 'none' };

/** What `useBlockerControls` hands `StaffBlockerControls`. */
export interface BlockerControls {
  /** The warning that is open, or `NO_WARNING`. */
  readonly warning: OpenWarning;
  /** The message of the request that failed or was refused last, or null. */
  readonly failure: string | null;
  /** True while a close or a take-down is on its way. */
  readonly isWorking: boolean;
  /** Opens a warning, or closes the open one with `NO_WARNING`. Clears the last failure. */
  readonly open: (next: OpenWarning) => void;
  /** "Close blocker" in the warning: saves the final status (I5). */
  readonly close: (status: FinalStatus) => void;
  /** "Take down" in the warning: removes the blocker (I5; B18). */
  readonly takeDown: () => void;
}

const copy = staffCopy.blockerControls;

/**
 * Holds the state of the staff controls of one blocker and sends its two Server Actions.
 *
 * A request that fails or is refused leaves the warning open with the reason in it, so staff
 * can press again. Safe to press twice: the same status again changes nothing, and a second
 * take-down finds nothing left to remove and ends on the dashboard like the first.
 *
 * @param blockerId the blocker the page is about.
 */
export function useBlockerControls(blockerId: string): BlockerControls {
  const [warning, setWarning] = useState<OpenWarning>(NO_WARNING);
  const [failure, setFailure] = useState<string | null>(null);
  const [isWorking, startWork] = useTransition();

  function open(next: OpenWarning): void {
    setFailure(null);
    setWarning(next);
  }

  function close(status: FinalStatus): void {
    setFailure(null);
    startWork(async () => {
      const result = await sendStaffAction(
        () => closeStaffBlockerAction({ blockerId, status }),
        copy.closeFailed,
      );
      // A close that worked renders the page again: the blocker is closed and the warning goes.
      if (result.ok) setWarning(NO_WARNING);
      else setFailure(result.error.message);
    });
  }

  function takeDown(): void {
    setFailure(null);
    startWork(async () => {
      // A take-down that worked redirects to the dashboard, so only a refusal comes back.
      const result = await sendStaffAction(
        () => takeDownStaffBlockerAction({ blockerId }),
        copy.takeDownFailed,
      );
      if (!result.ok) setFailure(result.error.message);
    });
  }

  return { warning, failure, isWorking, open, close, takeDown };
}
