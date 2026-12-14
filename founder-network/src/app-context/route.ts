/**
 * The `route()` helper: how every route handler of the app answers (phase2-code-standards,
 * section 8: "route handlers map codes to HTTP statuses in one place").
 *
 * The app has two route handlers, both for callers that are not a person pressing a button: the
 * address a scheduler calls to run a job (`POST /api/jobs/[job]`, connection C6) and the address
 * a mail app's own Unsubscribe button posts to (`POST /email/stop/[token]/one-click`, spec 07
 * D2). Each is one `route(...)` call:
 *
 * ```ts
 * // src/app/api/jobs/[job]/route.ts
 * export async function POST(request: Request, { params }: RouteContext<'/api/jobs/[job]'>) {
 *   const { job } = await params;
 *   return route({ name: 'jobs.run', onSuccess: replyForJobRun }, (ctx) =>
 *     runJobFromScheduler(ctx, { jobName: job, bearerToken: bearerTokenOf(request) }),
 *   );
 * }
 * ```
 *
 * `replyForJobRun` and `bearerTokenOf` are that route's own small functions: the first turns a
 * `JobRunReport` into a `RouteReply` (200 for a run that succeeded or was skipped, 500 for one
 * that failed), the second reads the `Authorization` header.
 *
 * What the helper does, on every call:
 * 1. gets the app's context (`getAppContext()`); nobody is signed in, so the handler receives a
 *    plain `AppContext` and the service it calls checks its own secret or signed token;
 * 2. runs the handler, which calls ONE service function and returns its `Result`;
 * 3. answers a success with `onSuccess(value)`, or with 200 and `{ "ok": true }` when none is
 *    given (nothing of the value is sent unless the route says so);
 * 4. answers an expected failure with the status of its code (`HTTP_STATUS_BY_ERROR_CODE`) and
 *    `{ "ok": false, "error": { code, reason, message } }`;
 * 5. logs an UNEXPECTED throw as its kind and a request id, never its message (privacy rule 6),
 *    and answers 503 with the generic `unavailable` error.
 *
 * The off switch (I3) is not applied here: each of the two services decides for itself (a job is
 * skipped while the switch is set; "stop these emails" still works: I4).
 */

import 'server-only';

import { randomUUID } from 'node:crypto';

import type { ActionError } from '@/lib/action-result';
import { HTTP_STATUS_BY_ERROR_CODE } from '@/lib/errors';
import { consoleLogger, type Logger } from '@/lib/logger';
import type { Result } from '@/lib/result';

import { getAppContext } from './index';
import type { AppContext } from './types';
import { logUnexpectedFailure, UNAVAILABLE_ERROR } from './unexpected-failure';

/** What a route answers with: an HTTP status and a body sent as JSON. */
export interface RouteReply {
  readonly status: number;
  /** Plain data. Privacy rule 6 applies: ids, counts and closed-set words only. */
  readonly body: unknown;
}

/** What a route is built from. */
export interface RouteOptions<Output> {
  /** A short label for the log line of an unexpected failure, for example `'jobs.run'`. */
  readonly name: string;
  /** What a success answers with. Left out: 200 and `{ "ok": true }`. */
  readonly onSuccess?: (value: Output) => RouteReply;
}

/** The function a route runs: one service call, returning its `Result`. */
export type RouteHandler<Output> = (ctx: AppContext) => Promise<Result<Output>>;

/** The `route()` function. */
export type RouteRunner = <Output>(
  options: RouteOptions<Output>,
  handler: RouteHandler<Output>,
) => Promise<Response>;

const DEFAULT_SUCCESS: RouteReply = { status: 200, body: { ok: true } };

function failureResponse(error: ActionError): Response {
  const { code, reason, message } = error;
  return Response.json(
    { ok: false, error: { code, reason, message } },
    { status: HTTP_STATUS_BY_ERROR_CODE[code] },
  );
}

/**
 * Builds a `route()` function over a way to get the app's context.
 *
 * The app's own `route` (below) uses `getAppContext`. A test passes its test context, so the
 * whole path (handler, status mapping, failure) runs without Next.js.
 */
export function createRouteRunner(getContext: () => Promise<AppContext>): RouteRunner {
  return async function route<Output>(
    options: RouteOptions<Output>,
    handler: RouteHandler<Output>,
  ): Promise<Response> {
    const requestId = randomUUID();
    let logger: Logger = consoleLogger;
    try {
      const ctx = await getContext();
      logger = ctx.logger;

      const result = await handler(ctx);
      if (!result.ok) return failureResponse(result.error);

      const reply = options.onSuccess?.(result.value) ?? DEFAULT_SUCCESS;
      return Response.json(reply.body, { status: reply.status });
    } catch (error) {
      logUnexpectedFailure(logger, 'route', requestId, options.name, error);
      return failureResponse(UNAVAILABLE_ERROR);
    }
  };
}

/**
 * Answers one request to a route handler. See the top of this file for how a `route.ts` uses it.
 *
 * @param options the route's `name` for logs, and optionally what a success answers with.
 * @param handler called with the app's context; returns a service's `Result`.
 * @returns the `Response` to return from the route handler. It never rejects.
 */
export const route: RouteRunner = createRouteRunner(getAppContext);
