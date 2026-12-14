/**
 * The `action()` helper: how every Server Action of the app is built.
 *
 * A Server Action is a public endpoint. It can be reached by a direct POST, whatever the page
 * showed or hid, so a check made while rendering the page protects nothing (spec 08 S11; Next.js
 * docs, "Data security"). Every action built with this helper therefore, on every call:
 *
 * 1. resolves the signed-in person again, from the session and the database;
 * 2. checks the off switch (I3) and the role against `allow` (`./access.ts` says which rules
 *    the off switch applies to);
 * 3. validates the argument with the Zod schema in `input` (an argument is never used raw);
 * 4. runs the handler, which calls ONE service function and returns its `Result`;
 * 5. returns a plain `ActionResult`.
 *
 * Nothing a person can cause makes it throw. A refused request, a bad argument and a failed rule
 * all come back as `{ ok: false, error }`, so the open page keeps what the founder entered and
 * can show the message (spec 08 S8). An UNEXPECTED throw (a bug, the database down) is logged as
 * the error's kind and a request id only, never its message and never the input (privacy rule
 * 6), and comes back as a generic `unavailable` error.
 *
 * HOW A FEATURE'S `actions.ts` USES IT
 * ====================================
 * Checked against Next.js 16.4.6's own compiler: in a `'use server'` file, an export that is the
 * result of a call (`export const x = action(...)`) IS accepted. The build refuses exports it
 * can see are not async functions (a literal, a plain `function`), and at run time every export
 * must be a function. `action()` returns an async function, so this is the pattern:
 *
 * ```ts
 * // src/features/blockers/actions.ts
 * 'use server';
 *
 * import { action } from '@/app-context/action';
 *
 * import { postBlockerInputSchema } from './schemas';
 * import { postBlocker } from './service';
 *
 * export const postBlockerAction = action(
 *   { allow: 'founder_with_network', input: postBlockerInputSchema, name: 'blockers.post' },
 *   (ctx, input) => postBlocker(ctx, input),
 * );
 * ```
 *
 * Rules for that file:
 * - `'use server'` is the first line. Export ONLY actions: no schema, no constant, no type (put
 *   those in `schemas.ts` and `types.ts`). Anything exported becomes a public endpoint.
 * - The handler holds no rule and no SQL. It calls one service function. The context it gets is
 *   a `PersonContext`, or a plain `AppContext` (nobody signed in) when `allow` is `'anyone'` or
 *   `'anyone_always'`.
 * - A Client Component calls it with ONE plain object and gets an `ActionResult` back:
 *   `const result = await postBlockerAction({ id, headline, ... })`. The value and the argument
 *   cross the network, so both must be plain data (strings, numbers, booleans, null, arrays,
 *   objects, `Date`).
 * - To move to another page after a save, call `redirect()` from `next/navigation` inside the
 *   handler once the service has succeeded (spec 08 S12). The helper lets it through.
 *
 * A `<form action={...}>` that must work with no script (the three no-login email Confirm
 * pages, spec 07 A1.8) is handed a `FormData` and must return nothing, so it is a small exported
 * async function around an action that is NOT exported:
 *
 * ```ts
 * const confirmStop = action(
 *   { allow: 'anyone', input: stopTokenSchema, name: 'digest.confirm_stop' },
 *   (ctx, input) => stopDigestFromLink(ctx, input),
 * );
 *
 * export async function confirmStopFromForm(formData: FormData): Promise<void> {
 *   const result = await confirmStop({ token: formData.get('token') });
 *   redirect(result.ok ? doneUrl : failedUrl);
 * }
 * ```
 */

import 'server-only';

import { randomUUID } from 'node:crypto';

import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';

import type { ActionError, ActionResult } from '@/lib/action-result';
import { toActionResult } from '@/lib/action-result';
import { consoleLogger, type Logger } from '@/lib/logger';
import type { Result } from '@/lib/result';

import {
  accessError,
  checkAccess,
  isPublicAccessRule,
  type AccessRule,
  type PublicAccessRule,
} from './access';
import { resolvePersonContext } from './current-person';
import { getAppContext } from './index';
import type { AppContext, PersonContext } from './types';
import { logUnexpectedFailure, UNAVAILABLE_ERROR } from './unexpected-failure';

/** An `allow` value that needs a signed-in person. */
export type PersonAccessRule = Exclude<AccessRule, PublicAccessRule>;

