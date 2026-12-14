/**
 * PROTOTYPE ONLY. What a control tells the page after its redirect, and how the page reads it
 * back from its own address (`/prototype/controls?done=job_ran&run=<id>`). Pure.
 *
 * The controls are plain `<form>`s that work with no script, so a Server Action cannot hand its
 * result to the page: it redirects, and the address carries a closed-set word and, for a job, an
 * id. Nothing else travels in it (privacy rule 6 applies to an address as to a log line).
 */

import { z } from 'zod';

import { PROTOTYPE_CONTROLS_PATH } from '../frame/addresses';

import type { ControlsDone, ControlsOutcome, ControlsQuery } from './types';

const DONE_PARAMETER = 'done';
const RUN_PARAMETER = 'run';
const JOB_PARAMETER = 'job';

const DONE_VALUES = [
  'clock_moved',
  'clock_reset',
  'job_ran',
  'job_skipped',
  'data_reset',
  'failed',
] as const satisfies readonly ControlsDone[];

const doneSchema = z.enum(DONE_VALUES);
const runIdSchema = z.uuid();
/** Longer than any job name: a longer `job` value is not one of ours and is not kept. */
const MAX_JOB_NAME_LENGTH = 64;

/**
 * The address of the controls page that says what a control just did.
 *
 * @returns a path on this site: the page's own, with `done` and, for a job, `run` or `job`.
 */
export function controlsAddress(outcome: ControlsOutcome): string {
  const params = new URLSearchParams({ [DONE_PARAMETER]: outcome.done });
  if (outcome.done === 'job_ran') params.set(RUN_PARAMETER, outcome.runId);
  if (outcome.done === 'job_skipped') params.set(JOB_PARAMETER, outcome.jobName);
  return `${PROTOTYPE_CONTROLS_PATH}?${params.toString()}`;
}

/**
 * Reads the controls page's query.
 *
 * Anyone can write anything into an address: an unknown `done`, a `run` that is not an id, an
 * over-long `job` and any repeated parameter are all read as "not given". The service still
 * checks that the run and the job exist before the page says anything about them.
 *
 * @param searchParams the page's `searchParams`, as Next.js gives them.
 */
export function readControlsQuery(
  searchParams: Readonly<Record<string, string | readonly string[] | undefined>>,
): ControlsQuery {
  const done = doneSchema.safeParse(searchParams[DONE_PARAMETER]);
  const runId = runIdSchema.safeParse(searchParams[RUN_PARAMETER]);
  const jobName = searchParams[JOB_PARAMETER];
  return {
    done: done.success ? done.data : null,
    runId: runId.success ? runId.data.toLowerCase() : null,
    jobName: typeof jobName === 'string' && jobName.length <= MAX_JOB_NAME_LENGTH ? jobName : null,
  };
}
