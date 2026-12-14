/**
 * Result type for expected failures.
 *
 * Services return a `Result` for anything a person can cause (a fifth blocker, a blocker that
 * is already locked, a page they may not open). Exceptions are kept for bugs and broken
 * infrastructure. See phase2-code-standards, section 3.
 */

import type { AppError } from './errors';

/** The outcome of a use case: a value, or an error that is safe to show. */
export type Result<T, E = AppError> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

/** Wraps a successful value. */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

/** Wraps an expected failure. */
export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}
