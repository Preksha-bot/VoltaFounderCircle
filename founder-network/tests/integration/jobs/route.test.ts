/**
 * `POST /api/jobs/[job]`, the address a scheduler calls, against a real (in-memory) database:
 * the secret it needs, the status it answers with, and what its body carries (connection C6;
 * spec 07 D7; CONTRACTS section 4).
 *
 * The route handler itself is run. Only two things are replaced: the five jobs' own work, which
 * belongs to other features (CONTRACTS section 0, rule 3), and where `route()` gets the app's
 * context from, so the handler works on this file's test database instead of the local one.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as RouteModule from '@/app-context/route';
import type { AppContext } from '@/app-context/types';
import { runAs } from '@/db/actor';
import { runWeeklyDigest } from '@/features/digest';
import { deleteExpiredHelpTexts } from '@/features/help';
import { runFlagCheck, type FlagCheckCounts } from '@/features/staff';

import { POST } from '../../../src/app/api/jobs/[job]/route';
import { createTestContext, TEST_SECRETS, type TestContext } from '../../support/context';

/** The context the route handler is given: set by `beforeEach`, read when a request arrives. */
const routeContext = vi.hoisted((): { current: AppContext | null } => ({ current: null }));

vi.mock('@/app-context/route', async (importOriginal) => {
  const original = await importOriginal<typeof RouteModule>();
  return {
    ...original,
    route: original.createRouteRunner(() => {
      if (routeContext.current === null) throw new Error('The test set no context for the route.');
      return Promise.resolve(routeContext.current);
    }),
  };
});

vi.mock('@/features/blockers', () => ({ deleteExpiredBlockers: vi.fn() }));
vi.mock('@/features/digest', () => ({ runWeeklyDigest: vi.fn() }));
vi.mock('@/features/help', () => ({ deleteExpiredHelpTexts: vi.fn() }));
vi.mock('@/features/staff', () => ({ runFlagCheck: vi.fn(), runStaffWeeklySummary: vi.fn() }));

const JOB_SECRET = TEST_SECRETS.JOB_SECRET;

const FLAG_COUNTS: FlagCheckCounts = {
  blockersFlagged: 2,
  newTopicsFlagged: 1,
  digestsMissedFlagged: 0,
  emailsSent: 1,
  emailsFailed: 0,
};

let ctx: TestContext;
let networkOffCtx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  networkOffCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
});

afterAll(async () => {
  await ctx.db.close();
});

beforeEach(async () => {
  routeContext.current = ctx;
  vi.mocked(runWeeklyDigest).mockReset();
  vi.mocked(deleteExpiredHelpTexts).mockReset();
  vi.mocked(runFlagCheck).mockReset().mockResolvedValue(FLAG_COUNTS);
  await runAs(ctx.db, { kind: 'service' }, (sql) => sql.query(`delete from network.job_runs`));
});

/** Calls the route handler as Next.js would for `POST /api/jobs/<job>`. */
function postJob(job: string, headers: Record<string, string> = {}): Promise<Response> {
  const request = new Request(`http://localhost/api/jobs/${job}`, { method: 'POST', headers });
  return POST(request, { params: Promise.resolve({ job }) });
}

function withSecret(secret: string): Record<string, string> {
  return { authorization: `Bearer ${secret}` };
}

async function countJobRuns(): Promise<number> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ run_count: number }>(
      `select count(r.id)::int as run_count from network.job_runs r`,
    ),
  );
  return rows[0]?.run_count ?? 0;
}

