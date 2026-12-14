/**
 * PROTOTYPE ONLY. The controls page's use cases (ASSUMPTIONS J5, H8, J2; connection C6): show and
 * move the prototype's clock, run each scheduled job by hand, reset the made-up data, and say
 * who is signed in. This folder goes when the stand-ins go.
 *
 * WHO: any signed-in person, whatever their role and whether or not the Founders Circle is on
 * for them (`/prototype/controls`; its actions are built with `allow: 'signed_in'`). These are
 * the controls of a demonstration on made-up data (privacy rule 8), not of the Founder OS.
 *
 * The movable clock is not in `AppContext` as such (a feature sees only the `Clock` port). The
 * page and the actions take it from `getPrototypeStandins()` and hand it in, which is also how a
 * test hands in its own. In the app it is the same object as `ctx.clock`, so a moved clock is
 * what every service reads from the next request on.
 */

import 'server-only';

import type { PersonContext } from '@/app-context';
import type { AdjustableClock } from '@/app-context/adjustable-clock';
import {
  JOB_NAMES,
  listRecentJobRuns,
  runJob,
  type JobRun,
  type JobRunReport,
} from '@/features/jobs';
import { ok, type Result } from '@/lib/result';

import { countPrototypeData, resetAndSeed, type PrototypeDataCounts } from '../seed';

import { isJobName } from './schemas';
import type {
  ClockStep,
  ClockView,
  ControlsNotice,
  ControlsPageView,
  ControlsQuery,
  MoveClockInput,
  RunJobNowInput,
} from './types';

const SECONDS_PER_DAY = 24 * 60 * 60;

/** J5: how many days each step moves the clock forward. */
const DAYS_BY_STEP: Readonly<Record<ClockStep, number>> = {
  one_day: 1,
  one_week: 7,
  thirty_days: 30,
};

/** How many of the most recent job runs the page lists. */
const RECENT_RUNS_SHOWN = 10;

function clockView(clock: Pick<AdjustableClock, 'now' | 'offsetSeconds'>): ClockView {
  return { now: clock.now(), secondsAhead: clock.offsetSeconds() };
}

/**
 * Turns what the address says was just done into the page's message. A run or a job the address
 * names is looked up first: an address that names one we do not have says nothing.
 */
function noticeFor(query: ControlsQuery, recentRuns: readonly JobRun[]): ControlsNotice {
  switch (query.done) {
    case null:
      return { kind: 'none' };
    case 'job_ran': {
      const run = recentRuns.find((candidate) => candidate.runId === query.runId);
      return run === undefined ? { kind: 'none' } : { kind: 'job_ran', run };
    }
    case 'job_skipped':
      return isJobName(query.jobName)
        ? { kind: 'job_skipped', jobName: query.jobName }
        : { kind: 'none' };
    case 'clock_moved':
    case 'clock_reset':
    case 'data_reset':
    case 'failed':
      return { kind: query.done };
  }
}

/**
 * Loads the controls page: where the clock stands, the five jobs with their most recent runs,
 * how much data the prototype holds, who is signed in, and the message about the control that
 * was just used. Changes nothing.
 *
 * @param clock the movable clock: `getPrototypeStandins().clock`.
 * @param query what the page read from its own address (`readControlsQuery`).
 */
export async function getControlsPage(
  ctx: PersonContext,
  clock: Pick<AdjustableClock, 'now' | 'offsetSeconds'>,
  query: ControlsQuery,
): Promise<ControlsPageView> {
  const [recentRuns, dataCounts] = await Promise.all([
    listRecentJobRuns(ctx, { limit: RECENT_RUNS_SHOWN }),
    countPrototypeData(ctx),
  ]);
  const { fullName, role, companyName, hasNetworkAccess } = ctx.person;
  return {
    notice: noticeFor(query, recentRuns),
    clock: clockView(clock),
    isNetworkEnabled: ctx.config.isNetworkEnabled,
    jobNames: JOB_NAMES,
    recentRuns,
    dataCounts,
    signedIn: { fullName, role, companyName, hasNetworkAccess },
  };
}

/**
 * J5: moves the prototype's clock forward by one day, one week or thirty days, on top of however
 * far it was moved before, and saves the new offset so it survives a restart.
 *
 * Not safe to press twice in the sense of "the second press does nothing": two presses move the
 * clock twice, which is what the button says.
 *
 * @param clock the movable clock: `getPrototypeStandins().clock`.
 * @returns where the clock stands now.
 */
export async function moveClockForward(
  ctx: PersonContext,
  clock: AdjustableClock,
  input: MoveClockInput,
): Promise<Result<ClockView>> {
  const secondsAhead = clock.offsetSeconds() + DAYS_BY_STEP[input.step] * SECONDS_PER_DAY;
  await clock.setOffsetSeconds(secondsAhead);
  ctx.logger.info('prototype.clock_moved', { personId: ctx.person.personId, secondsAhead });
  return ok(clockView(clock));
}

/**
 * J5: puts the prototype's clock back to the real time. Safe to press twice.
 *
 * Rows saved while the clock was ahead keep the dates they were given, so they then lie in the
 * prototype's future until the data is reset. The page says so beside the button.
 *
 * @param clock the movable clock: `getPrototypeStandins().clock`.
 * @returns where the clock stands now.
 */
export async function returnClockToRealTime(
  ctx: PersonContext,
  clock: AdjustableClock,
): Promise<Result<ClockView>> {
  await clock.setOffsetSeconds(0);
  ctx.logger.info('prototype.clock_reset', { personId: ctx.person.personId });
  return ok(clockView(clock));
}

/**
 * C6, H8: runs one scheduled job now, through the jobs feature's `runJob`, which records the run
 * and never rethrows. This function adds no rule of its own.
 *
 * @returns the jobs feature's report: the run with the counts the job returned, or `skipped`
 *   while the off switch is set (I3).
 */
export async function runJobNow(
  ctx: PersonContext,
  input: RunJobNowInput,
): Promise<Result<JobRunReport>> {
  return ok(await runJob(ctx, { jobName: input.jobName }));
}

/**
 * J2: "Reset data". Empties every table of ours and of the stand-ins, the outbox and the job
 * runs included, and seeds the made-up dataset again (`resetAndSeed`). The clock is left where
 * it stands. Safe to press twice.
 *
 * The seed gives every person the same id each time, so whoever pressed the button is still
 * signed in afterwards. A topic that Volta staff renamed or merged (Laura 20 Nov, L5) is back
 * as it started, like everything else.
 *
 * @returns how many rows the fresh database holds, numbers only.
 * @throws SeedDataError when the dataset cannot be read; nothing is changed in that case.
 */
export async function resetPrototypeData(ctx: PersonContext): Promise<Result<PrototypeDataCounts>> {
  await resetAndSeed(ctx);
  ctx.logger.info('prototype.data_reset', { personId: ctx.person.personId });
  return ok(await countPrototypeData(ctx));
}
