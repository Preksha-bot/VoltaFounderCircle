/**
 * STAND-IN. The addresses of the stand-in sign-in page, and what its query says (ASSUMPTIONS
 * J1; spec 07 A1.5). Pure.
 */

import { DEFAULT_RETURN_TO, safeReturnTo, SIGN_IN_PATH } from '@/app-context/return-to';

/** The query parameter that tells the sign-in page a pick did not work. It carries no detail. */
export const SIGN_IN_FAILED_PARAM = 'failed';

/**
 * What the stand-in settings page hands its guard as `returnTo`: the page, at the Founder
 * network's own section (CONTRACTS, section 4: `/settings#founder-network`).
 *
 * The weekly email's "Choose what's in this email" link names that section (H5), and a browser
 * never sends the part after `#` to the server. So a founder who has to sign in first would
 * land at the top of the page; with this they land on the section the link named (spec 07
 * A1.5). Somebody who opened Settings from the menu is already signed in and is not moved.
 */
export const SETTINGS_RETURN_TO = '/settings#founder-network';

/**
 * The sign-in address to go back to when a pick did not work: the list again, with a message,
 * still remembering the page to land on afterwards.
 *
 * @param returnTo the raw `returnTo` the form sent. Used through `safeReturnTo` only.
 */
export function signInFailedUrl(returnTo: unknown): string {
  const params = new URLSearchParams({ [SIGN_IN_FAILED_PARAM]: '1' });
  const safe = safeReturnTo(returnTo);
  if (safe !== DEFAULT_RETURN_TO) params.set('returnTo', safe);
  return `${SIGN_IN_PATH}?${params.toString()}`;
}

/** What the sign-in page reads from its own address. */
export interface SignInQuery {
  /** Where to go after sign-in: always a path on this site. */
  readonly returnTo: string;
  /** True when the last pick could not be signed in. */
  readonly hasFailed: boolean;
}

/**
 * Reads the sign-in page's query (`?returnTo=…&failed=1`).
 *
 * Anyone can write anything into an address, so `returnTo` only ever comes out through
 * `safeReturnTo`: another site, a repeated parameter or a missing one all become `/dashboard`.
 *
 * @param searchParams the page's `searchParams`, as Next.js gives them.
 */
export function readSignInQuery(
  searchParams: Readonly<Record<string, string | readonly string[] | undefined>>,
): SignInQuery {
  return {
    returnTo: safeReturnTo(searchParams.returnTo),
    hasFailed: searchParams[SIGN_IN_FAILED_PARAM] !== undefined,
  };
}
