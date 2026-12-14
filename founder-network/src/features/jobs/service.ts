/**
 * The jobs feature's use cases (connection C6; spec 07 A4, D5 to D7; spec 08 P15, H2;
 * ASSUMPTIONS H8).
 *
 * THE REGISTRY: which function a job runs. It is the whole of it, and it does not grow without a
 * new word in the database's `job_runs_job_name_is_known` constraint.
 *
 * | Job                    | Runs                             | Timetable (H8)        | Off switch |
 * | ---------------------- | -------------------------------- | --------------------- | ---------- |
 * | `weekly_digest`        | `digest.runWeeklyDigest(ctx)`    | Tuesday 13:00 UTC     | skipped    |
 * | `reply_text_cleanup`   | `help.deleteExpiredHelpTexts`    | every day, 07:00 UTC  | still runs |
 * | `flag_check`           | `staff.runFlagCheck(ctx)`        | every day, 07:00 UTC  | skipped    |
 * | `blocker_cleanup`      | `blockers.deleteExpiredBlockers` | every day, 07:00 UTC  | still runs |
 * | `staff_weekly_summary` | `staff.runStaffWeeklySummary`    | Monday 13:00 UTC      | skipped    |
 *
 * `blocker_cleanup` (11 Dec; ASSUMPTIONS B19) deletes blockers closed as "No longer a priority"
 * 6 months after they closed. It never touches an open blocker: no job closes or deletes one.
 *
 * `staff_weekly_summary` (11 Dec; ASSUMPTIONS I7) sends Volta one email a week, the day before
 * the weekly digest: the blockers open 30 days or more, what happened in the last 7 days, the
 * dashboard's main numbers and the new topics waiting. A second run in the same ISO week sends
 * nothing. The daily flag check is kept beside it as it was.
 *
 * A job that throws is a failed run. `weekly_digest` is also a failed run when it returned but
 * every hand-over to the email sender failed (`hasFailed` below): the daily flag check looks for
 * a run that SUCCEEDED, so a week in which nobody got their email is flagged to Volta staff.
 *
 * The timetable itself lives outside the app (`supabase/scheduled-jobs.example.sql`); in the
 * prototype each job is run by hand. This feature is the ONLY writer of `network.job_runs`.
 *
 * Every function here works as the service (`asService`): a job acts for nobody (spec 08 H2).
 */

import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';

import { asService } from '@/app-context/database';
import type { AppContext } from '@/app-context/types';
import { deleteExpiredBlockers } from '@/features/blockers';
import { runWeeklyDigest } from '@/features/digest';
import { deleteExpiredHelpTexts } from '@/features/help';
import { runFlagCheck, runStaffWeeklySummary } from '@/features/staff';
import { appError, databaseRuleBroken, sqlStateOf } from '@/lib/errors';
import { errorKind } from '@/lib/logger';
import { err, ok, type Result } from '@/lib/result';

import { jobsCopy } from './copy';
import { finishJobRun, insertRunningJobRun, selectRecentJobRuns, toJobCounts } from './repository';
import {
  JOB_NAME_VALUES,
  jobNameSchema,
  recentJobRunsInputSchema,
  runJobInputSchema,
  schedulerRequestInputSchema,
} from './schemas';
import type {
  JobCounts,
  JobName,
  JobRun,
  JobRunReport,
  JobRunStatus,
  RecentJobRunsInput,
  RunJobInput,
  SchedulerRequestInput,
} from './types';

/** The five jobs, in the order the prototype's controls list them. */
export const JOB_NAMES: readonly JobName[] = JOB_NAME_VALUES;

/**
 * One line of the registry: what a job runs, whether the off switch stops it, and when a run
 * that returned has failed all the same.
 */
interface RegisteredJob {
  /** Does the job's work and returns what it counted. It opens its own transactions. */
  readonly run: (ctx: AppContext) => Promise<object>;
  /**
   * I3: false for a job that sends email, which is skipped while the off switch is set. True for
   * the two clean-ups: the promises that reply text is deleted 30 days after a blocker closes
   * (spec 08 P2) and that a "No longer a priority" blocker is deleted 6 months after it closed
   * (B19) do not depend on the switch.
   */
  readonly runsWhileNetworkIsOff: boolean;
  /**
   * Says, from what the job counted, that a run which returned has nevertheless failed. Left out
   * for a job whose run has succeeded whenever it returns.
   */
  readonly hasFailed?: (counts: JobCounts) => boolean;
}

/**
 * The weekly digest counts a founder whose email could not be handed over and goes on to the
 * next, so one bad address never stops the others. A run in which hand-overs failed and NOT ONE
 * email went out sent nobody their week: it is a failed run, not a successful one with a count.
 * A run with some failures and some emails sent stays `succeeded`: the next run tries the
 * founders it missed (spec 07 A4.5).
 */
