/**
 * Whether the stand-in pages may be used: the "pick a person" sign-in and the two local tools
 * under `/prototype/`. PROTOTYPE ONLY, like `./dev-secrets.ts` beside it: it goes with the
 * stand-ins at integration.
 *
 * WHY IT EXISTS
 * =============
 * The stand-in sign-in lets anybody become any person, staff included, with one click. The
 * local tools show every kept email and can delete all data. They are safe on a developer's own
 * machine and must never answer on a deployed copy. Deleting them is a step of the hand-over,
 * and a step can be forgotten, so the code refuses by itself: in production the stand-ins are
 * off unless `ALLOW_STANDINS=true` says this deployment is a demo with made-up data.
 *
 * The check is made in two places, which together cover every way in:
 * - the three stand-in pages answer "not found" (`/sign-in`, `/prototype/controls`,
 *   `/prototype/emails`);
 * - `getPrototypeStandins()` throws, and every stand-in Server Action goes through it, so a
 *   direct POST is refused as well.
 *
 * No `server-only` line and no import of ours: the tests and the command-line scripts load it in
 * plain Node.
 */

/** The environment the gate reads: `process.env`, or a test's own. */
type GateEnvironment = Readonly<Record<string, string | undefined>>;

/** Raised when a stand-in is asked for where the stand-ins are switched off. */
export class StandinsNotAllowedError extends Error {
  override readonly name = 'StandinsNotAllowedError';

  constructor() {
    super(
      'The stand-in sign-in and the prototype tools are off in production. ' +
        'Set ALLOW_STANDINS=true only for a demo that holds made-up data.',
    );
  }
}

/**
 * Says whether the stand-in pages and actions may be used.
 *
 * @param env the environment to read. Defaults to `process.env`.
 * @returns true outside production, and in production only when `ALLOW_STANDINS` is exactly
 *   `true`. Anything else, a typing mistake included, keeps them off.
 *
 * @example
 * areStandinsAllowed({ NODE_ENV: 'development' }); // true
 * areStandinsAllowed({ NODE_ENV: 'production' }); // false
 * areStandinsAllowed({ NODE_ENV: 'production', ALLOW_STANDINS: 'true' }); // true
 */
export function areStandinsAllowed(env: GateEnvironment = process.env): boolean {
  return env.NODE_ENV !== 'production' || env.ALLOW_STANDINS === 'true';
}

/**
 * Stops a stand-in from being used where the stand-ins are switched off.
 *
 * @throws StandinsNotAllowedError in production without `ALLOW_STANDINS=true`.
 */
export function assertStandinsAllowed(env: GateEnvironment = process.env): void {
  if (!areStandinsAllowed(env)) throw new StandinsNotAllowedError();
}
