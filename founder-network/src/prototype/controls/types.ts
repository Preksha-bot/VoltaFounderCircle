/**
 * PROTOTYPE ONLY. The types of the controls page, `/prototype/controls` (ASSUMPTIONS J5, H8, J2;
 * connection C6): the prototype's clock, the five jobs run by hand, "Reset data", and who is
 * signed in. Nothing here goes to the real Founder OS.
 */

import type { PersonRole } from '@/app-context';
import type { JobName, JobRun } from '@/features/jobs';

import type { PrototypeDataCounts } from '../seed';

/** How far one press moves the prototype's clock forward (J5). */
export type ClockStep = 'one_day' | 'one_week' | 'thirty_days';

/** Where the prototype's clock stands. */
export interface ClockView {
  /** The prototype's "now": the instant every business date is taken from. */
  readonly now: Date;
  /** How many whole seconds the clock runs ahead of the real time. Zero is the real time. */
  readonly secondsAhead: number;
}

/** Input of `moveClockForward`. */
export interface MoveClockInput {
  readonly step: ClockStep;
}

/** Input of `runJobNow`. */
export interface RunJobNowInput {
  readonly jobName: JobName;
}

/** Who is signed in, as the controls page shows them. Their own details only. */
export interface SignedInView {
  readonly fullName: string;
  readonly role: PersonRole;
  /** Null for the staff member and the coach. */
  readonly companyName: string | null;
  /** I3: true for staff and coaches, and for a founder on the pilot list. */
  readonly hasNetworkAccess: boolean;
}

/** What a control did, as a word the page's address can carry after the redirect. */
export type ControlsDone =
  'clock_moved' | 'clock_reset' | 'job_ran' | 'job_skipped' | 'data_reset' | 'failed';

/**
 * What a control did, with what the page needs to say so. It travels in the address
 * (`./controls-query.ts`): ids and closed-set words only.
 */
export type ControlsOutcome =
  | { readonly done: 'clock_moved' }
  | { readonly done: 'clock_reset' }
  /** A job ran and its run is on record, succeeded or failed. */
  | { readonly done: 'job_ran'; readonly runId: string }
  /** I3: the off switch is set, so the job was not run. */
  | { readonly done: 'job_skipped'; readonly jobName: JobName }
  | { readonly done: 'data_reset' }
  /** The control was refused or could not finish. Nothing more is said in an address. */
  | { readonly done: 'failed' };

/** What the controls page read from its own address, before any of it is trusted. */
export interface ControlsQuery {
  /** Null when the address says nothing was just done, or says something unknown. */
  readonly done: ControlsDone | null;
  /** The `run` value when it is shaped like an id, otherwise null. */
  readonly runId: string | null;
  /** The `job` value as it arrived, or null. The service checks it against the five jobs. */
  readonly jobName: string | null;
}

/** The message at the top of the page about the control that was just used. */
export type ControlsNotice =
  | { readonly kind: 'none' }
  | { readonly kind: 'clock_moved' }
  | { readonly kind: 'clock_reset' }
  /** The run the address named, with the counts the job returned. */
  | { readonly kind: 'job_ran'; readonly run: JobRun }
  | { readonly kind: 'job_skipped'; readonly jobName: JobName }
  | { readonly kind: 'data_reset' }
  | { readonly kind: 'failed' };

/** Everything the controls page shows. */
export interface ControlsPageView {
  readonly notice: ControlsNotice;
  readonly clock: ClockView;
  /**
   * I3: false while the off switch is set. The jobs that send email (the weekly email, the flag
   * check, the weekly summary for Volta staff) are then skipped.
   */
  readonly isNetworkEnabled: boolean;
  /** The five jobs, in the jobs feature's own order. */
  readonly jobNames: readonly JobName[];
  /** The most recent runs of every job, newest first. Counts only. */
  readonly recentRuns: readonly JobRun[];
  /** How many rows the prototype's database holds. Numbers only. */
  readonly dataCounts: PrototypeDataCounts;
  readonly signedIn: SignedInView;
}
