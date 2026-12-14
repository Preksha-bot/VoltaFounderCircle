/**
 * PROTOTYPE ONLY. The message at the top of the controls page about the control that was just
 * used: the clock moved, a job ran (with what it counted), the data was reset or could not
 * be, or it did not work. A Server Component.
 */

import type { ReactElement } from 'react';

import type { JobRun } from '@/features/jobs';
import { Notice, Stack, Text, type NoticeTone } from '@/ui';

import { controlsCopy } from '../copy';
import type { ControlsNotice } from '../types';

import { JobCounts } from './JobCounts';

/** Props of `ControlsNoticeBanner`. */
export interface ControlsNoticeBannerProps {
  readonly notice: ControlsNotice;
}

const copy = controlsCopy.notice;

/** How one run reads in the banner: its tone and its sentence, by how the run ended. */
function runMessage(run: JobRun): { readonly tone: NoticeTone; readonly message: string } {
  switch (run.status) {
    case 'succeeded':
      return { tone: 'success', message: copy.jobSucceeded(run.jobName) };
    case 'failed':
      return { tone: 'error', message: copy.jobFailed(run.jobName) };
    case 'running':
      return { tone: 'info', message: copy.jobRunning(run.jobName) };
  }
}

/** A job's run: how it ended and, when it succeeded, the counts it returned. */
function JobRanNotice({ run }: { readonly run: JobRun }): ReactElement {
  const { tone, message } = runMessage(run);
  return (
    <Notice tone={tone} title={message}>
      {run.status === 'succeeded' && (
        <Stack gap="1h">
          <Text as="span" size="sm">
            {copy.countsTitle}
          </Text>
          <JobCounts counts={run.counts} />
        </Stack>
      )}
    </Notice>
  );
}

/** Renders the notice, or nothing when no control was just used. */
export function ControlsNoticeBanner({ notice }: ControlsNoticeBannerProps): ReactElement | null {
  switch (notice.kind) {
    case 'none':
      return null;
    case 'clock_moved':
      return <Notice tone="success">{copy.clockMoved}</Notice>;
    case 'clock_reset':
      return <Notice tone="success">{copy.clockReset}</Notice>;
    case 'job_ran':
      return <JobRanNotice run={notice.run} />;
    case 'job_skipped':
      return <Notice tone="warning">{copy.jobSkipped(notice.jobName)}</Notice>;
    case 'data_reset':
      return <Notice tone="success">{copy.dataReset}</Notice>;
    case 'failed':
      return <Notice tone="error">{copy.failed}</Notice>;
  }
}
