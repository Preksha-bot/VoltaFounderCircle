/**
 * PROTOTYPE ONLY. The controls page's use cases and Server Actions, against a real (in-memory)
 * database, the real movable clock and the real seed (ASSUMPTIONS J5, H8, J2; connection C6).
 *
 * The jobs feature is replaced (CONTRACTS, section 0, rule 3): the page only hands a job's name
 * to `runJob` and shows the report that comes back. So is the one pure function of the matching
 * feature the seed uses. For the actions, the app's composition is replaced by a test context, so
 * each runs its whole path (who is asking, the access rule, the Zod schema, the service) without
 * Next.js or a cookie.
 *
 * The last group gives each test a database of its own, with a topic renamed and another merged
 * by Volta staff (Laura 20 Nov, L5): "Reset data" must undo those too (J2).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AppContextModule from '@/app-context';
import { createAdjustableClock, type AdjustableClock } from '@/app-context/adjustable-clock';
import type { JobRun, JobRunReport } from '@/features/jobs';
import {
  moveClockForwardFromForm,
  resetPrototypeDataFromForm,
  returnClockToRealTimeFromForm,
  runJobNowFromForm,
} from '@/prototype/controls/actions';
import {
  getControlsPage,
  moveClockForward,
  resetPrototypeData,
  returnClockToRealTime,
  runJobNow,
} from '@/prototype/controls/service';
import type { ControlsQuery } from '@/prototype/controls/types';
import { countPrototypeData, ensureSeeded } from '@/prototype/seed';
import { seedId } from '@/prototype/seed/ids';
import { OFF_PILOT_FOUNDER_ID } from '@/prototype/seed/plan';

import {
  createTestContext,
  personContext,
  redirectTargetOf,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import { asServiceInTest } from '../../support/database';
import { insertTopic, mergeTopic, renameTopic } from '../../support/factories';

const RUN_ID = '6f1c2b7a-3f0e-4c57-9d8e-5a3f6d1c2b7a';
const SECONDS_PER_DAY = 86_400;
const NOTHING_DONE: ControlsQuery = { done: null, runId: null, jobName: null };

/** What the mocked composition and the mocked jobs feature hand out. Set per test. */
const harness = vi.hoisted(() => ({
  ctx: null as unknown,
  clock: null as unknown,
  runJob: vi.fn(),
  listRecentJobRuns: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('@/app-context', async (importOriginal) => ({
  ...(await importOriginal<typeof AppContextModule>()),
  getAppContext: () => Promise.resolve(harness.ctx),
  getPrototypeStandins: () => Promise.resolve({ clock: harness.clock }),
}));
vi.mock('@/features/jobs', () => ({
  JOB_NAMES: [
    'weekly_digest',
    'reply_text_cleanup',
    'flag_check',
    'blocker_cleanup',
    'staff_weekly_summary',
  ],
  runJob: harness.runJob,
  listRecentJobRuns: harness.listRecentJobRuns,
}));
vi.mock('@/features/matching', () => ({ isoWeekOf: () => '2026-W46' }));
vi.mock('next/cache', () => ({ revalidatePath: harness.revalidatePath }));

function formWith(name: string, value: string): FormData {
  const formData = new FormData();
  formData.set(name, value);
  return formData;
}

function succeededRun(jobName: JobRun['jobName'], counts: JobRun['counts']): JobRun {
  return {
    runId: RUN_ID,
    jobName,
    startedAt: new Date(TEST_NOW),
    finishedAt: new Date(TEST_NOW),
    status: 'succeeded',
    counts,
  };
}

describe('the controls page', () => {
  let ctx: TestContext;
  /** The movable clock over the test's own fixed clock, as the app builds it over the real one. */
  let clock: AdjustableClock;

  const personId = (datasetId: string): string => seedId('person', datasetId);
  /** The context a request has: the movable clock is the clock every service reads. */
  const asPersonOnMovedClock = async (datasetId: string) =>
    personContext({ ...ctx, clock }, personId(datasetId));

  async function savedOffsetSeconds(): Promise<number> {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ offset_seconds: string }>(
        `select c.offset_seconds::text as offset_seconds from prototype.clock c`,
      ),
    );
    return Number(rows[0]?.offset_seconds);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await ensureSeeded(ctx);
    clock = await createAdjustableClock(ctx.db, ctx.clock);
  });
  afterAll(() => ctx.db.close());

  beforeEach(async () => {
    await clock.setOffsetSeconds(0);
    ctx.connections.session.signOut();
    harness.ctx = { ...ctx, clock };
    harness.clock = clock;
    harness.runJob.mockReset();
    harness.listRecentJobRuns.mockReset().mockResolvedValue([]);
    harness.revalidatePath.mockReset();
  });

  describe('the clock', () => {
    it('shows the prototype’s now, which is the real time until the clock is moved', async () => {
      const view = await getControlsPage(await asPersonOnMovedClock('F01'), clock, NOTHING_DONE);

      expect(view.clock).toEqual({ now: new Date(TEST_NOW), secondsAhead: 0 });
    });

    it('moves forward 1 day, 1 week and 30 days, each on top of the last', async () => {
      const personCtx = await asPersonOnMovedClock('F01');

      const afterDay = await moveClockForward(personCtx, clock, { step: 'one_day' });
      expect(afterDay).toEqual({
        ok: true,
        value: { now: new Date('2026-11-21T15:00:00.000Z'), secondsAhead: SECONDS_PER_DAY },
      });

      await moveClockForward(personCtx, clock, { step: 'one_week' });
      const afterMonth = await moveClockForward(personCtx, clock, { step: 'thirty_days' });

      expect(afterMonth).toEqual({
        ok: true,
        value: { now: new Date('2026-12-28T15:00:00.000Z'), secondsAhead: 38 * SECONDS_PER_DAY },
      });
      const view = await getControlsPage(personCtx, clock, NOTHING_DONE);
      expect(view.clock.now).toEqual(new Date('2026-12-28T15:00:00.000Z'));
    });

    it('keeps the moved clock across a restart', async () => {
      await moveClockForward(await asPersonOnMovedClock('F01'), clock, { step: 'one_week' });

      const afterRestart = await createAdjustableClock(ctx.db, ctx.clock);

      expect(await savedOffsetSeconds()).toBe(7 * SECONDS_PER_DAY);
      expect(afterRestart.now()).toEqual(new Date('2026-11-27T15:00:00.000Z'));
    });

    it('goes back to real time, and a second press changes nothing', async () => {
      const personCtx = await asPersonOnMovedClock('F01');
      await moveClockForward(personCtx, clock, { step: 'thirty_days' });

      const first = await returnClockToRealTime(personCtx, clock);
      const second = await returnClockToRealTime(personCtx, clock);

      expect(first).toEqual({ ok: true, value: { now: new Date(TEST_NOW), secondsAhead: 0 } });
      expect(second).toEqual(first);
      expect(await savedOffsetSeconds()).toBe(0);
    });
  });

  describe('the jobs', () => {
    it('lists the five jobs and their recent runs, as the jobs feature gives them', async () => {
      const run = succeededRun('flag_check', { flagsSent: 2 });
      harness.listRecentJobRuns.mockResolvedValue([run]);

      const view = await getControlsPage(await asPersonOnMovedClock('F01'), clock, NOTHING_DONE);

      expect(view.jobNames).toEqual([
        'weekly_digest',
        'reply_text_cleanup',
        'flag_check',
        'blocker_cleanup',
        'staff_weekly_summary',
      ]);
      expect(view.recentRuns).toEqual([run]);
      expect(harness.listRecentJobRuns).toHaveBeenCalledWith(expect.anything(), { limit: 10 });
    });

    it('runs a job through the jobs feature and hands back the report with its counts', async () => {
      const report: JobRunReport = {
        kind: 'ran',
        run: succeededRun('weekly_digest', { emailsSent: 3, asksRecorded: 2 }),
      };
      harness.runJob.mockResolvedValue(report);
      const personCtx = await asPersonOnMovedClock('F01');

      const result = await runJobNow(personCtx, { jobName: 'weekly_digest' });

      expect(result).toEqual({ ok: true, value: report });
      expect(harness.runJob).toHaveBeenCalledExactlyOnceWith(personCtx, {
        jobName: 'weekly_digest',
      });
    });

    it('shows the counts of the run the address names', async () => {
      const run = succeededRun('weekly_digest', { emailsSent: 3 });
      harness.listRecentJobRuns.mockResolvedValue([run]);

      const view = await getControlsPage(await asPersonOnMovedClock('F01'), clock, {
        done: 'job_ran',
        runId: RUN_ID,
        jobName: null,
      });

      expect(view.notice).toEqual({ kind: 'job_ran', run });
    });

    it('says nothing about a run or a job the address made up', async () => {
      const personCtx = await asPersonOnMovedClock('F01');

      const unknownRun = await getControlsPage(personCtx, clock, {
        done: 'job_ran',
        runId: RUN_ID,
        jobName: null,
      });
      const unknownJob = await getControlsPage(personCtx, clock, {
        done: 'job_skipped',
        runId: null,
        jobName: 'delete_everything',
      });

      expect(unknownRun.notice).toEqual({ kind: 'none' });
      expect(unknownJob.notice).toEqual({ kind: 'none' });
    });

    it('says the off switch is set, and which job it stopped', async () => {
      const offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
      const personCtx = await personContext({ ...offCtx, clock }, personId('F01'));

      const view = await getControlsPage(personCtx, clock, {
        done: 'job_skipped',
        runId: null,
        jobName: 'flag_check',
      });

      expect(view.isNetworkEnabled).toBe(false);
      expect(view.notice).toEqual({ kind: 'job_skipped', jobName: 'flag_check' });
    });
  });

  describe('who is signed in', () => {
    it('shows a founder with their company and that the network is on for them', async () => {
      const view = await getControlsPage(await asPersonOnMovedClock('F01'), clock, NOTHING_DONE);

      expect(view.signedIn).toEqual({
        fullName: expect.any(String),
        role: 'founder',
        companyName: 'Plinthly',
        hasNetworkAccess: true,
      });
    });

    it('shows the founder who is not on the pilot list as having no network', async () => {
      const view = await getControlsPage(
        await asPersonOnMovedClock(OFF_PILOT_FOUNDER_ID),
        clock,
        NOTHING_DONE,
      );

      expect(view.signedIn).toMatchObject({ role: 'founder', hasNetworkAccess: false });
    });

    it('shows the staff member with no company', async () => {
      const view = await getControlsPage(
        await asPersonOnMovedClock('volta-staff'),
        clock,
        NOTHING_DONE,
      );

      expect(view.signedIn).toMatchObject({ role: 'staff', companyName: null });
    });
  });

  describe('"Reset data"', () => {
    it('removes what was added since the seed, puts the seed back and leaves the clock alone', async () => {
      const personCtx = await asPersonOnMovedClock('F01');
      const before = (await getControlsPage(personCtx, clock, NOTHING_DONE)).dataCounts;
      await moveClockForward(personCtx, clock, { step: 'one_week' });
      await asServiceInTest(ctx.db, async (sql) => {
        await sql.query(`delete from network.pilot_list where person_id = $1`, [personId('F02')]);
        await sql.query(
          `insert into prototype.outbox (to_address, from_address, subject, text_body, kind)
           values ('someone@made-up.example', 'network@made-up.example', 'S', 'B', 'staff_flag')`,
        );
      });

      const result = await resetPrototypeData(personCtx);

      expect(result).toEqual({ ok: true, value: before });
      const outbox = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ id: string }>(`select o.id from prototype.outbox o`),
      );
      expect(outbox).toEqual([]);
      expect(await savedOffsetSeconds()).toBe(7 * SECONDS_PER_DAY);
    });

    it('counts the new history back from the moved clock', async () => {
      const personCtx = await asPersonOnMovedClock('F01');
      await moveClockForward(personCtx, clock, { step: 'thirty_days' });

      await resetPrototypeData(personCtx);

      const rows = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ newest_post: Date }>(
          `select max(b.posted_at) as newest_post from network.blockers b`,
        ),
      );
      // The newest seeded blocker is 2 days old on the prototype's clock: 28 days after TEST_NOW.
      expect(rows[0]?.newest_post).toEqual(new Date('2026-12-18T15:00:00.000Z'));
    });

    it('keeps whoever pressed it signed in: the seed gives every person the same id again', async () => {
      const personCtx = await asPersonOnMovedClock('F14');

      await resetPrototypeData(personCtx);

      const again = await asPersonOnMovedClock('F14');
      expect(again.person).toEqual(personCtx.person);
    });
  });

  describe('the Server Actions', () => {
    it('refuse every control when nobody is signed in, and change nothing', async () => {
      expect(await redirectTargetOf(moveClockForwardFromForm(formWith('step', 'one_day')))).toBe(
        '/prototype/controls?done=failed',
      );
      expect(await redirectTargetOf(returnClockToRealTimeFromForm())).toBe(
        '/prototype/controls?done=failed',
      );
      expect(await redirectTargetOf(runJobNowFromForm(formWith('jobName', 'flag_check')))).toBe(
        '/prototype/controls?done=failed',
      );
      expect(await redirectTargetOf(resetPrototypeDataFromForm())).toBe(
        '/prototype/controls?done=failed',
      );

      expect(clock.offsetSeconds()).toBe(0);
      expect(harness.runJob).not.toHaveBeenCalled();
    });

    it('move the clock for any signed-in person: a founder off the pilot list, with the off switch set', async () => {
      const offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
      offCtx.connections.session.signIn(personId(OFF_PILOT_FOUNDER_ID));
      harness.ctx = { ...offCtx, clock };

      expect(await redirectTargetOf(moveClockForwardFromForm(formWith('step', 'one_week')))).toBe(
        '/prototype/controls?done=clock_moved',
      );
      expect(clock.offsetSeconds()).toBe(7 * SECONDS_PER_DAY);

      expect(await redirectTargetOf(returnClockToRealTimeFromForm())).toBe(
        '/prototype/controls?done=clock_reset',
      );
      expect(clock.offsetSeconds()).toBe(0);
    });

    it('have every page fetched again after each control, not the controls page alone', async () => {
      ctx.connections.session.signIn(personId('F01'));
      harness.runJob.mockResolvedValue({
        kind: 'ran',
        run: succeededRun('flag_check', { emailsSent: 1 }),
      });
      const controls: (() => Promise<void>)[] = [
        () => moveClockForwardFromForm(formWith('step', 'one_day')),
        () => returnClockToRealTimeFromForm(),
        () => runJobNowFromForm(formWith('jobName', 'flag_check')),
        () => resetPrototypeDataFromForm(),
      ];

      for (const press of controls) {
        harness.revalidatePath.mockReset();
        await redirectTargetOf(press());
        // The root layout: a board opened before "Reset data" must not be shown from memory.
        expect(harness.revalidatePath).toHaveBeenCalledExactlyOnceWith('/', 'layout');
      }
    });

    it('refuse a step that is not one of the three', async () => {
      ctx.connections.session.signIn(personId('volta-coach'));

      expect(await redirectTargetOf(moveClockForwardFromForm(formWith('step', '-86400')))).toBe(
        '/prototype/controls?done=failed',
      );
      expect(clock.offsetSeconds()).toBe(0);
    });

    it('run a job and send the page to that run', async () => {
      ctx.connections.session.signIn(personId('volta-staff'));
      harness.runJob.mockResolvedValue({
        kind: 'ran',
        run: succeededRun('reply_text_cleanup', { replyTextsDeleted: 1 }),
      });

      const target = await redirectTargetOf(
        runJobNowFromForm(formWith('jobName', 'reply_text_cleanup')),
      );

      expect(target).toBe(`/prototype/controls?done=job_ran&run=${RUN_ID}`);
      expect(harness.runJob).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        jobName: 'reply_text_cleanup',
      });
    });

    it('say which job the off switch stopped', async () => {
      ctx.connections.session.signIn(personId('F01'));
      harness.runJob.mockResolvedValue({
        kind: 'skipped',
        jobName: 'weekly_digest',
        reason: 'network_off',
      });

      expect(await redirectTargetOf(runJobNowFromForm(formWith('jobName', 'weekly_digest')))).toBe(
        '/prototype/controls?done=job_skipped&job=weekly_digest',
      );
    });

    it('refuse a job name that is not one of the five, without calling the jobs feature', async () => {
      ctx.connections.session.signIn(personId('F01'));

      expect(await redirectTargetOf(runJobNowFromForm(formWith('jobName', 'drop_tables')))).toBe(
        '/prototype/controls?done=failed',
      );
      expect(harness.runJob).not.toHaveBeenCalled();
    });

    it('reset the data for a signed-in person', async () => {
      ctx.connections.session.signIn(personId('F01'));
      await asServiceInTest(ctx.db, (sql) =>
        sql.query(`delete from network.pilot_list where person_id = $1`, [personId('F02')]),
      );

      expect(await redirectTargetOf(resetPrototypeDataFromForm())).toBe(
        '/prototype/controls?done=data_reset',
      );

      const rows = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ person_id: string }>(
          `select p.person_id from network.pilot_list p where p.person_id = $1`,
          [personId('F02')],
        ),
      );
      expect(rows).toHaveLength(1);
    });
  });
});

