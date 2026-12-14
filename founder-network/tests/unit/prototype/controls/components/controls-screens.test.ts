/**
 * PROTOTYPE ONLY. What the controls page shows, rendered on the server from a plain view
 * (`/prototype/controls`; ASSUMPTIONS J5, H8, J2, J1; connection C6; spec 07 A4.3: "a 'run now'
 * button for each job").
 *
 * The services and the Server Actions are tested against the database in
 * `tests/integration/prototype/controls.test.ts`. Here they are replaced, and the test is that
 * every control the brief names is on the page as a plain form that works with no script: the
 * clock with its three steps forward and its way back, one "Run now" per job with the counts a
 * run returned, "Reset data", and who is signed in.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { JobRun } from '@/features/jobs';

import type { ControlsPageView } from '@/prototype/controls/types';

import { ControlsPage } from '@/prototype/controls/components/ControlsPage';

vi.mock('@/prototype/controls/actions', () => ({
  moveClockForwardFromForm: vi.fn(),
  resetPrototypeDataFromForm: vi.fn(),
  returnClockToRealTimeFromForm: vi.fn(),
  runJobNowFromForm: vi.fn(),
}));

const SECONDS_PER_DAY = 86_400;

const DIGEST_RUN: JobRun = {
  runId: '6f1c2b7a-3f0e-4c57-9d8e-5a3f6d1c2b7a',
  jobName: 'weekly_digest',
  startedAt: new Date('2026-11-24T13:00:00.000Z'),
  finishedAt: new Date('2026-11-24T13:00:02.000Z'),
  status: 'succeeded',
  counts: { digestsSent: 12, asksSent: 4 },
};

const FAILED_RUN: JobRun = {
  runId: '0b0e8a5e-3f0e-4c57-9d8e-5a3f6d1c2b7a',
  jobName: 'flag_check',
  startedAt: new Date('2026-11-25T07:00:00.000Z'),
  finishedAt: new Date('2026-11-25T07:00:01.000Z'),
  status: 'failed',
  counts: {},
};

/** The page as a founder on the pilot list first sees it: real time, nothing run yet. */
const FIRST_VISIT: ControlsPageView = {
  notice: { kind: 'none' },
  clock: { now: new Date('2026-11-20T15:00:00.000Z'), secondsAhead: 0 },
  isNetworkEnabled: true,
  jobNames: [
    'weekly_digest',
    'reply_text_cleanup',
    'flag_check',
    'blocker_cleanup',
    'staff_weekly_summary',
  ],
  recentRuns: [],
  dataCounts: {
    companies: 22,
    founders: 25,
    staffAndCoaches: 2,
    teamMembers: 21,
    topics: 28,
    pilotFounders: 24,
    settingsRows: 10,
    consentAnswers: 16,
    beenThereRecords: 35,
    openBlockers: 8,
    closedBlockers: 3,
    sharedAnswers: 3,
    replies: 1,
    callOffers: 1,
    asks: 1,
  },
  signedIn: {
    fullName: 'Mei Tanaka',
    role: 'founder',
    companyName: 'Brightwater AI',
    hasNetworkAccess: true,
  },
};

/** The page's markup with the quotes and apostrophes React escapes turned back into text. */
function render(view: ControlsPageView): string {
  return renderToStaticMarkup(createElement(ControlsPage, { view }))
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"');
}

/** The words of the markup alone, with every tag taken out. */
function wordsOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

/** How many times `part` appears in `markup`. */
function countOf(markup: string, part: string): number {
  return markup.split(part).length - 1;
}

/** Every `<form>` of the page, each with what is inside it. */
function formsOf(markup: string): string[] {
  return markup.match(/<form\b[^>]*>.*?<\/form>/gs) ?? [];
}

