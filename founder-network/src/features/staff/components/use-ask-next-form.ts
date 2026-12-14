/**
 * What the controls of "Who to ask next" hold and do: the founder picked in the list, whether a
 * save or a clear is running, the one line shown once it came back, and the two requests
 * themselves, "Ask in the next weekly email" and "Clear" (F14; ASSUMPTIONS E14; Preksha, 11 Dec).
 *
 * Used by `StaffAskNextForm` and by nothing else. All of it is React state: nothing is kept once
 * the page is left.
 *
 * A hook, so it runs in Client Components only.
 */

import { useState, useTransition, type FormEvent } from 'react';

import type { ActionResult } from '@/lib/action-result';

import { clearNamedFounderForBlockerAction, nameFounderForBlockerAction } from '../actions';
import { staffCopy } from '../copy';

import type { SaveMessage } from './save-message';
import { sendStaffAction } from './send-staff-action';

/** What `useAskNextForm` hands `StaffAskNextForm`. */
export interface AskNextForm {
  /** The id of the founder picked in the list, or '' while none is. */
  readonly helperId: string;
  /** Called by the list when another founder is picked. */
  readonly setHelperId: (helperId: string) => void;
  /** True once the form was sent with no founder picked: the list then says one is needed. */
  readonly isMissingFounder: boolean;
  /** True while "Ask in the next weekly email" is being saved. */
  readonly isSaving: boolean;
  /** True while "Clear" is being saved. */
  readonly isClearing: boolean;
  /** The line under the controls once a save came back: that it worked, or why it did not. */
  readonly message: SaveMessage | null;
  /** The form's submit: names the picked founder for the blocker. */
  readonly submit: (event: FormEvent<HTMLFormElement>) => void;
  /** "Clear": takes the waiting name off the blocker. */
  readonly clear: () => void;
}

const copy = staffCopy.askNext;

/**
 * Turns what a Server Action gave back into the one line the form shows: the action's own
 * message for a refusal or a failed request, or the line for a save that worked.
 *
 * @param successText picks that line from the saved value (a repeat that changed nothing has a
 *   line of its own).
 */
function toSaveMessage<Output>(
  result: ActionResult<Output>,
  successText: (value: Output) => string,
): SaveMessage {
  return result.ok
    ? { tone: 'success', text: successText(result.value) }
    : { tone: 'error', text: result.error.message };
}

/**
 * Holds the state of the "Who to ask next" controls of one blocker and sends its two Server
 * Actions.
 *
 * One tap each, with no warning. Safe to press twice: a repeat changes nothing and the line says
 * so. A save that worked empties the list's choice; a save that failed keeps it, so staff can
 * press again.
 *
 * @param blockerId the blocker the page is about.
 */
export function useAskNextForm(blockerId: string): AskNextForm {
  const [isSaving, startSaving] = useTransition();
  const [isClearing, startClearing] = useTransition();
  const [helperId, setHelperId] = useState('');
  const [isMissingFounder, setIsMissingFounder] = useState(false);
  const [message, setMessage] = useState<SaveMessage | null>(null);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMessage(null);
    setIsMissingFounder(helperId === '');
    if (helperId === '') return;
    startSaving(async () => {
      const result = await sendStaffAction(
        () => nameFounderForBlockerAction({ blockerId, helperId }),
        copy.failed,
      );
      if (result.ok) setHelperId('');
      setMessage(toSaveMessage(result, (named) => (named.changed ? copy.saved : copy.unchanged)));
    });
  }

  function clear(): void {
    setMessage(null);
    setIsMissingFounder(false);
    startClearing(async () => {
      const result = await sendStaffAction(
        () => clearNamedFounderForBlockerAction({ blockerId }),
        copy.failed,
      );
      setMessage(
        toSaveMessage(result, (done) => (done.cleared ? copy.cleared : copy.clearUnchanged)),
      );
    });
  }

  return {
    helperId,
    setHelperId,
    isMissingFounder,
    isSaving,
    isClearing,
    message,
    submit,
    clear,
  };
}
