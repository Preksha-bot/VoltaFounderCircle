/**
 * Application errors: the expected failures a founder or staff member can run into.
 *
 * `code` is a small closed set that maps one-to-one to an HTTP status
 * (`HTTP_STATUS_BY_ERROR_CODE` below, applied by `route()` in `src/app-context/route.ts`).
 * `reason` is a stable, more specific token for the screen or a test to branch on
 * (`'blocker_cap_reached'`, `'already_locked'`). `message` is plain wording that is safe to
 * show: it never contains blocker text, reply text, names or email addresses.
 */

/** The closed set of error kinds. Each maps to exactly one HTTP status. */
export type AppErrorCode =
  'invalid_input' | 'not_signed_in' | 'not_allowed' | 'not_found' | 'conflict' | 'unavailable';

/** An expected failure, returned inside a `Result`. */
export interface AppError {
  readonly code: AppErrorCode;
  /** A stable token naming the exact rule that refused the request. */
  readonly reason: string;
  /** Wording that can be shown to the person as it is. */
  readonly message: string;
}

/** Builds an `AppError`. */
export function appError(code: AppErrorCode, reason: string, message: string): AppError {
  return { code, reason, message };
}

/** The HTTP status each error kind is reported with. */
export const HTTP_STATUS_BY_ERROR_CODE: Readonly<Record<AppErrorCode, number>> = {
  invalid_input: 400,
  not_signed_in: 401,
  not_allowed: 403,
  not_found: 404,
  conflict: 409,
  unavailable: 503,
};

/** Postgres's error code for a refused row rule or a missing privilege. */
export const NOT_PERMITTED_SQL_STATE = '42501';

const SQL_STATE_PATTERN = /^[0-9A-Z]{5}$/;

/**
 * A reason token as our own triggers and functions raise it: one word of letters, digits and
 * underscores. A message of any other shape did not come from our rules. It may be the Founder
 * OS's own wording, with a name or an address in it, and must never reach a log line or a
 * screen (privacy rule 6).
 */
const RULE_TOKEN_PATTERN = /^[A-Za-z0-9_]{1,64}$/;

/**
 * The codes Postgres reports a broken constraint with: unique (23505), check (23514) and
 * foreign key (23503). The last can happen to anyone since a take-down deletes a blocker: a
 * reply sent in the same moment finds its blocker gone.
 */
const CONSTRAINT_SQL_STATES: ReadonlySet<string> = new Set(['23505', '23514', '23503']);

/** Reads one string property off a thrown value, whatever was thrown. */
function stringPropertyOf(error: unknown, property: string): string | undefined {
  if (typeof error !== 'object' || error === null || !(property in error)) return undefined;
  const value: unknown = Reflect.get(error, property);
  return typeof value === 'string' ? value : undefined;
}

/**
 * Reads Postgres's five-character error code off a thrown value.
 *
 * @returns the code, or `undefined` when the value carries none (it did not come from the
 *   database). Safe to log: a code holds nothing of a person's.
 *
 * @example
 * sqlStateOf({ code: '23505' }); // '23505'
 * sqlStateOf(new Error('boom')); // undefined
 */
export function sqlStateOf(error: unknown): string | undefined {
  const code = stringPropertyOf(error, 'code');
  return code !== undefined && SQL_STATE_PATTERN.test(code) ? code : undefined;
}

/**
 * True when the database itself refused the statement: a row rule said no, or the role has no
 * privilege on the object (SQLSTATE 42501).
 *
 * A service checks the caller's role before it writes, so on a correctly set-up database this
 * is rare: a request built by hand, or two changes racing. On a database that is still being
 * connected it usually means a missing `grant` or policy, which is why the callers log it.
 */
export function isNotPermittedError(error: unknown): boolean {
  return sqlStateOf(error) === NOT_PERMITTED_SQL_STATE;
}

/**
 * Reads the rule name out of an error raised by the database.
 *
 * Our triggers and functions refuse a write with `raise exception '<reason>'` (SQLSTATE P0001),
 * and Postgres reports a broken unique, check or foreign-key constraint with the constraint's name. Either
 * way the caller gets one token to translate into an `AppError`, and never has to parse prose.
 *
 * P0001 is also what any other `raise exception` uses, the Founder OS's own triggers included,
 * so a message is returned only when it has the shape of a token (`RULE_TOKEN_PATTERN`).
 *
 * @returns the reason token, or `undefined` when the error did not come from a database rule.
 *
 * @example
 * databaseRuleBroken({ code: 'P0001', message: 'blocker_cap_reached' }); // 'blocker_cap_reached'
 * databaseRuleBroken({ code: 'P0001', message: 'user a@b.example not allowed' }); // undefined
 */
export function databaseRuleBroken(error: unknown): string | undefined {
  const code = sqlStateOf(error);
  if (code === 'P0001') {
    const message = stringPropertyOf(error, 'message');
    return message !== undefined && RULE_TOKEN_PATTERN.test(message) ? message : undefined;
  }
  if (CONSTRAINT_SQL_STATES.has(code ?? '')) return stringPropertyOf(error, 'constraint');
  return undefined;
}
