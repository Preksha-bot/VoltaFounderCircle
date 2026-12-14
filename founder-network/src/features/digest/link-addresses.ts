/**
 * The paths the digest feature writes: the pages its emails link to, the Confirm page of a
 * no-login link, and the address a mail app's own Unsubscribe button posts to (F8; spec 07 A1,
 * D2; CONTRACTS, section 4 "Addresses" and position 15).
 *
 * Pure text in, text out: no signer, no clock, no context. The signed codes themselves are made
 * and checked in `./links.ts`.
 */

import type { EmailLinkAction } from './types';

/**
 * The `[action]` segment of "Stop these emails": the one no-login link the off switch does not
 * apply to (I4), and the one a mail app's own Unsubscribe button posts to. Declared once, for
 * the Confirm page, the one-click route, the Server Action and the page's wording.
 */
export const STOP_ACTION = 'stop' satisfies EmailLinkAction;

/** Stands in for a segment that cannot be one, so a broken address still leads to a Confirm page. */
const EMPTY_SEGMENT = '-';

/** The two segments a browser reads as "this folder" and "the folder above". */
const DOT_SEGMENTS: readonly string[] = ['.', '..'];

/** The last segment of the one-click address (CONTRACTS, position 15). */
const ONE_CLICK_SEGMENT = 'one-click';

/** The network page: where the sign-in link of an answer's Confirm page leads back to. */
export const NETWORK_PAGE_PATH = '/network';

/** Our section of the Settings page (H5): "Choose what's in this email". */
export const SETTINGS_SECTION_PATH = '/settings#founder-network';

/** Someone else's shared blocker: reply or offer a call. Behind sign-in (spec 07 A1.4). */
export function boardBlockerPath(blockerId: string): string {
  return `/network/board/${encodeURIComponent(blockerId)}`;
}

/** The founder's own blocker: its replies and its status. Behind sign-in (spec 07 A1.4). */
export function ownBlockerPath(blockerId: string): string {
  return `/network/blockers/${encodeURIComponent(blockerId)}`;
}

/**
 * The path of a Confirm page, from its two segments.
 *
 * Both are escaped, and an empty or dot segment is replaced, so whatever a form sent, the result
 * is a path under `/email/` on this site and can be redirected to safely.
 */
export function emailConfirmPath(action: string, token: string): string {
  const segment = (value: string): string =>
    value === '' || DOT_SEGMENTS.includes(value) ? EMPTY_SEGMENT : encodeURIComponent(value);
  return `/email/${segment(action)}/${segment(token)}`;
}

/**
 * The name and the value of the mark a Confirm page's address carries after a Confirm that did
 * not save: `?notSaved=1`. It says nothing about the person or the answer.
 *
 * Not in the drafts: CONTRACTS position 16 sends the browser back to the same address and does
 * not say how a press that failed is told apart from a page that was only opened.
 */
const NOT_SAVED_PARAM = 'notSaved';
const NOT_SAVED_VALUE = '1';

/**
 * Where the Confirm button sends the browser back to: the same Confirm page (CONTRACTS, position
 * 16), which then shows what is on record. After a Confirm that did not save, the address
 * carries the mark that makes the page say so above the button.
 */
export function emailConfirmResultPath(action: string, token: string, wasSaved: boolean): string {
  const path = emailConfirmPath(action, token);
  return wasSaved ? path : `${path}?${NOT_SAVED_PARAM}=${NOT_SAVED_VALUE}`;
}

/**
 * Reads the mark of `emailConfirmResultPath` from a Confirm page's query, as Next.js hands it
 * over.
 */
export function wasNotSaved(
  query: Readonly<Record<string, string | readonly string[] | undefined>>,
): boolean {
  return query[NOT_SAVED_PARAM] === NOT_SAVED_VALUE;
}

/**
 * The address a mail app's own Unsubscribe button posts to, from a stop link (spec 07 D2;
 * CONTRACTS, position 15): the same signed code, at `…/one-click`.
 */
export function oneClickUrlOf(stopUrl: string): string {
  return `${stopUrl}/${ONE_CLICK_SEGMENT}`;
}
