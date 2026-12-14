/**
 * `POST /email/stop/[token]/one-click`: where a mail app's own Unsubscribe button posts (F8;
 * spec 07 D2, A3.10; ASSUMPTIONS H6, I4; CONTRACTS, section 4 and position 15).
 *
 * Every weekly email carries two headers, `List-Unsubscribe` with this address and
 * `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058). A mail app that shows its own
 * Unsubscribe button sends the request itself, with no cookies and no sign-in, when the person
 * presses that button. The signed code in the address is the only proof of who it is for, and
 * `confirmEmailLink` checks it. The request's body is not read: it says nothing the address does
 * not.
 *
 * Only POST is answered, so opening the address changes nothing (spec 07 A1.7). The folder sits
 * under `[action]` beside the Confirm page, but the address exists for `stop` alone: any other
 * word is not found. The off switch is not applied (I4): the stop link is a promise printed in
 * an email that was already delivered.
 */

import { notFound } from 'next/navigation';

import { route } from '@/app-context/route';
import { confirmEmailLink, STOP_ACTION } from '@/features/digest';

/** What Next.js passes the handler: the two segments of the address, as a promise. */
interface OneClickRouteContext {
  readonly params: Promise<{ readonly action: string; readonly token: string }>;
}

/**
 * Switches the whole weekly email off for the founder the signed code names.
 *
 * @returns 200 once the email is off (a repeat is harmless: spec 07 A1.9); 400 for a code that
 *   is not ours and 409 for one that has expired, each with the plain error `route()` writes;
 *   404 for any `[action]` but `stop`.
 */
export async function POST(_request: Request, { params }: OneClickRouteContext): Promise<Response> {
  const { action, token } = await params;
  // Before `route()`, which would take the signal `notFound()` throws for an unexpected failure.
  if (action !== STOP_ACTION) notFound();

  return route({ name: 'digest.one_click_stop' }, (ctx) =>
    confirmEmailLink(ctx, { action, token }),
  );
}
