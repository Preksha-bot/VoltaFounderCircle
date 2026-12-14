/**
 * How the reply form and the call-offer form send (spec 08 S9; phase2-code-standards, section 5):
 * the one piece of machinery `ReplyForm` and `CallOfferForm` share.
 *
 * - The id of the reply or the offer is made here, at the first press, and kept: a second press,
 *   or a press after a refused send, sends the same id, so it can never make a second copy.
 * - A refused send is kept as `failure`, for the form to show under the field it is about; the
 *   form keeps everything the helper typed. The next press clears it.
 * - `isSending` is true while the Server Action is on its way, for the button's pending state.
 *
 * Nothing here knows what is sent: the form builds its own input and names its own action.
 *
 * A hook, so it runs in the browser, inside the two Client Components that call it.
 */

import { useRef, useState, useTransition } from 'react';

import type { ActionError, ActionResult } from '@/lib/action-result';

import { sendAction } from './browser-helpers';

/** What `useHelpSend` hands a form. */
export interface HelpSend {
  /** The last send's refusal, or null when there is none. Cleared when the next send starts. */
  readonly failure: ActionError | null;
  /** True while a send is on its way. */
  readonly isSending: boolean;
  /**
   * Sends once. `callAction` is handed the id to send under (the same id at every press) and
   * calls the form's Server Action with the form's input.
   */
  readonly send: (callAction: (id: string) => Promise<ActionResult<unknown>>) => void;
}

/**
 * Holds the id, the last refusal and the pending state of one help form, and sends it.
 *
 * @param onSent called once the Server Action answered that the reply or the offer is saved.
 * @returns the refusal to show, whether a send is on its way, and `send`. A request that never
 *   reached the server comes back as a refusal too (`sendAction`), never as a throw.
 */
export function useHelpSend(onSent: () => void): HelpSend {
  const helpId = useRef<string | null>(null);
  const [failure, setFailure] = useState<ActionError | null>(null);
  const [isSending, startSending] = useTransition();

  function send(callAction: (id: string) => Promise<ActionResult<unknown>>): void {
    // Spec 08 S9: the id is made in the page, once, so pressing again makes no copy.
    helpId.current ??= crypto.randomUUID();
    const id = helpId.current;
    setFailure(null);
    startSending(async () => {
      const result = await sendAction(() => callAction(id));
      if (result.ok) onSent();
      else setFailure(result.error);
    });
  }

  return { failure, isSending, send };
}
