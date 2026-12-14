/**
 * Zod schemas for the jobs feature's inputs (connection C6; spec 07 D7).
 *
 * One schema per input type of `./types.ts`, with the same shape. The job names are the words of
 * the database's `job_runs_job_name_is_known` constraint (`docs/database.md`, section 3).
 */

import { z } from 'zod';

import type { JobName, RecentJobRunsInput, RunJobInput, SchedulerRequestInput } from './types';

/** The five jobs, in the order the prototype's controls list them. */
export const JOB_NAME_VALUES = [
  'weekly_digest',
  'reply_text_cleanup',
  'flag_check',
  'blocker_cleanup',
  'staff_weekly_summary',
] as const satisfies readonly JobName[];

/** The most runs `listRecentJobRuns` returns in one call. */
export const MAX_RECENT_JOB_RUNS = 50;

/**
 * The longest bearer token that is looked at. Anything longer is refused unread: no secret of
 * ours comes near this length.
 */
const MAX_BEARER_TOKEN_LENGTH = 1024;

/** One of the five job names. */
export const jobNameSchema: z.ZodType<JobName> = z.enum(JOB_NAME_VALUES);

/** Input of `runJob`: a job the registry knows. */
export const runJobInputSchema: z.ZodType<RunJobInput> = z.object({ jobName: jobNameSchema });

/**
 * Input of `runJobFromScheduler`: what the request carried, before either part is trusted. The
 * job's name is checked against the registry only after the secret (spec 07 D7), so nothing
 * about the name is checked here: what it is, or how long, must not change the answer about the
 * secret.
 */
export const schedulerRequestInputSchema: z.ZodType<SchedulerRequestInput> = z.object({
  jobName: z.string(),
  bearerToken: z.string().max(MAX_BEARER_TOKEN_LENGTH).nullable(),
});

/** Input of `listRecentJobRuns`: 1 to 50 runs. */
export const recentJobRunsInputSchema: z.ZodType<RecentJobRunsInput> = z.object({
  limit: z.number().int().min(1).max(MAX_RECENT_JOB_RUNS),
});
