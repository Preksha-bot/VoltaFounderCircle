/**
 * `npm run launch-topics [-- <file>]`: loads Volta's starting topic list into the database,
 * once, before the first founder posts (ASSUMPTIONS D1, D7; Preksha, 12 Dec 2026).
 *
 * Every blocker is filed under a topic of this list, and the tidy step places a blocker on it,
 * so a new database needs it before launch. The list is the file `supabase/starting-topics.csv`
 * unless another file is named; its columns are described in
 * `src/features/topics/starting-list.ts`. Safe to run again: a topic the list already holds, by
 * id or by name, is left exactly as it is, and nothing is ever renamed or removed.
 *
 * It is for a real database. The local run needs no such step: its seed loads the made-up
 * dataset's own list on the first visit, and expects to find the list empty. The local database
 * allows one process at a time: stop `npm run dev` first.
 *
 * Exit code: 0 when the list was loaded (or was there already), 1 when the file cannot be read
 * or used, or the load failed. Nothing is saved on a failure.
 *
 * The script holds no rule: `prepareCommandLineScript()` first (CONTRACTS section 0, rule 12),
 * then the file is read, `topics.planStartingTopics` checks it, `topics.loadStartingTopics`
 * saves it, and the database is closed again so the process can end. It prints through
 * `process.stdout`, not the logger: what it prints is the answer to the person who ran it. Topic
 * ids, counts, and the line of the file at fault only: a topic is nobody's.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { prepareCommandLineScript } from '../src/app-context/command-line';

/** The list that ships with the code, from the project folder. */
const DEFAULT_LIST_FILE = 'supabase/starting-topics.csv';

/** Loads the list in `file`, prints what happened, and returns the process's exit code. */
async function loadAndReport(file: string): Promise<number> {
  const { closeAppContext, getAppContext } = await import('@/app-context');
  const { loadStartingTopics, planStartingTopics } = await import('@/features/topics');
  const { parseCsv } = await import('@/lib/csv');

  const planned = planStartingTopics(parseCsv(await readFile(resolve(file), 'utf8')));
  if (!planned.ok) {
    process.stderr.write(`${planned.error.message}\nNothing was loaded.\n`);
    return 1;
  }

  try {
    const loaded = await loadStartingTopics(await getAppContext(), planned.value);
    process.stdout.write(
      `${loaded.added.length} added, ${loaded.alreadyThere.length} already there.\n`,
    );
    if (loaded.alreadyThere.length > 0 && loaded.added.length > 0) {
      // Only worth listing when the run did both: a plain second run skips everything.
      process.stdout.write(`Left as they were: ${loaded.alreadyThere.join(', ')}\n`);
    }
    return 0;
  } finally {
    // An open PGlite keeps the process alive and the data folder locked.
    await closeAppContext();
  }
}

async function main(): Promise<void> {
  prepareCommandLineScript();
  process.exitCode = await loadAndReport(process.argv[2] ?? DEFAULT_LIST_FILE);
}

/**
 * The kinds of error whose message is safe and useful to print. A `ConfigError` names the
 * settings at fault and never a value; a `DatabaseInUseError` names the data folder and the id
 * of the process to stop; a `CsvFormatError` names the line of the file that is not CSV. None
 * holds anything of a person's.
 */
const ERRORS_WITH_A_PRINTABLE_MESSAGE: readonly string[] = [
  'ConfigError',
  'DatabaseInUseError',
  'CsvFormatError',
];

/** The code Node gives a file that is not there. */
const FILE_NOT_FOUND = 'ENOENT';

/**
 * Describes why the script could not finish: that the file is missing, the message of the kinds
 * listed above, and of anything else only the kind (privacy rule 6).
 */
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  if ('code' in error && error.code === FILE_NOT_FOUND) return 'the file was not found';
  return ERRORS_WITH_A_PRINTABLE_MESSAGE.includes(error.name) ? error.message : error.name;
}

main().catch((error: unknown) => {
  process.stderr.write(`The topic list could not be loaded: ${describeFailure(error)}\n`);
  process.exitCode = 1;
});
