/**
 * What a Server Action hands back to the page that called it.
 *
 * A Server Action's return value crosses to the browser, so it has to be plain data. An
 * `ActionResult` is the serialisable twin of `Result<T, AppError>`: a value, or an error the page
 * can show as it is. The `action()` helper in `src/app-context/action.ts` is the only place that
 * builds one.
 */

import type { AppError, AppErrorCode } from './errors';
import type { Result } from './result';

/** The error half of an `ActionResult`: plain strings only, safe to show and to send. */
export interface ActionError {
  /** The kind of failure. See `AppErrorCode`. */
  readonly code: AppErrorCode;
  /** A stable token naming the exact rule that refused the request, for the page to branch on. */
  readonly reason: string;
  /** Wording that can be shown to the person as it is (privacy rule 6: no text, no names). */
  readonly message: string;
}

/** The outcome of a Server Action: the value, or an error the page can show. */
export type ActionResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ActionError };

/**
 * Turns a service's `Result` into the shape a Server Action returns.
 *
 * Only `code`, `reason` and `message` are copied, so nothing else an error object might carry
 * can reach the browser.
 */
export function toActionResult<T>(result: Result<T, AppError>): ActionResult<T> {
  if (result.ok) return { ok: true, value: result.value };
  const { code, reason, message } = result.error;
  return { ok: false, error: { code, reason, message } };
}
