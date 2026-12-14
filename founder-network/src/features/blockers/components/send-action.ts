/**
 * How the blockers feature's Client Components send a Server Action (spec 08 S8, S10, S12).
 *
 * `action()` never throws for anything the server decided: a refusal comes back as a value. Two
 * things can still make the call throw in the browser:
 * - the save succeeded and the action redirected (spec 08 S12). Next.js delivers a redirect by
 *   rejecting the call with its own signal, which must travel on untouched: `unstable_rethrow`
 *   passes it back to Next.js, which then moves to the new page;
 * - the request never came back: no connection, or the page was opened before a new release and
 *   the server no longer knows the action (spec 08 S10). That becomes a plain failure, so the
 *   page keeps the cards and the choices and the founder can press again (spec 08 S8).
 *
 * Client-safe: no `server-only` line.
 */

import { unstable_rethrow } from 'next/navigation';

import type { ActionResult } from '@/lib/action-result';

/**
 * Sends one Server Action and always comes back with an `ActionResult`, unless the action
 * redirected.
 *
 * @param send calls the action with its one plain argument.
 * @param failedMessage what the page shows when the request itself failed. It holds no text, no
 *   name and no id (privacy rule 6).
 */
export async function sendAction<Output>(
  send: () => Promise<ActionResult<Output>>,
  failedMessage: string,
): Promise<ActionResult<Output>> {
  try {
    return await send();
  } catch (error) {
    unstable_rethrow(error);
    return {
      ok: false,
      error: { code: 'unavailable', reason: 'request_failed', message: failedMessage },
    };
  }
}
