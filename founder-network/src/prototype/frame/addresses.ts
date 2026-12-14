/**
 * PROTOTYPE ONLY. The addresses of the prototype's two own pages (ARCHITECTURE, section 6;
 * CONTRACTS, section 4). Plain constants and pure functions, so a Client Component may import
 * them.
 */

/** The outbox: every email the stand-in sender kept instead of sending (connection C5). */
export const PROTOTYPE_EMAILS_PATH = '/prototype/emails';

/** The controls: the clock, the jobs, the reset, and who is signed in (J5, C6, J2). */
export const PROTOTYPE_CONTROLS_PATH = '/prototype/controls';

/** The name of the search parameter that opens one email on the outbox page. */
export const OPEN_EMAIL_PARAMETER = 'email';

/**
 * The address of the outbox with one email open.
 *
 * @param emailId the outbox row's id: an opaque uuid, nothing about the person it was for.
 */
export function openEmailAddress(emailId: string): string {
  return `${PROTOTYPE_EMAILS_PATH}?${OPEN_EMAIL_PARAMETER}=${encodeURIComponent(emailId)}`;
}
