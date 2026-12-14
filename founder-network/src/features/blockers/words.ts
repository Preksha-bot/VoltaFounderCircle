/**
 * The closed sets of a blocker's life, as lists: the order the buttons are shown in, and the one
 * test for "does this status close the blocker" (spec 01 B-6, B-7; spec 02 B3; ASSUMPTIONS B11).
 *
 * Pure and without imports of ours beyond types: safe in a Server Component, a Client Component,
 * a Zod schema and a service alike. The words themselves are defined in `./types.ts`.
 */

import type { FinalStatus, SharingChoice, StatusTap } from './types';

/** The three statuses that close a blocker for good, in the order their buttons are shown. */
export const FINAL_STATUSES = [
  'solved',
  'solved_with_help',
  'no_longer_priority',
] as const satisfies readonly FinalStatus[];

/** The four status buttons, in the order they are shown (spec 01 B-6). */
export const STATUS_TAPS = [
  'still_stuck',
  ...FINAL_STATUSES,
] as const satisfies readonly StatusTap[];

/** The three who-sees-it buttons, in the order of the preview card (spec 02 B3, rows 10 to 12). */
export const SHARING_CHOICES = [
  'volta_only',
  'without_name',
  'with_name',
] as const satisfies readonly SharingChoice[];

/** Spec 01 B-7: true for the three statuses that close a blocker; false for "Still stuck". */
export function isFinalStatus(status: StatusTap): status is FinalStatus {
  return status !== 'still_stuck';
}

/** Spec 01 B-9: true for the two statuses that offer the optional "What helped?" line. */
export function offersWhatHelped(status: StatusTap): boolean {
  return status === 'solved' || status === 'solved_with_help';
}

/** F11: true for the one status that offers "Who helped?". */
export function offersWhoHelped(status: StatusTap): boolean {
  return status === 'solved_with_help';
}

/**
 * The prefix of the names of this feature's own form controls in the monthly form (C3). The host
 * form's answers are every named control WITHOUT it; a name with it is never passed through as
 * an answer, and the stand-in OS's draft store refuses one (privacy rule 5).
 */
export const NETWORK_FIELD_PREFIX = 'network-';
