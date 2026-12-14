/**
 * PROTOTYPE ONLY. Every on-screen string of the controls page, `/prototype/controls`.
 *
 * None of this goes to the real Founder OS, which has no such page: its jobs run on a timetable
 * and its clock is the real one.
 */

import type { PersonRole } from '@/app-context';
import type { JobName, JobRunStatus } from '@/features/jobs';
import { pluralise } from '@/lib/format';

import { prototypeFrameCopy } from '../frame/copy';

import type { ClockStep } from './types';

const SECONDS_PER_DAY = 24 * 60 * 60;

const JOB_LABELS: Readonly<Record<JobName, string>> = {
  weekly_digest: 'Weekly email',
  reply_text_cleanup: 'Clean-up of reply text',
  flag_check: 'Flag check',
  blocker_cleanup: 'Clean-up of closed blockers',
  staff_weekly_summary: 'Weekly summary for Volta staff',
};

const JOB_DESCRIPTIONS: Readonly<Record<JobName, string>> = {
  weekly_digest:
    'Matches open blockers with founders who have been through the same, then sends each founder their weekly email. In the Founder OS: Tuesdays at 13:00 UTC.',
  reply_text_cleanup:
    'Deletes the text of replies and call offers 30 days after their blocker closed. In the Founder OS: every day at 07:00 UTC.',
  flag_check:
    'Tells Volta staff about blockers open for 30 days, new topics and a missed weekly email. In the Founder OS: every day at 07:00 UTC.',
  blocker_cleanup:
    'Deletes blockers that closed as "No longer a priority" 6 months after they closed. Open and solved blockers are never deleted. In the Founder OS: every day at 07:00 UTC.',
  staff_weekly_summary:
    'Sends Volta one email with the blockers open for 30 days or more, what happened in the last 7 days, the main numbers of the staff dashboard and the new topics waiting. It is sent once a week: a second run in the same week sends nothing. In the Founder OS: Mondays at 13:00 UTC.',
};

const STATUS_LABELS: Readonly<Record<JobRunStatus, string>> = {
  running: 'Running',
  succeeded: 'Succeeded',
  failed: 'Failed',
};

const STEP_LABELS: Readonly<Record<ClockStep, string>> = {
  one_day: 'Forward 1 day',
  one_week: 'Forward 1 week',
  thirty_days: 'Forward 30 days',
};

const ROLE_LABELS: Readonly<Record<PersonRole, string>> = {
  founder: 'Founder',
  coach: 'Coach',
  staff: 'Volta staff',
};

// Wording not in the drafts: no spec gives a string for a prototype-only page. Everything in
// this file is plain wording of ours. The one phrase a spec does give is the job control's "run
// now" (spec 07 A4.3; its casing is not stated): the button reads "Run now".
/** The wording of the controls page: the clock, the jobs, "Reset data" and who is signed in. */
export const controlsCopy = {
  metadataTitle: 'Controls · Prototype tools',
  title: 'Controls',
  lead: 'Move the prototype’s clock, run the scheduled jobs by hand, reset the made-up data, and see who is signed in.',

  /** The messages about the control that was just used. */
  notice: {
    clockMoved: 'The clock was moved forward.',
    clockReset: 'The clock is back to real time.',
    jobSucceeded: (jobName: JobName): string => `${JOB_LABELS[jobName]}: the run succeeded.`,
    jobFailed: (jobName: JobName): string =>
      `${JOB_LABELS[jobName]}: the run failed. It is on record below; the server log has the kind of error.`,
    jobRunning: (jobName: JobName): string => `${JOB_LABELS[jobName]}: the run has not finished.`,
    jobSkipped: (jobName: JobName): string =>
      `${JOB_LABELS[jobName]} was not run: the off switch is set, so nothing is sent.`,
    countsTitle: 'What it counted',
    dataReset: 'The data was reset. Everything is back to the made-up starting point.',
    failed: 'That did not work. Please try again.',
  },
  networkOff:
    'The off switch is set (NETWORK_ENABLED=false): the Founders Circle is hidden for everyone. The weekly email, the flag check and the weekly summary for Volta staff are skipped; the two clean-ups still run.',

  clock: {
    heading: 'The clock',
    hint: 'Every date in the prototype comes from this clock. Move it forward to show the weekly email, the monthly status taps and the 30-day rules.',
    now: 'The prototype’s “now”',
    /** A date and time, with the time zone it is shown in. */
    nowValue: (when: string): string => `${when} ${prototypeFrameCopy.timeZoneName}`,
    offset: 'Compared with real time',
    /** How far ahead the clock runs: whole days where it is whole days. */
    offsetValue: (secondsAhead: number): string => {
      if (secondsAhead === 0) return 'Real time';
      const days = secondsAhead / SECONDS_PER_DAY;
      return Number.isInteger(days)
        ? `${days} ${pluralise(days, 'day', 'days')} ahead`
        : `${days.toFixed(1)} days ahead`;
    },
    step: (step: ClockStep): string => STEP_LABELS[step],
    moving: 'Moving…',
    backToRealTime: 'Back to real time',
    backHint:
      'Going back does not undo what was saved while the clock was ahead: those rows keep their dates. Reset the data for a clean start.',
  },

  jobs: {
    heading: 'Scheduled jobs',
    hint: 'In the Founder OS a scheduler runs these. Here each is run by hand. What a job sends is kept in the outbox.',
    openOutbox: 'Open the outbox',
    label: (jobName: JobName): string => JOB_LABELS[jobName],
    description: (jobName: JobName): string => JOB_DESCRIPTIONS[jobName],
    runNow: 'Run now',
    /** What a screen reader hears for one job's button. */
    runNowLabel: (jobName: JobName): string => `Run now: ${JOB_LABELS[jobName]}`,
    running: 'Running…',
    recentHeading: 'Recent runs',
    recentCaption: 'The most recent runs of the scheduled jobs, newest first',
    newestFirst: 'Newest first',
    noRuns: 'No job has run yet.',
    columnJob: 'Job',
    columnStarted: 'Started (prototype clock)',
    columnStatus: 'Status',
    columnCounts: 'What it counted',
    status: (status: JobRunStatus): string => STATUS_LABELS[status],
    startedAt: (when: string): string => `${when} ${prototypeFrameCopy.timeZoneName}`,
    /** One counted thing: its name in words, then the number. */
    count: (name: string, value: number): string => `${name}: ${value}`,
    noCounts: 'Nothing counted',
  },

  reset: {
    heading: 'Reset data',
    hint: 'Deletes everything in the prototype, kept emails and job runs included, and puts back the made-up starting data. The clock stays where it stands, and you stay signed in.',
    button: 'Reset data',
    resetting: 'Resetting…',
    countsHeading: 'In the database now',
    founders: 'Founders',
    companies: 'Companies',
    topics: 'Topics',
    openBlockers: 'Open blockers',
    closedBlockers: 'Closed blockers',
    sharedAnswers: 'Shared answers',
  },

  signedIn: {
    heading: 'Who is signed in',
    name: 'Name',
    role: 'Role',
    roleValue: (role: PersonRole): string => ROLE_LABELS[role],
    company: 'Company',
    noCompany: 'None: works at Volta',
    network: 'Founders Circle',
    networkOn: 'On for this person',
    networkNotOnPilot: 'Not switched on: this founder is not on the pilot list',
    networkOff: 'Hidden for everyone: the off switch is set',
    switchPerson: 'Sign in as someone else',
  },
} as const;
