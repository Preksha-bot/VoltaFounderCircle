/**
 * How the staff controls on a blocker's own page send a Server Action (F14; ASSUMPTIONS I5, E14;
 * spec 08 S8, S10, S12).
 *
 * `action()` never throws for anything the server decided: a refusal comes back as a value. Two
 * things can still make the call throw in the browser:
 * - the save succeeded and the action redirected (a take-down ends on the dashboard). Next.js
 *   delivers a redirect by rejecting the call with its own signal, which must travel on
 *   untouched: `unstable_rethrow` passes it back to Next.js, which then moves to the new page;
 * - the request never came back: no connection, or the page was opened before a new release.
 *   That becomes a plain failure, so the page keeps the warning open and staff can press again.
 *
 * The blockers feature sends its own actions the same way (`blockers/components/send-action.ts`);
 * a feature's components are not shared, so the few lines are written here too.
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
export async function sendStaffAction<Output>(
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
