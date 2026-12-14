/**
 * The jobs feature's domain types (connection C6; spec 07 A4, D5 to D7; spec 08 P15, D2;
 * ASSUMPTIONS H8).
 *
 * Five jobs run on a timetable: the weekly digest (which also does the matching), the daily
 * clean-up of reply text, the daily flag check, and since 11 Dec the daily clean-up of closed
 * blockers (ASSUMPTIONS B19) and the weekly summary for Volta staff (I7). This feature is the
 * registry that knows the five and the runner that records every run. The work of each job
 * belongs to the feature that owns its tables.
 *
 * Privacy rule 6: a run is described by numbers only. Nothing here can hold a name, a headline
 * or any text a founder wrote.
 */

/** The five jobs. The words in `job_runs.job_name` (`job_runs_job_name_is_known`). */
export type JobName =
  | 'weekly_digest'
  | 'reply_text_cleanup'
  | 'flag_check'
  | 'blocker_cleanup'
  | 'staff_weekly_summary';

/** Where a run stands. The words in `job_runs.status`. */
export type JobRunStatus = 'running' | 'succeeded' | 'failed';

/**
 * What a run counted, by name: `job_runs.counts`. Numbers only.
 *
 * `weekly_digest` keeps a `WeeklyDigestCounts` (the digest feature), `reply_text_cleanup` a
 * `HelpTextCleanupCounts` (the help feature), `flag_check` a `FlagCheckCounts` (the staff
 * feature), `blocker_cleanup` a `BlockerCleanupCounts` (the blockers feature),
 * `staff_weekly_summary` a `StaffWeeklySummaryCounts` (the staff feature). Empty for a run that
 * is still running or whose job threw. A run that returned and failed by its own counts (a weekly
 * digest in which every hand-over failed) keeps them.
 */
export type JobCounts = Readonly<Record<string, number>>;

/** One run of one job: one row of `network.job_runs`. */
export interface JobRun {
  readonly runId: string;
  readonly jobName: JobName;
  /** When it started, by `ctx.clock`. */
  readonly startedAt: Date;
  /** Null exactly while `status` is `running`. */
  readonly finishedAt: Date | null;
  readonly status: JobRunStatus;
  readonly counts: JobCounts;
}

/** Input of `runJob`. */
export interface RunJobInput {
  readonly jobName: JobName;
}

/**
 * What asking for a job to run gave.
 *
 * - `ran`: the job ran and its run is on record. `run.status` is `succeeded` or `failed`.
 * - `skipped`: the off switch is set (I3), so a job that sends email (the weekly digest, the flag
 *   check, the weekly summary for Volta staff) was not run and no row was written. The two
 *   clean-ups are never skipped.
 */
export type JobRunReport =
  | { readonly kind: 'ran'; readonly run: JobRun }
  | { readonly kind: 'skipped'; readonly jobName: JobName; readonly reason: 'network_off' };

/** Input of `runJobFromScheduler`: what the request to `POST /api/jobs/[job]` carried. */
export interface SchedulerRequestInput {
  /** The `[job]` segment, as it arrived. Anything but a `JobName` is refused. */
  readonly jobName: string;
  /**
   * The secret from the request's `Authorization: Bearer …` header, or null when there was none.
   * It must equal `ctx.config.secrets.jobSecret`.
   */
  readonly bearerToken: string | null;
}

/** Input of `listRecentJobRuns`. */
export interface RecentJobRunsInput {
  /** How many runs to return, newest first. 1 to 50. */
  readonly limit: number;
}