function hasSentNoDigest(counts: JobCounts): boolean {
  return (counts.failed ?? 0) > 0 && (counts.digestsSent ?? 0) === 0;
}

/** THE REGISTRY (see the table at the top of this file). */
const JOB_REGISTRY: Readonly<Record<JobName, RegisteredJob>> = {
  weekly_digest: {
    run: runWeeklyDigest,
    runsWhileNetworkIsOff: false,
    hasFailed: hasSentNoDigest,
  },
  reply_text_cleanup: { run: deleteExpiredHelpTexts, runsWhileNetworkIsOff: true },
  flag_check: { run: runFlagCheck, runsWhileNetworkIsOff: false },
  blocker_cleanup: { run: deleteExpiredBlockers, runsWhileNetworkIsOff: true },
  staff_weekly_summary: { run: runStaffWeeklySummary, runsWhileNetworkIsOff: false },
};

/** How a job's own work ended: what `finishJobRun` is told. */
interface JobOutcome {
  readonly status: Exclude<JobRunStatus, 'running'>;
  readonly counts: JobCounts;
}

/**
 * Runs a registered job and turns whatever happens into an outcome. It never throws.
 *
 * - A job that throws is a failed run with no counts. It is logged by its error's kind, the
 *   database rule it broke and Postgres's error code, none of which is input, and never by its
 *   message (privacy rule 6).
 * - A job that returns counts its own registry line calls a failure (`hasFailed`) is a failed
 *   run too, and keeps its counts.
 * - Only the numbers a job returned are kept (`toJobCounts`).
 */
async function runRegisteredJob(
  ctx: AppContext,
  job: RegisteredJob,
  running: JobRun,
): Promise<JobOutcome> {
  try {
    const counts = toJobCounts(await job.run(ctx));
    if (job.hasFailed?.(counts) !== true) return { status: 'succeeded', counts };
    ctx.logger.error('job.failed', {
      runId: running.runId,
      jobName: running.jobName,
      cause: 'counts',
    });
    return { status: 'failed', counts };
  } catch (error) {
    ctx.logger.error('job.failed', {
      runId: running.runId,
      jobName: running.jobName,
      cause: 'threw',
      errorKind: errorKind(error),
      databaseRule: databaseRuleBroken(error),
      sqlState: sqlStateOf(error),
    });
    return { status: 'failed', counts: {} };
  }
}

/**
 * Writes a run's result on its row and returns the run as recorded.
 *
 * The job has done its work by now, so a result that cannot be written must not turn the run
 * into a request that failed: the scheduler would be told 503 for emails that went out. It is
 * logged, and the run is reported as it ended. Its row then stays `running`, which the log line
 * explains.
 */
async function recordOutcome(
  ctx: AppContext,
  running: JobRun,
  outcome: JobOutcome,
): Promise<JobRun> {
  const finishedAt = ctx.clock.now();
  try {
    return await asService(ctx, (sql) =>
      finishJobRun(sql, { runId: running.runId, finishedAt, ...outcome }),
    );
  } catch (error) {
    ctx.logger.error('job.result_not_recorded', {
      runId: running.runId,
      jobName: running.jobName,
      status: outcome.status,
      errorKind: errorKind(error),
      sqlState: sqlStateOf(error),
    });
    return { ...running, finishedAt, ...outcome };
  }
}

/**
 * Runs one job now and records the run (spec 07 A4.3, A4.7; spec 08 P15).
 *
 * WHO: trusted callers only, which have no person to check: `runJobFromScheduler` below, the
 * command line (`scripts/run-job.ts`, `npm run job -- <name>`) and the "run now" buttons of
 * `/prototype/controls`. It is never exported as a Server Action by this feature.
 *
 * Rules:
 * - I3: while the off switch is set, `weekly_digest`, `flag_check` and `staff_weekly_summary`
 *   (the jobs that send email) are not run and no row is written: the report is `skipped`.
 *   `reply_text_cleanup` and `blocker_cleanup` always run: the
 *   keeping rules (reply text deleted 30 days after a blocker closes; a "No longer a priority"
 *   blocker deleted 6 months after it closed, B19) do not depend on the switch.
 * - Insert the `job_runs` row first (`status = 'running'`, `started_at` from
 *   `ctx.clock.now()`), in a transaction of its own, so a run that dies leaves a trace.
 * - Run the registry's function for the job. It opens its own transactions; this function holds
 *   none open while it runs.
 * - Then update the row: `finished_at`, `status = 'succeeded'` and the counts the job returned.
 * - If the job throws: update the row to `failed` with empty counts, log the run id, the job's
 *   name, the error's class name and, for an error of the database, the rule it broke and its
 *   error code (never its message: privacy rule 6), and return the report.
 *   It does not rethrow and does not retry: the next run on the timetable catches up, because
 *   every job asks "what is still to do" (spec 07 A4.5, A4.6, D5 step 9).
 * - If the job returns counts its registry line calls a failure (`weekly_digest`: hand-overs
 *   failed and no email went out): update the row to `failed` WITH those counts, and log it.
 * - If the result itself cannot be written, log `job.result_not_recorded` and still return the
 *   report: the job did its work.
 * - Safe to run twice. A second run records a second row and, by each job's own rules, does
 *   nothing again (spec 07 A4.4).
 *
 * @returns the run as recorded. Counts only.
 * @throws ZodError when `jobName` is not one of the five jobs: a bug in a trusted caller.
 *
 * Writes: `network.job_runs`.
 */
