/**
 * Where to send a person after they sign in (spec 07 A1.5; ASSUMPTIONS H7).
 *
 * A link from the weekly email that needs sign-in goes to `/sign-in?returnTo=<path>`, and after
 * sign-in the founder lands on the page the link named. `returnTo` comes from the web address,
 * so anyone can write anything there: it is accepted only as a path on this site, which is what
 * stops the sign-in page being used to bounce a founder to someone else's site (an "open
 * redirect").
 */

/** Where a person goes after sign-in when no usable `returnTo` was given. */
export const DEFAULT_RETURN_TO = '/dashboard';

/** The stand-in sign-in page (J1). A real OS has its own. */
export const SIGN_IN_PATH = '/sign-in';

/** Longer than any path of ours with its query string; anything longer is not one of ours. */
const MAX_RETURN_TO_LENGTH = 512;

/** A base that no real link uses, so a value that resolves away from it is not a local path. */
const PLACEHOLDER_ORIGIN = 'http://return-to.invalid';

const FIRST_PRINTABLE_CHARACTER_CODE = 0x20;
const DELETE_CHARACTER_CODE = 0x7f;

/**
 * True for a backslash or a control character. Browsers read `/\` as `//`, and drop tabs and
 * line breaks inside an address, so either could turn a local-looking path into another site.
 */
function hasUnsafeCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return (
      character === '\\' || code < FIRST_PRINTABLE_CHARACTER_CODE || code === DELETE_CHARACTER_CODE
    );
  });
}

/**
 * Returns `value` when it is a path on this site, otherwise `DEFAULT_RETURN_TO`.
 *
 * Accepted: a string that starts with one `/`, such as `/network?tab=help`. Refused: another
 * site (`https://…`, `//…`, `/\…`, or a path whose dot segments resolve to `//…`), anything
 * with a backslash or a control character, the sign-in page itself (it would loop), and anything
 * that is not a string.
 *
 * @example
 * safeReturnTo('/network?tab=help'); // '/network?tab=help'
 * safeReturnTo('//evil.example'); // '/dashboard'
 *
 * @param value the raw `returnTo` from `searchParams` or a form.
 */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_RETURN_TO;
  if (value.length === 0 || value.length > MAX_RETURN_TO_LENGTH) return DEFAULT_RETURN_TO;
  if (!value.startsWith('/') || value.startsWith('//') || hasUnsafeCharacter(value)) {
    return DEFAULT_RETURN_TO;
  }

  let resolved: URL;
  try {
    resolved = new URL(value, PLACEHOLDER_ORIGIN);
  } catch {
    return DEFAULT_RETURN_TO;
  }
  if (resolved.origin !== PLACEHOLDER_ORIGIN) return DEFAULT_RETURN_TO;
  // The check above the `try` saw the value as it was written. Resolving removes dot segments,
  // so `/.//evil.example` becomes `//evil.example`, which a browser opens as another site. The
  // path that is returned is the one that must not start with two slashes.
  if (resolved.pathname.startsWith('//')) return DEFAULT_RETURN_TO;
  if (resolved.pathname === SIGN_IN_PATH || resolved.pathname.startsWith(`${SIGN_IN_PATH}/`)) {
    return DEFAULT_RETURN_TO;
  }
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

/** Builds the sign-in address that brings a person back to `returnTo` afterwards. */
export function signInUrl(returnTo: string): string {
  return `${SIGN_IN_PATH}?returnTo=${encodeURIComponent(safeReturnTo(returnTo))}`;
}
