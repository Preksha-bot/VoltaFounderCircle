/**
 * The jobs feature's public surface (connection C6; ARCHITECTURE, section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only. It sits at the top of the features: it imports the digest, staff, help and
 * blockers features, and no feature imports it.
 */

import 'server-only';

export type {
  JobCounts,
  JobName,
  JobRun,
  JobRunReport,
  JobRunStatus,
  RecentJobRunsInput,
  RunJobInput,
  SchedulerRequestInput,
} from './types';
export { JOB_NAMES, listRecentJobRuns, runJob, runJobFromScheduler } from './service';
