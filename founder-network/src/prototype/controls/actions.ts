'use server';

/**
 * PROTOTYPE ONLY. The Server Actions of the controls page: move the clock, put it back, run a
 * job, reset the data (ASSUMPTIONS J5, H8, J2; connection C6).
 *
 * Each is one `action()` call (`src/app-context/action.ts`), `allow: 'signed_in'`: the
 * prototype's own pages need a signed-in person and no role, and exist whether or not the
 * Founders Circle is switched on. Each is used as a plain `<form action>` target, so it works
 * with no script: a small exported function around an action that is not exported, as that
 * file's header describes. The function redirects to the page again, whose address then says
 * what was done (`./controls-query.ts`).
 *
 * Only actions are exported from this file: everything exported here is a public endpoint.
 */

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { getPrototypeStandins } from '@/app-context';
import { action } from '@/app-context/action';

import { controlsAddress } from './controls-query';
import { moveClockInputSchema, noInputSchema, runJobNowInputSchema } from './schemas';
import { moveClockForward, resetPrototypeData, returnClockToRealTime, runJobNow } from './service';
import type { ControlsOutcome } from './types';

const FAILED: ControlsOutcome = { done: 'failed' };

/** The root layout: every page of the app, the stand-in OS's and the prototype's own, is under it. */
const EVERY_PAGE = '/';

/**
 * Every control changes what other pages show (the dates, the data, the emails), so every page a
 * person already visited is fetched again the next time it is opened: a board kept from before
 * "Reset data" would show blockers that are gone. Next.js's documented way to say "all of it"
 * (`revalidatePath`, "Revalidating all data"); naming the controls page alone does the same
 * today, but only as a behaviour its documentation calls temporary.
 */
function refreshPages(): void {
  revalidatePath(EVERY_PAGE, 'layout');
}

const moveClock = action(
  { allow: 'signed_in', input: moveClockInputSchema, name: 'prototype.move_clock' },
  async (ctx, input) => {
    const result = await moveClockForward(ctx, (await getPrototypeStandins()).clock, input);
    refreshPages();
    return result;
  },
);

const resetClock = action(
  { allow: 'signed_in', input: noInputSchema, name: 'prototype.reset_clock' },
  async (ctx) => {
    const result = await returnClockToRealTime(ctx, (await getPrototypeStandins()).clock);
    refreshPages();
    return result;
  },
);

const runJobAction = action(
  { allow: 'signed_in', input: runJobNowInputSchema, name: 'prototype.run_job' },
  async (ctx, input) => {
    const result = await runJobNow(ctx, input);
    refreshPages();
    return result;
  },
);

const resetData = action(
  { allow: 'signed_in', input: noInputSchema, name: 'prototype.reset_data' },
  async (ctx) => {
    const result = await resetPrototypeData(ctx);
    refreshPages();
    return result;
  },
);

/** The three "move forward" buttons: moves the clock by the `step` the pressed form carries. */
export async function moveClockForwardFromForm(formData: FormData): Promise<void> {
  const result = await moveClock({ step: formData.get('step') });
  redirect(controlsAddress(result.ok ? { done: 'clock_moved' } : FAILED));
}

/** "Back to real time". */
export async function returnClockToRealTimeFromForm(): Promise<void> {
  const result = await resetClock({});
  redirect(controlsAddress(result.ok ? { done: 'clock_reset' } : FAILED));
}

/**
 * A job's "Run now" button: runs the job the pressed form names (`jobName`) and shows the page
 * again with that run's counts, or with the line saying the off switch stopped it.
 */
export async function runJobNowFromForm(formData: FormData): Promise<void> {
  const result = await runJobAction({ jobName: formData.get('jobName') });
  if (!result.ok) redirect(controlsAddress(FAILED));
  const report = result.value;
  redirect(
    controlsAddress(
      report.kind === 'ran'
        ? { done: 'job_ran', runId: report.run.runId }
        : { done: 'job_skipped', jobName: report.jobName },
    ),
  );
}

/** "Reset data": resets, and shows the page again saying so. */
export async function resetPrototypeDataFromForm(): Promise<void> {
  const result = await resetData({});
  redirect(controlsAddress(result.ok ? { done: 'data_reset' } : FAILED));
}
