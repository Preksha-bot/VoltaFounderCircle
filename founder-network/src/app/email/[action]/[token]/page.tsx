/**
 * `/email/[action]/[token]`: the Confirm page of the weekly email's three no-login links (F8;
 * spec 01 E-8, E-9; spec 07 A1.3 to A1.10; ASSUMPTIONS H2, H4, I4; CONTRACTS, section 4 and
 * positions 14 and 16). `[action]` is `stop`, `not_this_time` or `did_you_talk`; `[token]` is
 * the signed code the email carried.
 *
 * Outside the `(os)` group: no shell, no menu, and nobody is signed in. The signed code is the
 * only thing that says who the page is for.
 *
 * OPENING THIS PAGE CHANGES NOTHING (spec 07 A1.7). Mail scanners open every link in an email,
 * so the page only reads: `getEmailConfirmPage` writes nothing, and the page has no script that
 * submits. The one thing that records an answer is a person pressing "Confirm", which posts the
 * panel's plain `<form>` to the digest feature's Server Action; that action checks the code
 * again.
 *
 * The page holds no rule. It reads its address, asks whether the page is available at all, loads
 * the view through the service and hands it to the feature's component.
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { checkAccess, type PublicAccessRule } from '@/app-context/access';
import { getRequestContext } from '@/app-context/page';
import {
  EmailConfirmPanel,
  EmailLinkNotAvailable,
  getEmailConfirmPage,
  STOP_ACTION,
} from '@/features/digest';

/**
 * Not in the drafts: the address of a Confirm page holds a signed code, so the page asks search
 * engines not to list it and asks the browser not to pass its address on to another site. The
 * Confirm form posts to this same site, which `same-origin` leaves untouched.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'same-origin',
};

/** What Next.js passes the page: the two segments of its address and its query, as promises. */
interface EmailConfirmPageProps {
  readonly params: Promise<{ readonly action: string; readonly token: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * I4: "Stop these emails" keeps working while the off switch is set (`'anyone_always'`). The
 * two answers, and any other word in the address, are refused then (`'anyone'`). The same two
 * rules guard the Server Action behind the Confirm button.
 */
function accessRuleFor(action: string): PublicAccessRule {
  return action === STOP_ACTION ? 'anyone_always' : 'anyone';
}

/**
 * Renders the Confirm page: the choice with one "Confirm" button, what is already on record, or
 * why the link can no longer be used. While the off switch is set, "Not this time" and "Did you
 * and … talk?" show the not-available notice and nothing else (CONTRACTS, section 0 rule 7).
 */
export default async function EmailConfirmPage({
  params,
  searchParams,
}: EmailConfirmPageProps): Promise<ReactElement> {
  const { action, token } = await params;
  const ctx = await getRequestContext();

  const refusal = checkAccess(accessRuleFor(action), ctx.config.isNetworkEnabled, null);
  if (refusal !== null) return <EmailLinkNotAvailable reason={refusal} />;

  const view = await getEmailConfirmPage(ctx, { action, token });
  return <EmailConfirmPanel view={view} action={action} token={token} query={await searchParams} />;
}
