/**
 * PROTOTYPE ONLY. Zod schemas for the inputs of the controls page's Server Actions. One schema
 * per input type of `./types.ts`, with the same shape.
 */

import { z } from 'zod';

import { JOB_NAMES, type JobName } from '@/features/jobs';

import type { ClockStep, MoveClockInput, RunJobNowInput } from './types';

/** The three steps the clock can be moved by, in the order the page shows them. */
export const CLOCK_STEP_VALUES = [
  'one_day',
  'one_week',
  'thirty_days',
] as const satisfies readonly ClockStep[];

/** True for one of the jobs feature's five job names. */
export function isJobName(value: unknown): value is JobName {
  return typeof value === 'string' && JOB_NAMES.some((jobName) => jobName === value);
}

/**
 * One of the jobs. The jobs feature owns the list (`JOB_NAMES`), so a value is checked
 * against that list and not against a copy of it here.
 */
export const jobNameSchema: z.ZodType<JobName> = z.custom<JobName>(isJobName);

/** Input of `moveClockForward`. */
export const moveClockInputSchema: z.ZodType<MoveClockInput> = z.object({
  step: z.enum(CLOCK_STEP_VALUES),
});

/** Input of `runJobNow`. */
export const runJobNowInputSchema: z.ZodType<RunJobNowInput> = z.object({
  jobName: jobNameSchema,
});

/** "Back to real time" and "Reset data" take nothing. */
export const noInputSchema = z.object({});
