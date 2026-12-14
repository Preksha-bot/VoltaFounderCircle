/**
 * What the help feature's Client Components do in the browser besides rendering: send a Server
 * Action, copy a message, and open a founder's own tool (spec 07 A2.5, A2.6, D4; spec 04 C11,
 * C13).
 *
 * Nothing here sends a message for anyone: the founder presses send in their own tool (spec 04
 * C16). Client-safe: no `server-only` line. The three browser functions are called from event
 * handlers only, so the copy and the opened link belong to the tap that asked for them.
 */

import type { ActionResult } from '@/lib/action-result';

import { helpCopy } from '../copy';

/**
 * Sends one Server Action and always comes back with an `ActionResult`.
 *
 * `action()` never throws for anything the server decided. What can still throw is the request
 * itself (no connection, the server gone). That becomes a failure with a plain message, so the
 * control keeps what the founder entered and says so (phase2-code-standards, section 5).
 */
export async function sendAction<Output>(
  send: () => Promise<ActionResult<Output>>,
): Promise<ActionResult<Output>> {
  try {
    return await send();
  } catch {
    return {
      ok: false,
      error: { code: 'unavailable', reason: 'request_failed', message: helpCopy.requestFailed },
    };
  }
}

/**
 * Copies text to the clipboard of the person who tapped.
 *
 * @returns false when the browser refuses (the page is not served securely, or access is
 *   denied). The text stays on the page with its own "Copy" for that case (spec 07 A2.5).
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens the founder's own email app or Slack through a `mailto:` or `slack:` link (spec 07 D4).
 * The page stays where it is: the device hands the link to the app.
 */
export function openOwnTool(url: string): void {
  window.location.assign(url);
}

/**
 * Opens a web page in a new tab without handing it a reference back to ours: the helper's own
 * booking tool (spec 04 C11).
 */
export function openInNewTab(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}
