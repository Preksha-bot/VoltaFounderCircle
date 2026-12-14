/**
 * The expected failures of the blockers feature, and how a refusal by the database becomes one
 * (phase2-code-standards, section 8; `docs/database.md`, section 9; CONTRACTS section 5,
 * "blockers").
 *
 * Every error here is safe to show as it is: a stable code, a stable reason and a plain message
 * with no blocker text, no name and no id in it (privacy rule 6).
 */

import { appError, databaseRuleBroken, isNotPermittedError, type AppError } from '@/lib/errors';

import { errorCopy, formCopy, formExtraCopy } from './copy';

/** The request was not shaped as the feature's schemas ask (lengths, closed sets, ids). */
export function invalidInputError(reason = 'invalid_input'): AppError {
  return appError('invalid_input', reason, errorCopy.invalidInput);
}

/** B10: the company has no free slot for what was sent. */
export function capReachedError(): AppError {
  return appError('conflict', 'blocker_cap_reached', formCopy.capMessage);
}

/** Spec 01 B-8: an open blocker that needs a status for this month's update has none. */
export function statusTapMissingError(): AppError {
  return appError('invalid_input', 'status_tap_missing', formExtraCopy.statusNeeded);
}

/** A listed topic is unknown or no longer active: the founder picks another. */
export function topicNotFoundError(): AppError {
  return appError('conflict', 'topic_not_found', errorCopy.topicNotFound);
}

/** 30 Nov: a typed topic of the main list came without the subtopic typed under it. */
export function typedSubtopicMissingError(): AppError {
  return appError('invalid_input', 'typed_subtopic_missing', errorCopy.typedSubtopicMissing);
}

/** 30 Nov: "Something else" was sent as a typed topic's name: no topic was named. */
export function typedTopicMissingError(): AppError {
  return appError('invalid_input', 'typed_topic_missing', errorCopy.typedTopicMissing);
}

/**
 * No blocker of that id is the caller's to act on: it does not exist, or the row rules hide it.
 * One answer for both, so the refusal never says which.
 */
export function blockerNotFoundError(): AppError {
  return appError('not_found', 'blocker_not_found', errorCopy.blockerNotFound);
}

/** I5: closing a blocker for a founder is for Volta staff only (not coaches, not founders). */
export function staffOnlyError(): AppError {
  return appError('not_allowed', 'staff_only', errorCopy.notAllowed);
}

/** Reason tokens of the database that mean "this person may not do this". */
const NOT_ALLOWED_TOKENS: ReadonlySet<string> = new Set([
  'founders_only',
  'network_not_enabled',
  'update_needs_a_founder',
]);

/** Reason tokens of the database that mean "what was sent cannot be saved as it is". */
const INVALID_INPUT_TOKENS: ReadonlySet<string> = new Set([
  'invalid_payload',
  'blocker_id_taken',
  'blockers_id_is_not_time_ordered',
]);

/** True for the length and closed-set constraints of `network.blockers` and `network.outcomes`. */
function isInputConstraint(token: string): boolean {
  if (token.startsWith('outcomes_')) return true;
  return (
    token.startsWith('blockers_') && (token.endsWith('_length') || token.endsWith('_is_known'))
  );
}

/**
 * Turns an error thrown by one of the save functions, or by taking a blocker down or closing it
 * as staff (migration 0020), into the `AppError` the contract names for it, keeping the
 * database's token as the reason. Postgres's own "not permitted" (42501), which those two
 * functions raise for a caller who may not use them, is `not_allowed`. The service logs every
 * `not_allowed` that comes from here (`refusedOrSaved`): after the role was checked, it most
 * often means a missing grant or policy.
 *
 * @returns null when the error is not a refusal a person can cause: a bug token
 *   (`blocker_is_locked`, `shared_blocker_is_locked`, `blocker_must_start_open`,
 *   `topic_added_without_a_blocker`, `founder_not_found`, `topics_specific_name_is_unique`) or
 *   broken infrastructure. The caller rethrows those, so `action()` logs them.
 */
export function refusalFromDatabase(error: unknown): AppError | null {
  if (isNotPermittedError(error)) {
    return appError('not_allowed', 'not_allowed', errorCopy.notAllowed);
  }
  const token = databaseRuleBroken(error);
  if (token === undefined) return null;

  if (token === 'blocker_cap_reached') return capReachedError();
  if (token === 'topic_not_found') return topicNotFoundError();
  if (token === 'blocker_not_found') return blockerNotFoundError();
  if (token === 'blocker_already_closed') {
    return appError('conflict', token, errorCopy.alreadyClosed);
  }
  if (token === 'helped_by_not_a_helper') {
    return appError('invalid_input', token, errorCopy.notAHelper);
  }
  // A final status whose date is earlier than the blocker's post: the clock stood later when
  // the blocker was posted than it does now. Nothing in what was sent is wrong, so a conflict.
  if (token === 'blockers_closed_at_not_before_posted_at') {
    return appError('conflict', token, errorCopy.closedBeforePosted);
  }
  if (NOT_ALLOWED_TOKENS.has(token)) return appError('not_allowed', token, errorCopy.notAllowed);
  if (INVALID_INPUT_TOKENS.has(token) || isInputConstraint(token)) return invalidInputError(token);
  return null;
}
