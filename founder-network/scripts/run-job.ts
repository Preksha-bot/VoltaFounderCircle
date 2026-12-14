/**
 * `npm run job -- <name>`: runs one scheduled job by hand, once, and prints what it counted
 * (connection C6; spec 07 A4.3; spec 08 D2 step 1; ASSUMPTIONS H8).
 *
 * `<name>` is `weekly_digest`, `reply_text_cleanup`, `flag_check`, `blocker_cleanup` or
 * `staff_weekly_summary`. The run is recorded in `network.job_runs` exactly as a scheduled one
 * is. The local database allows one process at a time: stop `npm run dev` first.
 *
 * Exit code: 0 when the job succeeded or was skipped (the off switch), 1 when it failed or the
 * name is not a job's.
 *
 * The script holds no rule: `prepareCommandLineScript()` first (CONTRACTS section 0, rule 12),
 * then the app's context, `jobs.runJob`, and the database closed again so the process can end.
 * It prints through `process.stdout`, not the logger: what it prints is the answer to the person
 * who ran it. Counts and closed-set words only (privacy rule 6).
 */

import { prepareCommandLineScript } from '../src/app-context/command-line';

/** Prints the run, or why there was none, and returns the process's exit code. */
async function runNamedJob(requestedName: string | undefined): Promise<number> {
  const { closeAppContext, getAppContext } = await import('@/app-context');
  const { JOB_NAMES, runJob } = await import('@/features/jobs');

  const jobName = JOB_NAMES.find((name) => name === requestedName);
  if (jobName === undefined) {
    process.stderr.write(`Usage: npm run job -- <name>\nJobs: ${JOB_NAMES.join(', ')}\n`);
    return 1;
  }

  try {
    const report = await runJob(await getAppContext(), { jobName });
    if (report.kind === 'skipped') {
      process.stdout.write(`${jobName}: skipped (${report.reason})\n`);
      return 0;
    }
    const { run } = report;
    process.stdout.write(`${jobName}: ${run.status} ${JSON.stringify(run.counts)}\n`);
    return run.status === 'succeeded' ? 0 : 1;
  } finally {
    // An open PGlite keeps the process alive and the data folder locked.
    await closeAppContext();
  }
}

async function main(): Promise<void> {
  prepareCommandLineScript();
  process.exitCode = await runNamedJob(process.argv[2]);
}

/**
 * The kinds of error whose message is safe and useful to print. A `ConfigError` names the
 * settings at fault and never a value; a `DatabaseInUseError` names the data folder and the id
 * of the process to stop. Neither holds anything of a person's.
 */
const ERRORS_WITH_A_PRINTABLE_MESSAGE: readonly string[] = ['ConfigError', 'DatabaseInUseError'];

/**
 * Describes why the script could not start: the message of the kinds listed above, and of
 * anything else only the kind (privacy rule 6).
 */
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  return ERRORS_WITH_A_PRINTABLE_MESSAGE.includes(error.name) ? error.message : error.name;
}

main().catch((error: unknown) => {
  process.stderr.write(`The job could not be run: ${describeFailure(error)}\n`);
  process.exitCode = 1;
});
