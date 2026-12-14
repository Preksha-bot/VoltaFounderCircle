/**
 * SQL for `network.job_runs`, and the mapping from its rows to `JobRun` (connection C6; spec 07
 * A4.7; spec 08 P15).
 *
 * This feature is the only writer of the table. Every statement runs as the service
 * (`asService`): no signed-in person can write a run, and only Volta staff can read one
 * (`docs/database.md`, section 6).
 *
 * A run holds its job's name, two business dates passed in from the caller's clock, a status and
 * counts. Privacy rule 6: `counts` is numbers only, and the mapping below drops anything else.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import { JOB_NAME_VALUES } from './schemas';
import type { JobCounts, JobName, JobRun, JobRunStatus } from './types';

interface JobRunRow {
  id: string;
  job_name: string;
  started_at: Date;
  finished_at: Date | null;
  status: string;
  counts: Record<string, unknown>;
}

/** The columns of a `JobRun`, in one place. A constant of this file, never input. */
const JOB_RUN_COLUMNS = `r.id, r.job_name, r.started_at, r.finished_at, r.status, r.counts`;

function toJobName(jobName: string): JobName {
  const known = JOB_NAME_VALUES.find((name) => name === jobName);
  // A check constraint allows only the five jobs' names, so anything else is a schema that has
  // moved on.
  if (known === undefined) {
    throw new Error('network.job_runs holds a job name this code does not know.');
  }
  return known;
}

function toJobRunStatus(status: string): JobRunStatus {
  if (status === 'running' || status === 'succeeded' || status === 'failed') return status;
  throw new Error('network.job_runs holds a status this code does not know.');
}

/**
 * Keeps the numeric entries of an object and nothing else. Privacy rule 6: a run is described by
 * counts only. It is applied to what a job returned before it is stored, and to a stored `counts`
 * object when it is read, so even a job that returned text by mistake could not have it kept.
 */
export function toJobCounts(counted: object): JobCounts {
  const numbers: Record<string, number> = {};
  for (const [name, value] of Object.entries(counted)) {
    if (typeof value === 'number' && Number.isFinite(value)) numbers[name] = value;
  }
  return numbers;
}

function toJobRun(row: JobRunRow): JobRun {
  return {
    runId: row.id,
    jobName: toJobName(row.job_name),
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: toJobRunStatus(row.status),
    counts: toJobCounts(row.counts),
  };
}

/** What `insertRunningJobRun` needs. */
export interface NewJobRun {
  readonly jobName: JobName;
  /** When the run started, by the caller's clock. */
  readonly startedAt: Date;
}

/**
 * Records that a job has started: a row with status `running` and no finish date, so a run that
 * dies leaves a trace (spec 08 P15).
 */
export async function insertRunningJobRun(sql: SqlExecutor, run: NewJobRun): Promise<JobRun> {
  const rows = await sql.query<JobRunRow>(
    `insert into network.job_runs as r (job_name, started_at, status)
     values ($1, $2, 'running')
     returning ${JOB_RUN_COLUMNS}`,
    [run.jobName, run.startedAt.toISOString()],
  );
  const [row] = rows;
  if (row === undefined) throw new Error('network.job_runs returned no row for a new run.');
  return toJobRun(row);
}

/** What `finishJobRun` needs. */
export interface FinishedJobRun {
  readonly runId: string;
  readonly status: Exclude<JobRunStatus, 'running'>;
  /** When the run finished, by the caller's clock. */
  readonly finishedAt: Date;
  /** What the job counted. Empty for a run whose job threw. */
  readonly counts: JobCounts;
}

/**
 * Writes a run's result: its finish date, `succeeded` or `failed`, and its counts (spec 07
 * A4.7). Only a run that is still `running` is changed, so a result is written once.
 *
 * @throws Error when there is no such running run: a bug in the caller.
 */
export async function finishJobRun(sql: SqlExecutor, run: FinishedJobRun): Promise<JobRun> {
  const rows = await sql.query<JobRunRow>(
    `update network.job_runs as r
     set finished_at = $2, status = $3, counts = $4::jsonb
     where r.id = $1 and r.status = 'running'
     returning ${JOB_RUN_COLUMNS}`,
    [run.runId, run.finishedAt.toISOString(), run.status, JSON.stringify(run.counts)],
  );
  const [row] = rows;
  if (row === undefined) throw new Error('network.job_runs has no running run with that id.');
  return toJobRun(row);
}

/** Reads the most recent runs of every job, newest first. The id breaks a tie in the start date. */
export async function selectRecentJobRuns(sql: SqlExecutor, limit: number): Promise<JobRun[]> {
  const rows = await sql.query<JobRunRow>(
    `select ${JOB_RUN_COLUMNS}
     from network.job_runs r
     order by r.started_at desc, r.id
     limit $1`,
    [limit],
  );
  return rows.map(toJobRun);
}
