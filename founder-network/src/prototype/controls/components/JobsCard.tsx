/**
 * PROTOTYPE ONLY. The five scheduled jobs, each with a "Run now" button, and their recent runs
 * (connection C6; ASSUMPTIONS H8: in the prototype each job is run by hand).
 *
 * A Server Component. Each button is its own plain `<form>` on this folder's Server Action,
 * which goes through the jobs feature's `runJob`; one tap, no confirm (standards, section 5).
 */

import type { ReactElement } from 'react';

import type { JobName, JobRun } from '@/features/jobs';
import { Card, Inline, LinkButton, SectionHeading, Stack, Text } from '@/ui';

import { PROTOTYPE_EMAILS_PATH } from '../../frame/addresses';
import { runJobNowFromForm } from '../actions';
import { controlsCopy } from '../copy';

import { RecentRunsTable } from './RecentRunsTable';
import { SubmitButton } from './SubmitButton';

/** Props of `JobsCard`. */
export interface JobsCardProps {
  /** The five jobs, in the jobs feature's own order. */
  readonly jobNames: readonly JobName[];
  /** The most recent runs of every job, newest first. */
  readonly recentRuns: readonly JobRun[];
}

function JobRow({ jobName }: { readonly jobName: JobName }): ReactElement {
  const copy = controlsCopy.jobs;
  return (
    <Card as="li" variant="item">
      <Inline justify="between" align="start" gap="3">
        <Stack gap="1">
          <Text weight="semibold">{copy.label(jobName)}</Text>
          <Text size="sm" tone="muted">
            {copy.description(jobName)}
          </Text>
        </Stack>
        <form action={runJobNowFromForm}>
          <input type="hidden" name="jobName" value={jobName} />
          <SubmitButton pendingLabel={copy.running} ariaLabel={copy.runNowLabel(jobName)}>
            {copy.runNow}
          </SubmitButton>
        </form>
      </Inline>
    </Card>
  );
}

/** Renders the jobs with their buttons, then the table of recent runs. */
export function JobsCard({ jobNames, recentRuns }: JobsCardProps): ReactElement {
  const copy = controlsCopy.jobs;
  return (
    <Card
      as="section"
      heading={copy.heading}
      headingActions={
        <LinkButton href={PROTOTYPE_EMAILS_PATH} size="sm" variant="quiet">
          {copy.openOutbox}
        </LinkButton>
      }
    >
      <Stack gap="4">
        <Text size="sm" tone="muted">
          {copy.hint}
        </Text>
        <Stack as="ul" gap="2h">
          {jobNames.map((jobName) => (
            <JobRow key={jobName} jobName={jobName} />
          ))}
        </Stack>
        <Stack gap="2">
          <SectionHeading level={3} variant="label" aside={copy.newestFirst}>
            {copy.recentHeading}
          </SectionHeading>
          <RecentRunsTable runs={recentRuns} />
        </Stack>
      </Stack>
    </Card>
  );
}