describe('the controls page, rendered', () => {
  describe('the clock', () => {
    it('shows the prototype’s now in Atlantic time, and that it is the real time', () => {
      const words = wordsOf(render(FIRST_VISIT));

      expect(words).toContain('20 Nov 2026, 11:00 Atlantic time');
      expect(words).toContain('Real time');
    });

    it('has one form for each step forward: 1 day, 1 week and 30 days', () => {
      const forms = formsOf(render(FIRST_VISIT));
      const stepForm = (step: string): string | undefined =>
        forms.find((form) => form.includes(`name="step" value="${step}"`));

      expect(stepForm('one_day')).toMatch(/<button type="submit"[^>]*>Forward 1 day<\/button>/);
      expect(stepForm('one_week')).toMatch(/<button type="submit"[^>]*>Forward 1 week<\/button>/);
      expect(stepForm('thirty_days')).toMatch(
        /<button type="submit"[^>]*>Forward 30 days<\/button>/,
      );
    });

    it('offers no way back while the clock is on real time', () => {
      expect(wordsOf(render(FIRST_VISIT))).not.toContain('Back to real time');
    });

    it('says how far ahead a moved clock is, and offers "Back to real time" with what it does not undo', () => {
      const markup = render({
        ...FIRST_VISIT,
        clock: { now: new Date('2026-11-27T15:00:00.000Z'), secondsAhead: 7 * SECONDS_PER_DAY },
      });
      const words = wordsOf(markup);

      expect(words).toContain('27 Nov 2026, 11:00 Atlantic time');
      expect(words).toContain('7 days ahead');
      expect(
        formsOf(markup).filter((form) => />Back to real time<\/button>/.test(form)),
      ).toHaveLength(1);
      expect(words).toContain('Going back does not undo what was saved while the clock was ahead');
    });
  });

  describe('the jobs', () => {
    it('has one "Run now" form per job, each naming its own job', () => {
      const forms = formsOf(render(FIRST_VISIT));
      const runForms = forms.filter((form) => form.includes('name="jobName"'));

      expect(runForms).toHaveLength(5);
      for (const jobName of FIRST_VISIT.jobNames) {
        const form = runForms.find((candidate) => candidate.includes(`value="${jobName}"`));
        expect(form).toMatch(/<button [^>]*type="submit"[^>]*>Run now<\/button>/);
      }
      // Five buttons share one label, so each has a name of its own for a screen reader.
      expect(runForms.join('')).toContain('aria-label="Run now: Weekly email"');
      expect(runForms.join('')).toContain('aria-label="Run now: Clean-up of reply text"');
      expect(runForms.join('')).toContain('aria-label="Run now: Flag check"');
      expect(runForms.join('')).toContain('aria-label="Run now: Clean-up of closed blockers"');
      expect(runForms.join('')).toContain('aria-label="Run now: Weekly summary for Volta staff"');
    });

    it('says no job has run yet when none has', () => {
      expect(wordsOf(render(FIRST_VISIT))).toContain('No job has run yet.');
    });

    it('lists the recent runs with how each ended and the counts it returned, in words', () => {
      const words = wordsOf(render({ ...FIRST_VISIT, recentRuns: [FAILED_RUN, DIGEST_RUN] }));

      expect(words).toContain('24 Nov 2026, 09:00 Atlantic time');
      expect(words).toContain('Succeeded');
      expect(words).toContain('digests sent: 12');
      expect(words).toContain('asks sent: 4');
      expect(words).toContain('Failed');
      expect(words).toContain('Nothing counted');
      expect(words.indexOf('Failed')).toBeLessThan(words.indexOf('Succeeded'));
    });

    it('shows the counts of the job that was just run, at the top of the page', () => {
      const markup = render({
        ...FIRST_VISIT,
        notice: { kind: 'job_ran', run: DIGEST_RUN },
        recentRuns: [DIGEST_RUN],
      });
      const words = wordsOf(markup);

      expect(words).toContain('Weekly email: the run succeeded.');
      expect(words.indexOf('Weekly email: the run succeeded.')).toBeLessThan(
        words.indexOf('The clock'),
      );
      // Once in the message and once in the table.
      expect(countOf(words, 'digests sent: 12')).toBe(2);
    });

    it('announces a failed run as an error, without counts', () => {
      const markup = render({
        ...FIRST_VISIT,
        notice: { kind: 'job_ran', run: FAILED_RUN },
        recentRuns: [FAILED_RUN],
      });

      expect(markup).toMatch(/role="alert"[^>]*>.*Flag check: the run failed\./s);
    });

    it('says which job the off switch stopped', () => {
      const words = wordsOf(
        render({
          ...FIRST_VISIT,
          isNetworkEnabled: false,
          notice: { kind: 'job_skipped', jobName: 'weekly_digest' },
        }),
      );

      expect(words).toContain(
        'Weekly email was not run: the off switch is set, so nothing is sent.',
      );
      expect(words).toContain('The off switch is set (NETWORK_ENABLED=false)');
    });
  });

  describe('"Reset data"', () => {
    it('is one form with one button, beside how much the database holds', () => {
      const markup = render(FIRST_VISIT);
      const resetForms = formsOf(markup).filter((form) => />Reset data<\/button>/.test(form));
      const words = wordsOf(markup);

      expect(resetForms).toHaveLength(1);
      expect(resetForms[0]).not.toContain('<input');
      expect(words).toContain('Founders 25');
      expect(words).toContain('Companies 22');
      expect(words).toContain('Topics 28');
      expect(words).toContain('Open blockers 8');
      expect(words).toContain('Closed blockers 3');
    });

    it('says the data was reset', () => {
      const words = wordsOf(render({ ...FIRST_VISIT, notice: { kind: 'data_reset' } }));

      expect(words).toContain('The data was reset.');
    });
  });

  describe('who is signed in', () => {
    it('shows a founder’s name, role and company, and that the network is on for them', () => {
      const words = wordsOf(render(FIRST_VISIT));

      expect(words).toContain('Name Mei Tanaka');
      expect(words).toContain('Role Founder');
      expect(words).toContain('Company Brightwater AI');
      expect(words).toContain('Founders Circle On for this person');
    });

    it('says a founder off the pilot list has no network (I3)', () => {
      const words = wordsOf(
        render({
          ...FIRST_VISIT,
          signedIn: { ...FIRST_VISIT.signedIn, hasNetworkAccess: false },
        }),
      );

      expect(words).toContain('Not switched on: this founder is not on the pilot list');
    });

    it('says the network is hidden for everyone while the off switch is set, whoever is signed in', () => {
      const words = wordsOf(render({ ...FIRST_VISIT, isNetworkEnabled: false }));

      expect(words).toContain('Founders Circle Hidden for everyone: the off switch is set');
      expect(words).not.toContain('On for this person');
    });

    it('shows a member of Volta staff with no company', () => {
      const words = wordsOf(
        render({
          ...FIRST_VISIT,
          signedIn: {
            fullName: 'Odette Marsh',
            role: 'staff',
            companyName: null,
            hasNetworkAccess: true,
          },
        }),
      );

      expect(words).toContain('Role Volta staff');
      expect(words).toContain('Company None: works at Volta');
    });

    it('links to the stand-in sign-in, to come back here as someone else', () => {
      expect(render(FIRST_VISIT)).toContain('href="/sign-in?returnTo=%2Fprototype%2Fcontrols"');
    });
  });

  it('says nothing was just done on a plain visit, and announces "That did not work" as an error', () => {
    expect(render(FIRST_VISIT)).not.toContain('role="alert"');
    expect(render({ ...FIRST_VISIT, notice: { kind: 'failed' } })).toMatch(
      /role="alert"[^>]*>.*That did not work\. Please try again\./s,
    );
  });

  it('renders its own main with one title, and every control as a plain form', () => {
    const markup = render(FIRST_VISIT);

    expect(countOf(markup, '<main')).toBe(1);
    expect(countOf(markup, '<h1')).toBe(1);
    // Three steps forward, five jobs, one reset. No way back while the clock is on real time.
    expect(formsOf(markup)).toHaveLength(9);
    expect(markup).not.toContain('type="button"');
  });
});
