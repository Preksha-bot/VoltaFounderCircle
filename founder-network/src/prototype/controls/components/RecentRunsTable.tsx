/**
 * PROTOTYPE ONLY. The most recent runs of the five jobs, newest first: which job, when it
 * started on the prototype's clock, how it ended and what it counted (connection C6; spec 08
 * P15: every run is on record).
 *
 * A Server Component: the kit's `Table` takes functions that cannot cross to the browser.
 */

import type { ReactElement } from 'react';

import type { JobRun, JobRunStatus } from '@/features/jobs';
import { Badge, Table, type BadgeTone, type TableColumn } from '@/ui';

import { formatDateTime } from '../../frame/format-date-time';
import { controlsCopy } from '../copy';

import { JobCounts } from './JobCounts';

/** Props of `RecentRunsTable`. */
export interface RecentRunsTableProps {
  /** From `listRecentJobRuns`: newest first. */
  readonly runs: readonly JobRun[];
}

const TONE_BY_STATUS: Readonly<Record<JobRunStatus, BadgeTone>> = {
  running: 'neutral',
  succeeded: 'success',
  failed: 'danger',
};

const COLUMNS: readonly TableColumn<JobRun>[] = [
  {
    id: 'job',
    header: controlsCopy.jobs.columnJob,
    cell: (run) => controlsCopy.jobs.label(run.jobName),
    isRowHeader: true,
  },
  {
    id: 'started',
    header: controlsCopy.jobs.columnStarted,
    cell: (run) => controlsCopy.jobs.startedAt(formatDateTime(run.startedAt)),
  },
  {
    id: 'status',
    header: controlsCopy.jobs.columnStatus,
    cell: (run) => (
      <Badge tone={TONE_BY_STATUS[run.status]}>{controlsCopy.jobs.status(run.status)}</Badge>
    ),
  },
  {
    id: 'counts',
    header: controlsCopy.jobs.columnCounts,
    cell: (run) => <JobCounts counts={run.counts} />,
  },
];

/** Renders the table, or its one line when no job has run yet. */
export function RecentRunsTable({ runs }: RecentRunsTableProps): ReactElement {
  return (
    <Table
      caption={controlsCopy.jobs.recentCaption}
      captionHidden
      columns={COLUMNS}
      rows={runs}
      rowKey={(run) => run.runId}
      emptyMessage={controlsCopy.jobs.noRuns}
    />
  );
}
