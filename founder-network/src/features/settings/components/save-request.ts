/**
 * How the section's controls send a save from the browser, and what they remember about it
 * (connection C9; phase2-code-standards, section 5: "a failed save keeps what the founder
 * entered").
 *
 * Client-safe: no `server-only` line, and nothing here but plain data and one small function.
 */

import type { ActionResult } from '@/lib/action-result';

import { settingsCopy } from '../copy';

/** What a control shows about its last save: nothing yet, that it is saved, or why it failed. */
export type SaveStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'failed'; readonly message: string };

/** Nothing to report: no save was made yet, or the founder has edited since. */
export const NOTHING_TO_REPORT: SaveStatus = { kind: 'idle' };

/** The last change is saved. */
export const SAVED: SaveStatus = { kind: 'saved' };

/**
 * Sends one Server Action and always comes back with an `ActionResult`.
 *
 * `action()` never throws for anything the server decided. What can still throw is the request
 * itself (no connection, the server gone). That is turned into a failure with the section's own
 * message, so the control can put the switch back and say so, instead of leaving an unhandled
 * rejection and a switch that shows something that was not saved.
 */
export async function sendSave<Output>(
  send: () => Promise<ActionResult<Output>>,
): Promise<ActionResult<Output>> {
  try {
    return await send();
  } catch {
    return {
      ok: false,
      error: { code: 'unavailable', reason: 'request_failed', message: settingsCopy.saveFailed },
    };
  }
}
