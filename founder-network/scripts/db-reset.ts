/**
 * PROTOTYPE ONLY. `npm run db:reset`: rebuilds the local database from `supabase/` and the
 * made-up dataset (ASSUMPTIONS J2, A2; CONTRACTS, section 4, and section 0, rule 12).
 *
 * The sequence, as the contract gives it, with one check put before the delete:
 * 1. `prepareCommandLineScript()`, before anything of the app is imported: it reads
 *    `.env.local` (so `DATA_DIRECTORY` and `DATASET_DIRECTORY` set there apply here as they do
 *    to the app) and lets plain Node load the app;
 * 2. `loadAppConfig()`;
 * 3. read the dataset and work out the seed, saving nothing (`checkSeedDataset`): a dataset that
 *    cannot be read stops here, with the old database untouched;
 * 4. delete the local database folder (`deleteDatabaseFolder`, `src/db`). Migrations are
 *    recorded by file name, so only a deleted folder gives a true rebuild. A database that is
 *    open in another process is refused, and left as it was;
 * 5. `getAppContext()`, which opens a new database and applies every SQL file;
 * 6. the seed from `src/prototype`;
 * 7. `closeAppContext()`, so the process can end.
 * Then it prints how many rows the new database holds. Numbers only.
 *
 * It prints through the console, not the logger: what it prints is the answer to the person who
 * ran it. A failure before the seed is printed as it is (no row exists yet). A failure of the
 * seed is printed as its kind, never its own message, unless that message was written to be
 * shown (privacy rule 6; see `SeedFailure`). The last line says what is true of the database:
 * left as it was (steps 1 to 4), or deleted and not rebuilt (steps 5 and 6).
 *
 * The local database allows one process at a time: stop `npm run dev` first. This script goes
 * when the stand-ins go; a real Supabase project is never reset from here.
 */

import { prepareCommandLineScript } from '../src/app-context/command-line';

/** The lines of the report, in order: what is counted, and under which name it is printed. */
const REPORT_LINES = [
  ['companies', 'Companies'],
  ['founders', 'Founders'],
  ['staffAndCoaches', 'Staff and coaches'],
  ['teamMembers', 'Teammates with no login'],
  ['topics', 'Topics'],
  ['pilotFounders', 'Founders on the pilot list'],
  ['settingsRows', 'Settings rows'],
  ['consentAnswers', 'Answers on the consent form'],
  ['beenThereRecords', 'Been-there records'],
  ['openBlockers', 'Open blockers'],
  ['closedBlockers', 'Closed blockers'],
  ['sharedAnswers', 'Shared "What helped?" answers'],
  ['replies', 'Replies'],
  ['callOffers', 'Call offers'],
  ['asks', 'Asks'],
] as const;

/**
 * The kinds of error from the seed whose message is written to be shown: a `SeedDataError` names
 * a dataset file, a record number or a dataset key (`B12`) and never what a row holds.
 */
const SEED_ERRORS_SAFE_TO_SHOW: ReadonlySet<string> = new Set(['SeedDataError']);
/** A code or a rule's name: Postgres's `23514`, Node's `ENOENT`, `blockers_headline_length`. */
const CODE_OR_RULE_NAME = /^[A-Za-z0-9_]{1,64}$/;

/** A field of a thrown value, when it is a code or a rule's name and nothing else. */
function codeOrRuleIn(error: Error, field: 'code' | 'constraint' | 'message'): string | undefined {
  const value: unknown = Reflect.get(error, field);
  return typeof value === 'string' && CODE_OR_RULE_NAME.test(value) ? value : undefined;
}

/**
 * A failure of the seed, described without the failure's own message. Once rows are being
 * written, a message from the database can quote a value it was given, and the seed handles
 * blocker and reply text (privacy rule 6: made up here, but the rule has no exception to
 * remember). What is kept is ours and never input: the error's kind, its code, and the name of
 * the database rule that refused a write (a constraint, or the one-word reason our own functions
 * raise).
 */
class SeedFailure extends Error {
  constructor(cause: unknown) {
    super(SeedFailure.describe(cause));
    this.name = 'SeedFailure';
  }

  private static describe(cause: unknown): string {
    if (!(cause instanceof Error)) return `The seed failed: ${typeof cause}`;
    if (SEED_ERRORS_SAFE_TO_SHOW.has(cause.name)) return cause.message;
    const details = [
      codeOrRuleIn(cause, 'code'),
      codeOrRuleIn(cause, 'constraint') ?? codeOrRuleIn(cause, 'message'),
    ].filter((detail) => detail !== undefined);
    const kind = details.length === 0 ? cause.name : `${cause.name} (${details.join(', ')})`;
    return `The seed failed: ${kind}`;
  }
}

/** What is true of the local database when the script fails, by how far it had got. */
const LAST_LINE = {
  untouched: 'The database was not reset. It is as it was.',
  deleted:
    'The old database was deleted and the new one was not finished. Fix what is named above, ' +
    'then run "npm run db:reset" again.',
} as const;

/** How far the script got: decides which last line a failure prints. */
let databaseIs: keyof typeof LAST_LINE = 'untouched';

/** Runs work of the seed, and hides the words of whatever it throws (see `SeedFailure`). */
async function asSeedStep<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw new SeedFailure(error);
  }
}

async function main(): Promise<void> {
  prepareCommandLineScript();
  const { closeAppContext, getAppContext, loadAppConfig } = await import('@/app-context');
  const { deleteDatabaseFolder } = await import('@/db');
  const { systemClock } = await import('@/lib/clock');
  const { checkSeedDataset, countPrototypeData, resetAndSeed } = await import('@/prototype/seed');

  const config = loadAppConfig();
  // Before anything is deleted: a dataset that cannot be read must cost nothing.
  await asSeedStep(checkSeedDataset({ config, clock: systemClock }));
  const directory = await deleteDatabaseFolder(config);
  databaseIs = 'deleted';
  console.log(`Deleted the local database folder: ${directory}`);

  try {
    const ctx = await getAppContext();
    const counts = await asSeedStep(resetAndSeed(ctx).then(() => countPrototypeData(ctx)));
    console.log('Rebuilt it from supabase/ and seeded the made-up dataset:');
    for (const [name, label] of REPORT_LINES) {
      console.log(`  ${label}: ${counts[name]}`);
    }
  } finally {
    await closeAppContext();
  }
}

main().catch((error: unknown) => {
  // Outside the seed no row is read or written, so a message from there (a setting at fault, a
  // database that is in use, a folder that cannot be deleted, an SQL file that does not apply)
  // holds nothing of a person's and says what to fix. A failure of the seed, or of the check of
  // its dataset, arrives as a `SeedFailure`.
  console.error(error instanceof Error ? error.message : typeof error);
  console.error(LAST_LINE[databaseIs]);
  process.exitCode = 1;
});
