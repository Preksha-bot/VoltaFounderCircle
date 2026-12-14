/**
 * `npm run launch-companies`: switches Founders Circle on for every founder of the launch
 * companies, once, and prints what it found for each company (ASSUMPTIONS I3; Preksha, 12 Dec
 * 2026).
 *
 * The launch companies are known by name only (`src/features/staff/launch-companies.ts`). Each
 * name is looked up among the companies the Founder OS holds, and every founder of a match is
 * put on the pilot list. Safe to run again: founders already on the list are skipped and nobody
 * is taken off. The local database allows one process at a time: stop `npm run dev` first.
 *
 * A line ends with "(N companies share this name: check them)" when more than one company of the
 * OS goes by a launch name: all of them were switched on.
 *
 * Exit code: 0 when every launch company was found with at least one founder, 2 when the run
 * worked and a company was not found or has no founder yet (check the name against the OS's
 * records, then run again), 1 when the run failed.
 *
 * The script holds no rule: `prepareCommandLineScript()` first (CONTRACTS section 0, rule 12),
 * then the app's context, `staff.switchOnLaunchCompanies`, and the database closed again so the
 * process can end. It prints through `process.stdout`, not the logger: what it prints is the
 * answer to the person who ran it. Company names from the launch list and counts only (privacy
 * rule 6).
 */

import { prepareCommandLineScript } from '../src/app-context/command-line';
import type { LaunchCompanyOutcome } from '../src/features/staff/types';

const EXIT_ALL_SWITCHED_ON = 0;
const EXIT_SOME_NOT_SWITCHED_ON = 2;

/**
 * What to add to a company's line when more than one company of the OS goes by its name: they
 * were all switched on and counted together, which the person who ran this should check.
 */
function sharedNameNote(outcome: LaunchCompanyOutcome): string {
  return outcome.companiesMatched > 1
    ? ` (${outcome.companiesMatched} companies share this name: check them)`
    : '';
}

/** Says in one line what the run did for one launch company. */
function describeOutcome(outcome: LaunchCompanyOutcome): string {
  switch (outcome.status) {
    case 'not_found':
      return `${outcome.name}: not found in the Founder OS. Nobody switched on.`;
    case 'no_founders':
      return `${outcome.name}: found, with no founder who can sign in. Nobody switched on.${sharedNameNote(outcome)}`;
    case 'switched_on': {
      const alreadyOn = outcome.founders - outcome.foundersAdded;
      return `${outcome.name}: ${outcome.foundersAdded} switched on, ${alreadyOn} already on.${sharedNameNote(outcome)}`;
    }
  }
}

/** Switches the launch companies on, prints one line each, and returns the exit code. */
async function switchOnAndReport(): Promise<number> {
  const { closeAppContext, getAppContext } = await import('@/app-context');
  const { switchOnLaunchCompanies } = await import('@/features/staff');

  try {
    const outcomes = await switchOnLaunchCompanies(await getAppContext());
    for (const outcome of outcomes) process.stdout.write(`${describeOutcome(outcome)}\n`);
    const isEverySwitchedOn = outcomes.every((outcome) => outcome.status === 'switched_on');
    return isEverySwitchedOn ? EXIT_ALL_SWITCHED_ON : EXIT_SOME_NOT_SWITCHED_ON;
  } finally {
    // An open PGlite keeps the process alive and the data folder locked.
    await closeAppContext();
  }
}

async function main(): Promise<void> {
  prepareCommandLineScript();
  process.exitCode = await switchOnAndReport();
}

/**
 * The kinds of error whose message is safe and useful to print. A `ConfigError` names the
 * settings at fault and never a value; a `DatabaseInUseError` names the data folder and the id
 * of the process to stop. Neither holds anything of a person's.
 */
const ERRORS_WITH_A_PRINTABLE_MESSAGE: readonly string[] = ['ConfigError', 'DatabaseInUseError'];

/**
 * Describes why the script could not finish: the message of the kinds listed above, and of
 * anything else only the kind (privacy rule 6).
 */
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  return ERRORS_WITH_A_PRINTABLE_MESSAGE.includes(error.name) ? error.message : error.name;
}

main().catch((error: unknown) => {
  process.stderr.write(
    `The launch companies could not be switched on: ${describeFailure(error)}\n`,
  );
  process.exitCode = 1;
});