describe('the secret a scheduler must send (spec 07 D7)', () => {
  it('refuses a wrong secret: 403, nothing run, nothing recorded', async () => {
    const response = await postJob('flag_check', withSecret('not-the-secret'));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'job_secret_wrong' },
    });
    expect(vi.mocked(runFlagCheck)).not.toHaveBeenCalled();
    expect(await countJobRuns()).toBe(0);
  });

  it('refuses a request with no Authorization header', async () => {
    const response = await postJob('flag_check');

    expect(response.status).toBe(403);
    expect(vi.mocked(runFlagCheck)).not.toHaveBeenCalled();
  });

  it('refuses the secret sent under another scheme, or as a cookie', async () => {
    const asBasic = await postJob('flag_check', { authorization: `Basic ${JOB_SECRET}` });
    const asCookie = await postJob('flag_check', { cookie: `job_secret=${JOB_SECRET}` });

    expect(asBasic.status).toBe(403);
    expect(asCookie.status).toBe(403);
    expect(vi.mocked(runFlagCheck)).not.toHaveBeenCalled();
  });

  it('gives the same refusal for a job that does not exist, so the address says nothing without the secret', async () => {
    const known = await postJob('flag_check', withSecret('not-the-secret'));
    const unknown = await postJob('no_such_job', withSecret('not-the-secret'));

    expect(unknown.status).toBe(known.status);
    expect(await unknown.json()).toEqual(await known.json());
  });

  it('never repeats the secret in its answer', async () => {
    const refused = await postJob('flag_check', withSecret('not-the-secret'));
    const ran = await postJob('flag_check', withSecret(JOB_SECRET));

    expect(await refused.text()).not.toContain('not-the-secret');
    expect(await ran.text()).not.toContain(JOB_SECRET);
  });
});

describe('running a job for a scheduler', () => {
  it('runs the job as the service for the right secret and answers 200 with its counts', async () => {
    const response = await postJob('flag_check', withSecret(JOB_SECRET));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      kind: 'ran',
      run: { jobName: 'flag_check', status: 'succeeded', counts: FLAG_COUNTS },
    });
    expect(vi.mocked(runFlagCheck)).toHaveBeenCalledTimes(1);
    expect(await countJobRuns()).toBe(1);
  });

  it('reads the scheme of the Authorization header whatever its capitals', async () => {
    const response = await postJob('flag_check', { authorization: `bearer ${JOB_SECRET}` });

    expect(response.status).toBe(200);
  });

  it('answers 404 for a job it does not know, asked for with the right secret', async () => {
    const response = await postJob('no_such_job', withSecret(JOB_SECRET));

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'job_not_found' },
    });
    expect(await countJobRuns()).toBe(0);
  });

  it('answers 500 for a run that failed, with the run on record and nothing of the error', async () => {
    vi.mocked(runFlagCheck).mockRejectedValue(new Error('Mei Tanaka could not be emailed'));

    const response = await postJob('flag_check', withSecret(JOB_SECRET));
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(JSON.parse(body)).toMatchObject({
      ok: false,
      kind: 'ran',
      run: { jobName: 'flag_check', status: 'failed', counts: {} },
    });
    expect(body).not.toContain('Mei Tanaka');
    expect(await countJobRuns()).toBe(1);
  });

  it('answers 500 for a weekly email run in which every hand-over failed, with what it counted', async () => {
    const nobodyGotTheirEmail = {
      blockersConsidered: 2,
      blockersAsked: 1,
      asksSent: 1,
      foundersConsidered: 3,
      digestsSent: 0,
      alreadySent: 0,
      switchedOff: 0,
      nothingToSay: 0,
      failed: 3,
    };
    vi.mocked(runWeeklyDigest).mockResolvedValue(nobodyGotTheirEmail);

    const response = await postJob('weekly_digest', withSecret(JOB_SECRET));

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      ok: false,
      kind: 'ran',
      run: { jobName: 'weekly_digest', status: 'failed', counts: nobodyGotTheirEmail },
    });
    expect(await countJobRuns()).toBe(1);
  });

  it('answers 200 and "skipped" while the off switch is set, and records no run (I3)', async () => {
    routeContext.current = networkOffCtx;

    const response = await postJob('flag_check', withSecret(JOB_SECRET));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      kind: 'skipped',
      jobName: 'flag_check',
      reason: 'network_off',
    });
    expect(vi.mocked(runFlagCheck)).not.toHaveBeenCalled();
    expect(await countJobRuns()).toBe(0);
  });
});
