'use server';

/**
 * The digest feature's Server Action: what the "Confirm" button of a no-login Confirm page does
 * (F8; spec 01 E-8, E-9; spec 07 A1.3, A1.6, A1.8, A1.9; ASSUMPTIONS H2, H4, I4).
 *
 * Nobody is signed in on a Confirm page. The signed code in the address is the only proof of who
 * is asking, and `confirmEmailLink` checks it again on every press: a Server Action is a public
 * endpoint, so nothing here trusts what the page showed (spec 08 S11).
 *
 * There are two `action(...)` calls behind the one exported function, because the off switch
 * applies to two of the three links and not to the third (I4):
 * - "Stop these emails" runs under `'anyone_always'`: the off switch is NOT applied, because the
 *   link is a promise printed in an email that was already delivered. Its schema accepts the
 *   `stop` action and nothing else, so no other answer can come in by that door.
 * - "Not this time" and "Did you and … talk?" run under `'anyone'`: the off switch IS applied,
 *   and while it is set they are refused with `network_off`.
 *
 * Only the form's function is exported: everything exported from this file can be called from
 * the browser.
 */

import { redirect } from 'next/navigation';

import { action } from '@/app-context/action';

import { readConfirmForm } from './confirm-form';
import { emailConfirmResultPath, STOP_ACTION } from './link-addresses';
import { answerLinkInputSchema, stopLinkInputSchema } from './schemas';
import { confirmEmailLink } from './service';

/** I4: "Stop these emails". Works whatever the off switch says; takes the `stop` action only. */
const confirmStop = action(
  { allow: 'anyone_always', input: stopLinkInputSchema, name: 'digest.confirm_stop' },
  (ctx, input) => confirmEmailLink(ctx, input),
);

/** "Not this time" and "Did you and … talk?". Refused while the off switch is set (I4). */
const confirmAnswer = action(
  { allow: 'anyone', input: answerLinkInputSchema, name: 'digest.confirm_answer' },
  (ctx, input) => confirmEmailLink(ctx, input),
);

/**
 * Records the answer of a Confirm page, then sends the browser back to the same page, which
 * shows what is now on record (spec 07 A1.6; CONTRACTS, position 16).
 *
 * It is the `action` of a plain `<form>`, so the page needs no script (spec 07 A1.8). The form
 * carries the two segments of the page's own address. The one that names the action picks which
 * of the two actions above runs; anything that is not `stop` goes to the one the off switch
 * applies to, whose schema refuses every word but its own two.
 *
 * A press that did not save (the link is not usable any more, the off switch is set, something
 * failed on our side) also returns to the page, marked as not saved. The page then says why the
 * link cannot be used, or shows the button again with a line above it. Pressing twice is
 * harmless (spec 07 A1.9).
 *
 * It never signs anybody in and never shows anything about the person (spec 07 A1.10).
 */
export async function confirmEmailLinkFromForm(formData: FormData): Promise<void> {
  const link = readConfirmForm(formData);
  const confirm = link.action === STOP_ACTION ? confirmStop : confirmAnswer;
  const result = await confirm(link);
  redirect(emailConfirmResultPath(link.action, link.token, result.ok));
}
