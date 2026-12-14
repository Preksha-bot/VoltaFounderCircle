/**
 * What a command-line script calls FIRST, before it imports anything else of the app
 * (`scripts/run-job.ts`, `scripts/db-reset.ts`; connection C6; spec 07 A4.3; spec 08 D2).
 *
 * A script is run by `tsx` in plain Node, not by Next.js, and three things Next.js does for the
 * app are missing there. `prepareCommandLineScript()` supplies them, the same way for every
 * script:
 *
 * 1. SETTINGS. `next dev` reads `.env.local` by itself; plain Node does not. Without it a
 *    `NETWORK_ENABLED=false` or a `DATA_DIRECTORY` set there would apply to the app and not to
 *    `npm run job` (I3: the job would send email while the app says the network is off). The
 *    files `.env.local` and `.env` are read here, and a variable already in the environment
 *    wins, as it does in Next.js.
 * 2. `server-only`. The package throws unless Next.js's server bundler loads it. A script IS the
 *    server, so it is resolved to the package's own empty module.
 * 3. The import chain. `@/features/jobs` reaches the features' public components, and through
 *    them the UI kit: CSS Modules and Client Components. A `.css` file is loaded as an empty
 *    object, and React is loaded in its ordinary build (the server-components build that
 *    `--conditions=react-server` selects has no `createContext`, which Client Components and
 *    `next/link` call when they are imported). Nothing is rendered by a script.
 *
 * HOW A SCRIPT USES IT
 * ====================
 * ```ts
 * // scripts/run-job.ts
 * import { prepareCommandLineScript } from '../src/app-context/command-line';
 *
 * async function main(): Promise<void> {
 *   prepareCommandLineScript();
 *   const { closeAppContext, getAppContext } = await import('@/app-context');
 *   const { runJob } = await import('@/features/jobs');
 *   ...
 * }
 * ```
 *
 * The call must come before any `import()` of the app, and the app must be imported with
 * `await import(...)` after it: a static `import` at the top of the script is loaded before the
 * first line runs. This file itself imports nothing of ours and has no `server-only` line, for
 * the same reason. It works with or without `--conditions=react-server` on the command line.
 *
 * `tests/integration/app-context/command-line.test.ts` runs a real script through `tsx` and
 * loads the jobs feature, so a change that breaks the chain fails the tests, not the demo.
 */

import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

/** The import condition that selects React's server-components build and an empty `server-only`. */
const SERVER_CONDITION = 'react-server';
/** Read in this order; the first file to set a variable wins (as in Next.js). */
const ENV_FILES = ['.env.local', '.env'] as const;

let isPrepared = false;

/**
 * Chooses the import conditions one module is resolved with in a script.
 *
 * @returns the conditions with `react-server` present for `server-only` alone (so it resolves to
 *   its empty module) and absent for everything else (so React loads in its ordinary build).
 */
export function conditionsForScript(specifier: string, conditions: readonly string[]): string[] {
  const others = conditions.filter((condition) => condition !== SERVER_CONDITION);
  return specifier === 'server-only' ? [...others, SERVER_CONDITION] : others;
}

/**
 * Reads `.env.local`, then `.env`, from the project folder into an environment.
 *
 * @param env the environment to fill: `process.env` unless a test passes its own. A variable it
 *   already holds is never replaced.
 * @returns the names of the files that were found and read.
 */
export function loadEnvFiles(
  projectRoot: string,
  env: Record<string, string | undefined> = process.env,
): string[] {
  const filesRead: string[] = [];
  for (const fileName of ENV_FILES) {
    const path = join(projectRoot, fileName);
    if (!existsSync(path)) continue;
    for (const [name, value] of Object.entries(parseEnv(readFileSync(path, 'utf8')))) {
      env[name] ??= value;
    }
    filesRead.push(fileName);
  }
  return filesRead;
}

/**
 * Makes plain Node able to load the app: see the top of this file. Safe to call twice.
 *
 * @param projectRoot the folder holding `.env.local`. Every script runs from the project folder.
 */
export function prepareCommandLineScript(projectRoot: string = process.cwd()): void {
  if (isPrepared) return;
  isPrepared = true;

  loadEnvFiles(projectRoot);
  registerHooks({
    resolve: (specifier, context, nextResolve) =>
      nextResolve(specifier, {
        ...context,
        conditions: conditionsForScript(specifier, context.conditions),
      }),
    load: (url, context, nextLoad) =>
      new URL(url).pathname.endsWith('.css')
        ? { format: 'commonjs', source: 'module.exports = {};', shortCircuit: true }
        : nextLoad(url, context),
  });
}