/** What an action is built from. */
export interface ActionOptions<Allow extends AccessRule, Input> {
  /** Who may call the action. Checked on every call. See `AccessRule`. */
  readonly allow: Allow;
  /** The Zod schema the raw argument must pass. The handler receives its output. */
  readonly input: z.ZodType<Input>;
  /** A short label for the log line of an unexpected failure, for example `'blockers.post'`. */
  readonly name?: string;
}

/** The function an action runs once the caller is allowed and the input is valid. */
export type ActionHandler<Context, Input, Output> = (
  ctx: Context,
  input: Input,
) => Promise<Result<Output>>;

/** What `action()` returns: the async function a `'use server'` file exports. */
export type ServerAction<Output> = (rawInput: unknown) => Promise<ActionResult<Output>>;

/** The `action()` function. Two forms: with a signed-in person, and with nobody signed in. */
export interface ActionBuilder {
  /**
   * A token-verified email action (`'anyone'`, `'anyone_always'`) or a signed-out action of the
   * stand-in OS (`'anyone_always'`): nobody is signed in, the handler gets an `AppContext`.
   */
  <Input, Output>(
    options: ActionOptions<PublicAccessRule, Input>,
    handler: ActionHandler<AppContext, Input, Output>,
  ): ServerAction<Output>;
  /** Every other action: the handler gets the signed-in person's `PersonContext`. */
  <Input, Output>(
    options: ActionOptions<PersonAccessRule, Input>,
    handler: ActionHandler<PersonContext, Input, Output>,
  ): ServerAction<Output>;
}

// Wording not in the drafts: see the note in `./access.ts`.
const INVALID_INPUT_ERROR: ActionError = {
  code: 'invalid_input',
  reason: 'invalid_input',
  message: 'Some of what was sent could not be used. Please check it and try again.',
};

/**
 * Builds an `action()` function over a way to get the app's context.
 *
 * The app's own `action` (below) uses `getAppContext`. A test passes its test context, so the
 * whole path (person, access, validation, handler, failure) runs without Next.js.
 */
export function createActionBuilder(getContext: () => Promise<AppContext>): ActionBuilder {
  return function action<Input, Output>(
    options: ActionOptions<AccessRule, Input>,
    handler: ActionHandler<AppContext, Input, Output> | ActionHandler<PersonContext, Input, Output>,
  ): ServerAction<Output> {
    return async function runAction(rawInput: unknown): Promise<ActionResult<Output>> {
      const requestId = randomUUID();
      let logger: Logger = consoleLogger;
      try {
        const ctx = await getContext();
        logger = ctx.logger;

        const personCtx = isPublicAccessRule(options.allow)
          ? null
          : await resolvePersonContext(ctx);
        const refusal = checkAccess(
          options.allow,
          ctx.config.isNetworkEnabled,
          personCtx?.person ?? null,
        );
        if (refusal !== null) return { ok: false, error: accessError(refusal) };

        const parsed = options.input.safeParse(rawInput);
        // The Zod issues are not returned or logged: they can quote the input.
        if (!parsed.success) return { ok: false, error: INVALID_INPUT_ERROR };

        if (personCtx !== null) return toActionResult(await handler(personCtx, parsed.data));
        // `personCtx` is null only for a public rule, and the `ActionBuilder` overloads pair
        // those with a handler that takes an AppContext. TypeScript cannot carry that pairing
        // into this shared body, hence the one cast.
        const publicHandler = handler as ActionHandler<AppContext, Input, Output>;
        return toActionResult(await publicHandler(ctx, parsed.data));
      } catch (error) {
        // redirect() and notFound() work by throwing: those belong to Next.js, not to us.
        unstable_rethrow(error);
        logUnexpectedFailure(logger, 'action', requestId, options.name, error);
        return { ok: false, error: UNAVAILABLE_ERROR };
      }
    };
  };
}

/**
 * Builds one Server Action. See the top of this file for how a feature's `actions.ts` uses it.
 *
 * @param options who may call it (`allow`), the Zod schema of its argument (`input`), and an
 *   optional `name` for logs.
 * @param handler called with the context and the validated input; returns a service's `Result`.
 * @returns the async function to export from a `'use server'` file.
 */
export const action: ActionBuilder = createActionBuilder(getAppContext);
