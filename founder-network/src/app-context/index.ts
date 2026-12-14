/**
 * The composition root: the one place where the app is put together.
 *
 * `getAppContext()` reads the configuration, opens the database, and wires every stand-in.
 * Everything else receives what it needs through the `AppContext` it is handed.
 *
 * HOW TO SWAP EACH STAND-IN
 * =========================
 * Every swap is a change in `buildComposition()` below (or in the SQL file named), and none
 * touches a file under `src/features/`.
 *
 * | Seam                          | Stand-in today                               | To swap                                                                 |
 * | ----------------------------- | -------------------------------------------- | ----------------------------------------------------------------------- |
 * | C1, C7 who's signed in        | `connections/os/standin-session.ts` (cookie) | The `session:` line of `buildStandinConnections`: an adapter returning  |
 * |                               |                                              | the `sub` of `supabase.auth.getClaims()`                                |
 * | C2, C3, C7 OS data            | Views over the made-up `os.*` tables         | No app code: redefine the views and functions in                        |
 * |                               |                                              | `supabase/migrations/0002_os_connections.sql`                           |
 * | C5 send one email             | `connections/email/standin-outbox.ts`        | The `email:` line of `buildStandinConnections`: an adapter over the     |
 * |                               |                                              | OS's sender                                                             |
 * | AI service                    | Not a stand-in: Claude Sonnet 5.5            | Nothing. `AI_SERVICE=standin` puts a local stand-in in its place        |
 * |                               | (`connections/ai/claude.ts`, C1)             | (`connections/ai/index.ts`); so does a run with no key outside          |
 * |                               |                                              | production (`dev-settings.ts`)                                          |
 * | The database                  | PGlite, in-process (`db/pglite.ts`)          | The `openDatabase(config)` line: see the header of `src/db/index.ts`    |
 * | The clock                     | `adjustable-clock.ts` (can be moved, J5)     | The `createAdjustableClock(db)` line: use `systemClock`                 |
 * | The secrets                   | `dev-secrets.ts` when the environment has    | Nothing: set the three variables of `.env.example`. In production a     |
 * |                               | none (never in production)                   | missing one already stops the app                                       |
 * | Volta's Slack workspace id    | `dev-settings.ts`: a made-up id when none is | Nothing: set `SLACK_TEAM_ID`. In production nothing is made up, and no  |
 * |                               | set (G14; never in production)               | value means no Slack button                                             |
 *
 * When the session and email stand-ins are gone, `getPrototypeStandins()` and everything that
 * calls it (`src/prototype`, `src/app/prototype`, `/sign-in`) go with them.
 *
 * ONE INSTANCE PER PROCESS
 * ========================
 * PGlite keeps its data folder open, and Next.js's hot reload re-runs this module many times in
 * one process. So the composition is kept on `globalThis`, which survives a reload, and built
 * once. A start that fails is not kept: the next call tries again, so fixing a setting does not
 * need a restart to be noticed.
 *
 * IN A PAGE, do not call `getAppContext()` directly: use the helpers in `./page.ts`, which first
 * tell Next.js the page is per-request (otherwise a page could be rendered once at build time
 * with whatever the database held then). In a Server Action, use `action()` from `./action.ts`.
 * `getAppContext()` itself is for route handlers (through `route()` in `./route.ts`) and
 * command-line scripts (which call `prepareCommandLineScript()` from `./command-line.ts` first).
 */

import 'server-only';

import { buildStandinConnections } from '@/connections';
import type { StandinOutbox } from '@/connections/email/standin-outbox';
import type { StandinSession } from '@/connections/os/standin-session';
import { openDatabase } from '@/db';
import { loadConfig, resolveDataDirectory, type AppConfig, type Environment } from '@/lib/config';
import { consoleLogger } from '@/lib/logger';
import { createTokenSigner } from '@/lib/signed-token';

import { createAdjustableClock, type AdjustableClock } from './adjustable-clock';
import { developmentSecretsFor } from './dev-secrets';
import { withDevelopmentSettings } from './dev-settings';
import { assertStandinsAllowed } from './standins-gate';
import type { AppContext } from './types';

export type { AppContext, CurrentPerson, PersonContext, PersonRole } from './types';