describe('"Reset data" after Volta staff renamed and merged a topic (Laura 20 Nov, L5; J2)', () => {
  let ctx: TestContext;
  let clock: AdjustableClock;

  const personId = (datasetId: string): string => seedId('person', datasetId);

  beforeEach(async () => {
    ctx = await createTestContext();
    await ensureSeeded(ctx);
    clock = await createAdjustableClock(ctx.db, ctx.clock);
    const { person } = await personContext(ctx, personId('volta-staff'));
    const staff = {
      id: person.personId,
      fullName: person.fullName,
      email: person.email,
      role: person.role,
      companyId: null,
    };
    for (const id of ['pricing-for-schools', 'pricing-for-clinics']) {
      await insertTopic(ctx, { id, broadName: 'Sales and customers', specificName: id });
    }
    await renameTopic(ctx, staff, 'pricing-for-schools', {
      broadName: 'Sales and customers',
      specificName: 'Pricing for school boards',
    });
    await mergeTopic(ctx, staff, 'pricing-for-clinics', 'large-customer-pricing');

    ctx.connections.session.signOut();
    harness.ctx = { ...ctx, clock };
    harness.clock = clock;
    harness.listRecentJobRuns.mockReset().mockResolvedValue([]);
    harness.revalidatePath.mockReset();
  });
  afterEach(() => ctx.db.close());

  it('resets all the same: the two topics and the record of the changes are gone with the rest', async () => {
    const fresh = await createTestContext();
    await ensureSeeded(fresh);
    const startingPoint = await countPrototypeData(fresh);
    await fresh.db.close();
    const personCtx = await personContext({ ...ctx, clock }, personId('F01'));

    const result = await resetPrototypeData(personCtx);

    expect(result).toEqual({ ok: true, value: startingPoint });
    const left = await asServiceInTest(ctx.db, async (sql) => ({
      changes: await sql.query<{ id: string }>(`select c.id from network.topic_changes c`),
      topics: await sql.query<{ id: string }>(
        `select t.id from network.topics t where t.id like 'pricing-for-%' or not t.is_active`,
      ),
    }));
    expect(left).toEqual({ changes: [], topics: [] });
  });

  it('sends the page to the line that says the data was reset', async () => {
    ctx.connections.session.signIn(personId('F01'));

    expect(await redirectTargetOf(resetPrototypeDataFromForm())).toBe(
      '/prototype/controls?done=data_reset',
    );
  });
});
