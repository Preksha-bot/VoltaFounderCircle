/**
 * A tiny command-line script, run through `tsx` by
 * `tests/integration/app-context/command-line.test.ts`.
 *
 * It does what `scripts/run-job.ts` and `scripts/db-reset.ts` do before anything else: call
 * `prepareCommandLineScript()`, then import the app. It opens no database and runs no job; it
 * only proves that plain Node can load the whole import chain a script needs (the composition
 * root, the `action()` helper, the UI kit, and the jobs feature with every feature under it).
 */

import { prepareCommandLineScript } from '../../src/app-context/command-line';

const MODULES_A_SCRIPT_LOADS = [
  '@/app-context',
  '@/app-context/action',
  '@/ui',
  '@/features/jobs',
] as const;

async function main(): Promise<void> {
  prepareCommandLineScript();
  for (const moduleName of MODULES_A_SCRIPT_LOADS) {
    await import(moduleName);
  }
  process.stdout.write(`loaded ${MODULES_A_SCRIPT_LOADS.length} modules\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exitCode = 1;
});
