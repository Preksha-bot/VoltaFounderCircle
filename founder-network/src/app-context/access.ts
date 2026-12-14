/**
 * The one access check behind every page guard and every Server Action (spec 08 S11, H6, H7).
 *
 * "Hiding a menu is not security: the routes AND the row rules must refuse too" (spec 08 H6).
 * The row rules refuse in the database (`network.has_network_access()`); this is the routes'
 * half, kept in one pure function so `page.ts` and `action.ts` cannot drift apart.
 */

import type { ActionError } from '@/lib/action-result';

import type { CurrentPerson } from './types';

/** Who may open a page or call an action. */
export type AccessRule =
  /** A founder the Founders Circle is switched on for (I3). Every founder-facing screen. */
  | 'founder_with_network'
  /** Volta staff or a coach (C7, I1): the dashboard. */
  | 'staff_or_coach'
  /**
   * Any signed-in person, with or without the network. For the stand-in OS's own pages and
   * actions, which exist whether or not the network is on. The off switch is NOT applied.
   */
  | 'signed_in'
  /**
   * Nobody needs to be signed in, and the off switch IS applied: the token-verified email
   * answers "Not this time" and "Did you and … talk?" (spec 07 A1.3). The signed link says who it
   * is for; the handler checks it.
   */
  | 'anyone'
  /**
   * Nobody needs to be signed in, and the off switch is NOT applied. For the two things that
   * must work whatever the switch says:
   * - "Stop these emails" (I4; spec 07 A3.10, D3): the link is a promise printed in an email
   *   that was already delivered, so it keeps working while the feature is hidden;
   * - the stand-in OS's own signed-out actions, such as picking a person on `/sign-in` (J1): the
   *   stand-in OS exists whether or not the network is on (spec 08 H7).
   * Nothing else may use it: a handler under this rule runs for everyone on the internet.
   */
  | 'anyone_always';

/** The access rules that need no signed-in person: their handler gets a plain `AppContext`. */
export type PublicAccessRule = Extract<AccessRule, 'anyone' | 'anyone_always'>;

/** True for a rule that needs no signed-in person. */
export function isPublicAccessRule(rule: AccessRule): rule is PublicAccessRule {
  return rule === 'anyone' || rule === 'anyone_always';
}

/** Why access was refused. Stable tokens: a page or a test can branch on them. */
export type AccessRefusal =
  /** Nobody is signed in. A page redirects to sign-in; an action returns `not_signed_in`. */
  | 'not_signed_in'
  /** I3: the off switch is set (`config.isNetworkEnabled` is false). */
  | 'network_off'
  /** The person is staff or a coach, and this is for founders. Same token as the database's. */
  | 'founders_only'
  /** I3: a founder who is not on the pilot list. Same token as the database's. */
  | 'network_not_enabled'
  /** The person is a founder, and this is for Volta staff and coaches. */
  | 'staff_or_coach_only';

/**
 * Decides whether a request passes an access rule.
 *
 * @param person the signed-in person, or null when nobody is signed in.
 * @returns null when access is allowed, otherwise the reason it is refused.
 */
export function checkAccess(
  rule: AccessRule,
  isNetworkEnabled: boolean,
  person: CurrentPerson | null,
): AccessRefusal | null {
  if (rule === 'anyone_always') return null;
  if (rule !== 'anyone' && person === null) return 'not_signed_in';
  if (rule === 'signed_in') return null;
  if (!isNetworkEnabled) return 'network_off';
  if (rule === 'anyone' || person === null) return null;

  if (rule === 'founder_with_network') {
    if (person.role !== 'founder') return 'founders_only';
    return person.hasNetworkAccess ? null : 'network_not_enabled';
  }
  return person.role === 'founder' ? 'staff_or_coach_only' : null;
}

// Wording not in the drafts: the specs give no sentence for a refused request (spec 08, table
// (b): "Final-save failure message NOT STATED"). These are plain placeholders, each safe to show
// as it is. A feature that needs different words shows its own, keyed on `reason`.
const NOT_SIGNED_IN_MESSAGE = 'Please sign in to continue.';
const NOT_AVAILABLE_MESSAGE = 'The Founders Circle is not available right now.';
const NOT_SWITCHED_ON_MESSAGE = 'The Founders Circle is not switched on for you yet.';
const NOT_FOR_YOU_MESSAGE = 'This is not available for your account.';

const ERROR_BY_REFUSAL: Readonly<Record<AccessRefusal, ActionError>> = {
  not_signed_in: { code: 'not_signed_in', reason: 'not_signed_in', message: NOT_SIGNED_IN_MESSAGE },
  network_off: { code: 'not_allowed', reason: 'network_off', message: NOT_AVAILABLE_MESSAGE },
  founders_only: { code: 'not_allowed', reason: 'founders_only', message: NOT_FOR_YOU_MESSAGE },
  network_not_enabled: {
    code: 'not_allowed',
    reason: 'network_not_enabled',
    message: NOT_SWITCHED_ON_MESSAGE,
  },
  staff_or_coach_only: {
    code: 'not_allowed',
    reason: 'staff_or_coach_only',
    message: NOT_FOR_YOU_MESSAGE,
  },
};

/** The error a Server Action returns for a refused request. Its `reason` is the refusal. */
export function accessError(refusal: AccessRefusal): ActionError {
  return ERROR_BY_REFUSAL[refusal];
}
