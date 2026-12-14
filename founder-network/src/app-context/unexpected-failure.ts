/**
 * What `action()`, `route()` and a page that fails to render do with a failure nobody expected:
 * a bug, or the database down (phase2-code-standards, section 8).
 *
 * The failure is logged once, with an id to find it by, and the caller gets a generic
 * `unavailable` error (a page: the plain sentence of its error file). The thrown error's MESSAGE
 * is never logged or returned by us: it may quote what a person typed (privacy rule 6). What is
 * logged is the error's kind, the name of a database rule that refused the write and Postgres's
 * error code: all three are ours, none is input.
 */

import 'server-only';

import type { ActionError } from '@/lib/action-result';
import { databaseRuleBroken, sqlStateOf } from '@/lib/errors';
import { errorKind, errorLocation, type Logger } from '@/lib/logger';

// Wording not in the drafts: see the note in `./access.ts`.
/** The error a caller gets for an unexpected failure. Code `unavailable`, HTTP 503. */
export const UNAVAILABLE_ERROR: ActionError = {
  code: 'unavailable',
  reason: 'unexpected_error',
  message: 'Something went wrong on our side. Please try again.',
};

/**
 * Logs an unexpected failure without its message, as `action.failed` or `route.failed`.
 *
 * @param source which helper caught it. It names the log event and the field the label goes in.
 * @param name the action's or the route's own label, for example `'blockers.post'`.
 */
export function logUnexpectedFailure(
  logger: Logger,
  source: 'action' | 'route',
  requestId: string,
  name: string | undefined,
  error: unknown,
): void {
  logger.error(`${source}.failed`, {
    requestId,
    [source]: name,
    errorKind: errorKind(error),
    databaseRule: databaseRuleBroken(error),
    sqlState: sqlStateOf(error),
    // Without the place, `errorKind: "TypeError"` is all a maintainer would have to go on.
    location: errorLocation(error),
  });
}

/** What Next.js says about a request it could not finish (`onRequestError`). */
export interface RenderFailure {
  /** The route's file path as a pattern, for example `/(os)/network/blockers/[blockerId]`. */
  readonly routePath: string;
  /** Where it failed: `render` for a page; `route`, `action` or `proxy` otherwise. */
  readonly routeType: string;
  /** The thrown value. Its message is never read here. */
  readonly error: unknown;
}

/** The short code React gives an error it caught while rendering, when the value carries one. */
function digestOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('digest' in error)) return undefined;
  return typeof error.digest === 'string' ? error.digest : undefined;
}

/**
 * Logs a failure that Next.js caught outside `action()` and `route()`, as `render.failed`: in
 * practice a page whose read threw while it was rendering. Called from `src/instrumentation.ts`.
 *
 * Logged: the route as a pattern, never the address that was asked for (an address can end in a
 * no-login link's signed code, or carry a blocker's id); the error's kind, database rule and
 * Postgres code, as for an action; and the error's `digest`, the one thing Next.js also hands the
 * page's error file, so the two can be matched. Never the message (privacy rule 6).
 */
export function logRenderFailure(logger: Logger, failure: RenderFailure): void {
  logger.error('render.failed', {
    routePath: failure.routePath,
    routeType: failure.routeType,
    digest: digestOf(failure.error),
    errorKind: errorKind(failure.error),
    databaseRule: databaseRuleBroken(failure.error),
    sqlState: sqlStateOf(failure.error),
    location: errorLocation(failure.error),
  });
}