/**
 * PROTOTYPE ONLY. The stand-ins as what they are, with the extra functions the prototype's own
 * pages need: signing in as a made-up person, reading the outbox, moving the clock.
 */
export interface PrototypeStandins {
  /** `signInAs(personId)` and `signOut()` for the stand-in sign-in page (J1). */
  readonly session: StandinSession;
  /** `listOutbox()` and `clearOutbox()` for `/prototype/emails`. */
  readonly outbox: StandinOutbox;
  /** `setOffsetSeconds()` for `/prototype/controls` (J5). */
  readonly clock: AdjustableClock;
}

interface Composition {
  readonly context: AppContext;
  readonly standins: PrototypeStandins;
}

declare global {
  /** The app's one composition, kept across Next.js hot reloads. Set only in this file. */
  var founderNetworkComposition: Promise<Composition> | undefined;
}

/**
 * Reads the configuration from an environment. Outside production three things are filled in when
 * the environment does not give them: the development secrets (G4), a made-up Slack workspace
 * id (G14), and the local AI stand-in when there is no Claude key (C1). In production nothing is.
 *
 * @throws ConfigError naming each variable at fault.
 */
export function loadAppConfig(env: Environment = process.env): AppConfig {
  return loadConfig(
    withDevelopmentSettings(env),
    developmentSecretsFor(env, resolveDataDirectory(env)),
  );
}

async function buildComposition(): Promise<Composition> {
  const config = loadAppConfig();
  const db = await openDatabase(config);
  try {
    const clock = await createAdjustableClock(db);
    const connections = buildStandinConnections(db, config);
    // C1: which provider the tidy step talks to, once, so a run without a key is plain to see.
    consoleLogger.info('ai.service', { provider: connections.ai.name });
    const context: AppContext = {
      db,
      clock,
      logger: consoleLogger,
      config,
      connections,
      linkSigner: createTokenSigner(config.secrets.linkSigningSecret),
    };
    return {
      context,
      standins: { session: connections.session, outbox: connections.email, clock },
    };
  } catch (error) {
    // The data folder allows one open database: a failed start must give it back. If closing
    // fails too, the error that stopped the start is the one worth reporting.
    await db.close().catch(() => undefined);
    throw error;
  }
}

function getComposition(): Promise<Composition> {
  if (globalThis.founderNetworkComposition === undefined) {
    const starting = buildComposition();
    globalThis.founderNetworkComposition = starting;
    starting.catch(() => {
      // A failed start is not kept, so the next call tries again. The error itself reaches
      // whoever awaited getAppContext(); nothing is reported twice from here.
      if (globalThis.founderNetworkComposition === starting) {
        globalThis.founderNetworkComposition = undefined;
      }
    });
  }
  return globalThis.founderNetworkComposition;
}

/**
 * Returns the app's context, building it on first use: configuration, database, clock, logger,
 * connections and the link signer.
 *
 * One instance per process. A start that fails rejects and is tried again on the next call.
 *
 * @throws ConfigError when a setting is unusable or, in production, a secret is missing.
 */
export async function getAppContext(): Promise<AppContext> {
  return (await getComposition()).context;
}

/**
 * PROTOTYPE ONLY. Returns the stand-ins with their extra functions, for `src/prototype`,
 * `src/app/prototype` and the stand-in sign-in page. A feature never calls this: features see
 * the ports in `ctx.connections` and `ctx.clock` only.
 *
 * @throws StandinsNotAllowedError in production without `ALLOW_STANDINS=true`
 *   (`./standins-gate.ts`): every stand-in Server Action comes through here, so none of them
 *   answers on a deployed copy that was not meant as a demo.
 */
export async function getPrototypeStandins(): Promise<PrototypeStandins> {
  assertStandinsAllowed();
  return (await getComposition()).standins;
}

/**
 * Closes the database and forgets the composition, so a command-line script can finish (an open
 * PGlite keeps the process alive) or delete the data folder. Does nothing if nothing was built.
 */
export async function closeAppContext(): Promise<void> {
  const composition = globalThis.founderNetworkComposition;
  if (composition === undefined) return;
  globalThis.founderNetworkComposition = undefined;
  const built = await composition.catch(() => undefined);
  await built?.context.db.close();
}