export async function runJob(ctx: AppContext, input: RunJobInput): Promise<JobRunReport> {
  const { jobName } = runJobInputSchema.parse(input);
  const job = JOB_REGISTRY[jobName];
  if (!ctx.config.isNetworkEnabled && !job.runsWhileNetworkIsOff) {
    return { kind: 'skipped', jobName, reason: 'network_off' };
  }

  const running = await asService(ctx, (sql) =>
    insertRunningJobRun(sql, { jobName, startedAt: ctx.clock.now() }),
  );
  const outcome = await runRegisteredJob(ctx, job, running);
  const run = await recordOutcome(ctx, running, outcome);
  ctx.logger.info('job.finished', { runId: run.runId, jobName, status: run.status });
  return { kind: 'ran', run };
}

/**
 * True when the request's token is the job secret (spec 07 D7).
 *
 * Both values are hashed first, so `timingSafeEqual` always gets two buffers of the same length
 * and the time the comparison takes says nothing about the secret, its length included. A
 * missing token is refused, and so is every token when no secret is configured.
 */
function isJobSecret(bearerToken: string | null, jobSecret: string): boolean {
  if (bearerToken === null || jobSecret === '') return false;
  const digestOf = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();
  return timingSafeEqual(digestOf(bearerToken), digestOf(jobSecret));
}

/**
 * Runs a job for a scheduler: what `POST /api/jobs/[job]` calls (C6; spec 07 D7).
 *
 * WHO: whoever holds the job secret. The route handler passes the `[job]` segment and the bearer
 * token of the request; nobody is signed in and no cookie is read.
 *
 * Rules:
 * - The token must equal `ctx.config.secrets.jobSecret`, compared in constant time
 *   (`timingSafeEqual` on equal-length buffers). A missing or wrong token is refused before the
 *   job's name is looked at, so the address tells nothing to someone without the secret.
 * - `jobName` must be one of `JOB_NAMES`.
 * - Then `runJob`. A run that failed is still `ok`: the report says `failed`, and the route
 *   handler answers 500 for it so the scheduler's history shows it.
 * - The secret never goes into a log line or an error message.
 *
 * Reasons: `job_secret_wrong` (code `not_allowed`), `job_not_found` (code `not_found`).
 */
export async function runJobFromScheduler(
  ctx: AppContext,
  input: SchedulerRequestInput,
): Promise<Result<JobRunReport>> {
  const request = schedulerRequestInputSchema.safeParse(input);
  const bearerToken = request.success ? request.data.bearerToken : null;
  if (!isJobSecret(bearerToken, ctx.config.secrets.jobSecret)) {
    return err(appError('not_allowed', 'job_secret_wrong', jobsCopy.secretWrong));
  }

  const jobName = jobNameSchema.safeParse(input.jobName);
  if (!jobName.success) {
    return err(appError('not_found', 'job_not_found', jobsCopy.jobNotFound));
  }
  return ok(await runJob(ctx, { jobName: jobName.data }));
}

/**
 * Lists the most recent runs of every job, newest first, for the prototype's controls page.
 *
 * WHO: `/prototype/controls` only (the prototype-tools builder's page). Works as the service.
 *
 * @throws ZodError when `limit` is not a whole number from 1 to 50: a bug in the caller.
 *
 * Uses: `network.job_runs` (read). Numbers only.
 */
export async function listRecentJobRuns(
  ctx: AppContext,
  input: RecentJobRunsInput,
): Promise<JobRun[]> {
  const { limit } = recentJobRunsInputSchema.parse(input);
  return asService(ctx, (sql) => selectRecentJobRuns(sql, limit));
}
