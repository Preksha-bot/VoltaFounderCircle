/**
 * Next.js's instrumentation file: what the server does with an error it caught itself
 * (phase2-code-standards, section 8; privacy rule 6).
 *
 * `action()` and `route()` catch and log their own failures. A page does neither: it calls a
 * service while it renders, and when that throws (a bug, the database not answering) the error
 * rises to Next.js, which shows the page's error file. `onRequestError` is the one place Next.js
 * hands such an error to the app, so this is where it is logged our way: by route, kind and
 * digest, never by its message, which can quote what a founder typed.
 *
 * Next.js prints the error to the server's output as well, message and stack included. That is
 * its own doing and cannot be switched off from here: `docs/handover-checklist.md` says what the
 * host's log pipeline has to do about it.
 *
 * The address that was asked for (`request.path`) is deliberately not read: it can end in a
 * no-login link's signed code. The route's pattern says where the failure was.
 */

import type { Instrumentation } from 'next';

import { logRenderFailure } from '@/app-context/unexpected-failure';
import { consoleLogger } from '@/lib/logger';

/** Logs a server error Next.js caught, without its message. */
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  logRenderFailure(consoleLogger, {
    routePath: context.routePath,
    routeType: context.routeType,
    error,
  });
};
