/**
 * The jobs feature against a real (in-memory) database: the registry and runner, the record of
 * every run, the off switch, the daily clean-up's 30 days, and the secret a scheduler must send
 * (connection C6; spec 07 A4, D6, D7; spec 08 P2, P15; ASSUMPTIONS I3).
 *
 * The five jobs' own work belongs to other features, which are replaced here
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3). The stand-in for the help feature's
 * clean-up makes the ONE database call that function's contract names
 * (`network.delete_expired_help_texts`, with the context's clock), so the tests below run the
 * job runner and the database's own deletion rule together. The clean-up of closed blockers
 * (11 Dec; ASSUMPTIONS B19) is run for real, with every feature real, in
 * `tests/integration/journey/take-down-and-keeping.test.ts`, and the weekly summary for Volta
 * staff (11 Dec; I7) in `tests/integration/staff/weekly-summary.test.ts`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppContext } from '@/app-context/types';
import { runAs } from '@/db/actor';
import { deleteExpiredBlockers } from '@/features/blockers';
import { runWeeklyDigest, type WeeklyDigestCounts } from '@/features/digest';
import { deleteExpiredHelpTexts, type HelpTextCleanupCounts } from '@/features/help';
import {
  JOB_NAMES,
  listRecentJobRuns,
  runJob,
  runJobFromScheduler,
  type JobName,
} from '@/features/jobs';
import {
  runFlagCheck,
  runStaffWeeklySummary,
  type FlagCheckCounts,
  type StaffWeeklySummaryCounts,
} from '@/features/staff';
import { addDays } from '@/lib/clock';
import type { LogFields, Logger } from '@/lib/logger';

import { createTestContext, TEST_NOW, TEST_SECRETS, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCompanyWithFounder,
  insertStartingTopics,
  offerCall,
  postBlocker,
  sendReply,
  type TestPerson,
} from '../../support/factories';

vi.mock('@/features/blockers', () => ({ deleteExpiredBlockers: vi.fn() }));
vi.mock('@/features/digest', () => ({ runWeeklyDigest: vi.fn() }));
vi.mock('@/features/help', () => ({ deleteExpiredHelpTexts: vi.fn() }));
vi.mock('@/features/staff', () => ({ runFlagCheck: vi.fn(), runStaffWeeklySummary: vi.fn() }));

const DIGEST_COUNTS: WeeklyDigestCounts = {
  blockersConsidered: 4,
  blockersAsked: 2,
  asksSent: 3,
  foundersConsidered: 5,
  digestsSent: 2,
  alreadySent: 0,
  switchedOff: 1,
  nothingToSay: 2,
  failed: 0,
};

const FLAG_COUNTS: FlagCheckCounts = {
  blockersFlagged: 1,
  newTopicsFlagged: 0,
  digestsMissedFlagged: 0,
  emailsSent: 1,
  emailsFailed: 0,
};

const SUMMARY_COUNTS: StaffWeeklySummaryCounts = {
  summariesSent: 1,
  blockersOpenTooLong: 3,
  newTopicsWaiting: 1,
  emailsSent: 1,
  emailsFailed: 0,
};

const ONE_SECOND_IN_DAYS = 1 / (24 * 60 * 60);

interface LoggedLine {
  readonly level: 'info' | 'error';
  readonly event: string;
  readonly fields: LogFields;
}

function recordingLogger(lines: LoggedLine[]): Logger {
  return {
    info: (event, fields = {}) => void lines.push({ level: 'info', event, fields }),
    warn: () => undefined,
    error: (event, fields = {}) => void lines.push({ level: 'error', event, fields }),
  };
}

/** The help feature's clean-up, as its contract describes it: one call to the database. */
function cleanUpInTheDatabase(ctx: AppContext): Promise<HelpTextCleanupCounts> {
  return runAs(ctx.db, { kind: 'service' }, async (sql) => {
    const rows = await sql.query<{
      deleted: { reply_texts_deleted: number; call_offer_details_deleted: number };
    }>(`select network.delete_expired_help_texts($1::timestamptz, 30) as deleted`, [
      ctx.clock.now().toISOString(),
    ]);
    const [row] = rows;
    if (row === undefined) throw new Error('The clean-up returned no row.');
    return {
      replyTextsDeleted: row.deleted.reply_texts_deleted,
      callOfferDetailsDeleted: row.deleted.call_offer_details_deleted,
    };
  });
}

interface JobRunRow {
  job_name: string;
  status: string;
  started_at: Date;
  finished_at: Date | null;
  counts: Record<string, unknown>;
}

function readJobRuns(ctx: AppContext): Promise<JobRunRow[]> {
  return runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<JobRunRow>(
      `select r.job_name, r.status, r.started_at, r.finished_at, r.counts
       from network.job_runs r
       order by r.created_at, r.id`,
    ),
  );
}

async function countOf(ctx: AppContext, countStatement: string, id: string): Promise<number> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ count: number }>(countStatement, [id]),
  );
  return rows[0]?.count ?? 0;
}

function replyTextCount(ctx: AppContext, replyId: string): Promise<number> {
  return countOf(
    ctx,
    `select count(*)::int as count from network.reply_texts t where t.reply_id = $1`,
    replyId,
  );
}

function callOfferDetailsCount(ctx: AppContext, callOfferId: string): Promise<number> {
  return countOf(
    ctx,
    `select count(*)::int as count from network.call_offer_details d where d.call_offer_id = $1`,
    callOfferId,
  );
}

let ctx: TestContext;
let offCtx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
  await insertStartingTopics(ctx);
});

afterAll(async () => {
  await ctx.db.close();
});

beforeEach(async () => {
  ctx.clock.set(TEST_NOW);
  offCtx.clock.set(TEST_NOW);
  vi.mocked(runWeeklyDigest).mockReset().mockResolvedValue(DIGEST_COUNTS);
  vi.mocked(runFlagCheck).mockReset().mockResolvedValue(FLAG_COUNTS);
  vi.mocked(runStaffWeeklySummary).mockReset().mockResolvedValue(SUMMARY_COUNTS);
  vi.mocked(deleteExpiredHelpTexts).mockReset().mockImplementation(cleanUpInTheDatabase);
  vi.mocked(deleteExpiredBlockers).mockReset().mockResolvedValue({ blockersDeleted: 2 });
  await runAs(ctx.db, { kind: 'service' }, (sql) => sql.query(`delete from network.job_runs`));
});

describe('the job registry', () => {
  it('knows exactly the five jobs', () => {
    expect([...JOB_NAMES].sort()).toEqual([
      'blocker_cleanup',
      'flag_check',
      'reply_text_cleanup',
      'staff_weekly_summary',
      'weekly_digest',
    ]);
  });

  it('records a run of the weekly summary for Volta staff, with what it counted (I7)', async () => {
    const report = await runJob(ctx, { jobName: 'staff_weekly_summary' });

    expect(report).toMatchObject({
      kind: 'ran',
      run: { jobName: 'staff_weekly_summary', status: 'succeeded', counts: SUMMARY_COUNTS },
    });
    expect(await readJobRuns(ctx)).toMatchObject([
      { job_name: 'staff_weekly_summary', status: 'succeeded', counts: SUMMARY_COUNTS },
    ]);
    expect(await listRecentJobRuns(ctx, { limit: 5 })).toMatchObject([
      { jobName: 'staff_weekly_summary', status: 'succeeded' },
    ]);
  });

  it.each([
    ['weekly_digest', runWeeklyDigest],
    ['reply_text_cleanup', deleteExpiredHelpTexts],
    ['flag_check', runFlagCheck],
    ['blocker_cleanup', deleteExpiredBlockers],
    ['staff_weekly_summary', runStaffWeeklySummary],
  ] as const)('runs %s through the feature that owns its tables', async (jobName, work) => {
    await runJob(ctx, { jobName });

    expect(vi.mocked(work)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(work)).toHaveBeenCalledWith(ctx);
  });

  it('refuses a job name it does not know, and records nothing', async () => {
    const madeUpName = 'drop_everything' as JobName;

    await expect(runJob(ctx, { jobName: madeUpName })).rejects.toThrow();
    expect(await readJobRuns(ctx)).toEqual([]);
  });
});

describe('recording a run', () => {
  it('records a run that succeeded, with its start, its finish and what it counted', async () => {
    vi.mocked(runWeeklyDigest).mockImplementation((appCtx) => {
      // The job takes five minutes by the clock the runner reads.
      ctx.clock.advance(5 / (24 * 60));
      void appCtx;
      return Promise.resolve(DIGEST_COUNTS);
    });

    const report = await runJob(ctx, { jobName: 'weekly_digest' });

    expect(report.kind).toBe('ran');
    if (report.kind !== 'ran') return;
    expect(report.run).toMatchObject({
      jobName: 'weekly_digest',
      status: 'succeeded',
      startedAt: new Date(TEST_NOW),
      finishedAt: new Date('2026-11-20T15:05:00.000Z'),
      counts: DIGEST_COUNTS,
    });
    expect(await readJobRuns(ctx)).toEqual([
      {
        job_name: 'weekly_digest',
        status: 'succeeded',
        started_at: new Date(TEST_NOW),
        finished_at: new Date('2026-11-20T15:05:00.000Z'),
        counts: DIGEST_COUNTS,
      },
    ]);
  });

  it('writes the row as "running" before the job starts, so a run that dies leaves a trace', async () => {
    const seenWhileRunning: JobRunRow[][] = [];
    vi.mocked(runFlagCheck).mockImplementation(async (appCtx) => {
      seenWhileRunning.push(await readJobRuns(appCtx));
      return FLAG_COUNTS;
    });

    await runJob(ctx, { jobName: 'flag_check' });

    expect(seenWhileRunning).toEqual([
      [
        {
          job_name: 'flag_check',
          status: 'running',
          started_at: new Date(TEST_NOW),
          finished_at: null,
          counts: {},
        },
      ],
    ]);
  });

  it('keeps numbers only: text a job returned by mistake is never stored', async () => {
    const withText = { ...FLAG_COUNTS, headline: 'Mei Tanaka cannot make payroll' };
    vi.mocked(runFlagCheck).mockResolvedValue(withText);

    const report = await runJob(ctx, { jobName: 'flag_check' });

    expect(report.kind === 'ran' && report.run.counts).toEqual(FLAG_COUNTS);
    expect(JSON.stringify(await readJobRuns(ctx))).not.toContain('payroll');
  });

  it('records a run that threw as failed, does not rethrow, and logs the kind of error, never its message', async () => {
    const lines: LoggedLine[] = [];
    const loggedCtx: AppContext = { ...ctx, logger: recordingLogger(lines) };
    vi.mocked(runWeeklyDigest).mockRejectedValue(
      new TypeError('Mei Tanaka wrote: we cannot make payroll'),
    );

    const report = await runJob(loggedCtx, { jobName: 'weekly_digest' });

    expect(report.kind === 'ran' && report.run).toMatchObject({ status: 'failed', counts: {} });
    expect(await readJobRuns(ctx)).toMatchObject([
      { job_name: 'weekly_digest', status: 'failed', counts: {} },
    ]);
    const failure = lines.find((line) => line.event === 'job.failed');
    expect(failure).toMatchObject({
      level: 'error',
      fields: { jobName: 'weekly_digest', cause: 'threw', errorKind: 'TypeError' },
    });
    expect(failure?.fields).toMatchObject({ databaseRule: undefined, sqlState: undefined });
    expect(JSON.stringify(lines)).not.toContain('payroll');
    expect(JSON.stringify(lines)).not.toContain('Mei');
  });

  it('logs which database rule a failed job broke, and Postgres’s error code, which say more than "Error"', async () => {
    const lines: LoggedLine[] = [];
    const loggedCtx: AppContext = { ...ctx, logger: recordingLogger(lines) };
    vi.mocked(runFlagCheck).mockRejectedValue(
      Object.assign(new Error('permission denied for table blockers, asked by mei@example.test'), {
        code: '42501',
      }),
    );
    vi.mocked(deleteExpiredBlockers).mockRejectedValue(
      Object.assign(new Error('blocker_is_locked'), { code: 'P0001' }),
    );

    await runJob(loggedCtx, { jobName: 'flag_check' });
    await runJob(loggedCtx, { jobName: 'blocker_cleanup' });

    expect(lines.filter((line) => line.event === 'job.failed')).toMatchObject([
      { fields: { jobName: 'flag_check', errorKind: 'Error', sqlState: '42501' } },
      {
        fields: {
          jobName: 'blocker_cleanup',
          errorKind: 'Error',
          sqlState: 'P0001',
          databaseRule: 'blocker_is_locked',
        },
      },
    ]);
    expect(JSON.stringify(lines)).not.toContain('mei@');
    expect(JSON.stringify(lines)).not.toContain('permission denied');
  });

  it('records a weekly email run in which every hand-over failed as failed, and keeps its counts', async () => {
    const lines: LoggedLine[] = [];
    const loggedCtx: AppContext = { ...ctx, logger: recordingLogger(lines) };
    const nobodyGotTheirEmail = { ...DIGEST_COUNTS, digestsSent: 0, failed: 5 };
    vi.mocked(runWeeklyDigest).mockResolvedValue(nobodyGotTheirEmail);

    const report = await runJob(loggedCtx, { jobName: 'weekly_digest' });

    expect(report).toMatchObject({
      kind: 'ran',
      run: { jobName: 'weekly_digest', status: 'failed', counts: nobodyGotTheirEmail },
    });
    // The flag check looks for a run that SUCCEEDED this week: this one must not be it.
    expect(await readJobRuns(ctx)).toMatchObject([
      { job_name: 'weekly_digest', status: 'failed', counts: nobodyGotTheirEmail },
    ]);
    expect(lines.find((line) => line.event === 'job.failed')).toMatchObject({
      level: 'error',
      fields: { jobName: 'weekly_digest', cause: 'counts' },
    });
  });

  it('keeps a weekly email run as succeeded when some hand-overs failed and some emails went out', async () => {
    const someFailed = { ...DIGEST_COUNTS, digestsSent: 2, failed: 3 };
    vi.mocked(runWeeklyDigest).mockResolvedValue(someFailed);

    const report = await runJob(ctx, { jobName: 'weekly_digest' });

    expect(report).toMatchObject({ kind: 'ran', run: { status: 'succeeded', counts: someFailed } });
    expect(await readJobRuns(ctx)).toMatchObject([{ status: 'succeeded', counts: someFailed }]);
  });

  it('keeps a weekly email run with nobody to write to as succeeded: nothing failed', async () => {
    const quietWeek = { ...DIGEST_COUNTS, digestsSent: 0, failed: 0 };
    vi.mocked(runWeeklyDigest).mockResolvedValue(quietWeek);

    const report = await runJob(ctx, { jobName: 'weekly_digest' });

    expect(report).toMatchObject({ kind: 'ran', run: { status: 'succeeded', counts: quietWeek } });
  });

  it('judges only the weekly email by its counts: another job that counted failures has still run', async () => {
    vi.mocked(runFlagCheck).mockResolvedValue({ ...FLAG_COUNTS, emailsSent: 0, emailsFailed: 2 });

    const report = await runJob(ctx, { jobName: 'flag_check' });

    expect(report).toMatchObject({ kind: 'ran', run: { status: 'succeeded' } });
  });

  it('still reports a job that did its work when the result cannot be written on its row, and logs that', async () => {
    const lines: LoggedLine[] = [];
    const loggedCtx: AppContext = { ...ctx, logger: recordingLogger(lines) };
    vi.mocked(runFlagCheck).mockImplementation(async (appCtx) => {
      // The run's row goes missing while the job works, so the result has no row to go on.
      await runAs(appCtx.db, { kind: 'service' }, (sql) =>
        sql.query(`delete from network.job_runs`),
      );
      return FLAG_COUNTS;
    });

    const report = await runJob(loggedCtx, { jobName: 'flag_check' });

    expect(report).toMatchObject({
      kind: 'ran',
      run: {
        jobName: 'flag_check',
        status: 'succeeded',
        counts: FLAG_COUNTS,
        finishedAt: new Date(TEST_NOW),
      },
    });
    const notRecorded = lines.find((line) => line.event === 'job.result_not_recorded');
    expect(notRecorded).toMatchObject({
      level: 'error',
      fields: { jobName: 'flag_check', status: 'succeeded', errorKind: 'Error' },
    });
    expect(notRecorded?.fields.runId).toBe(report.kind === 'ran' ? report.run.runId : null);
  });

  it('records a second run as a second row', async () => {
    await runJob(ctx, { jobName: 'flag_check' });
    await runJob(ctx, { jobName: 'flag_check' });

    expect(await readJobRuns(ctx)).toHaveLength(2);
  });
});

describe('the off switch (I3)', () => {
  it.each(['weekly_digest', 'flag_check', 'staff_weekly_summary'] as const)(
    'skips %s while the off switch is set, and writes no row',
    async (jobName) => {
      const report = await runJob(offCtx, { jobName });

      expect(report).toEqual({ kind: 'skipped', jobName, reason: 'network_off' });
      expect(vi.mocked(runWeeklyDigest)).not.toHaveBeenCalled();
      expect(vi.mocked(runFlagCheck)).not.toHaveBeenCalled();
      expect(vi.mocked(runStaffWeeklySummary)).not.toHaveBeenCalled();
      expect(await readJobRuns(ctx)).toEqual([]);
    },
  );

  it('still runs the clean-up while the off switch is set: the deletion promise does not depend on it', async () => {
    const report = await runJob(offCtx, { jobName: 'reply_text_cleanup' });

    expect(report.kind === 'ran' && report.run.status).toBe('succeeded');
    expect(vi.mocked(deleteExpiredHelpTexts)).toHaveBeenCalledTimes(1);
  });

  it('still runs the clean-up of closed blockers while the off switch is set, and records its count (B19)', async () => {
    const report = await runJob(offCtx, { jobName: 'blocker_cleanup' });

    expect(report).toMatchObject({
      kind: 'ran',
      run: { jobName: 'blocker_cleanup', status: 'succeeded', counts: { blockersDeleted: 2 } },
    });
    expect(vi.mocked(deleteExpiredBlockers)).toHaveBeenCalledTimes(1);
    expect(await readJobRuns(ctx)).toMatchObject([
      { job_name: 'blocker_cleanup', status: 'succeeded', counts: { blockersDeleted: 2 } },
    ]);
  });
});

describe('the daily clean-up (spec 08 P2, P15)', () => {
  interface ClosedBlockerWithHelp {
    readonly asker: TestPerson;
    readonly helper: TestPerson;
    readonly blockerId: string;
    readonly replyId: string;
    readonly callOfferId: string;
    readonly closedAt: Date;
  }

  /** A shared blocker with one reply and one call offer on it, closed at the test's "now". */
  async function closedBlockerWithHelp(): Promise<ClosedBlockerWithHelp> {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    const { blockerId } = await postBlocker(ctx, asker);
    const replyId = await sendReply(ctx, helper, blockerId);
    const callOfferId = await offerCall(ctx, helper, blockerId, { note: 'Happy to talk it over.' });
    const closedAt = ctx.clock.now();
    await closeBlocker(ctx, asker, blockerId, { at: closedAt });
    return { asker, helper, blockerId, replyId, callOfferId, closedAt };
  }

  // The tests of this file share one database: the text earlier tests left behind is cleared
  // first, so each test counts only what it set up itself.
  beforeEach(async () => {
    await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query(`select network.delete_expired_help_texts('2999-01-01T00:00:00Z'::timestamptz, 0)`),
    );
  });

  interface ReplyFactRow {
    helper_id: string;
    blocker_id: string;
    sent_at: Date;
    text_deleted_at: Date | null;
  }

  function readReplyFact(replyId: string): Promise<ReplyFactRow[]> {
    return runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<ReplyFactRow>(
        `select r.helper_id, r.blocker_id, r.sent_at, r.text_deleted_at
         from network.replies r where r.id = $1`,
        [replyId],
      ),
    );
  }

  it('keeps reply text one second before 30 days after close', async () => {
    const closed = await closedBlockerWithHelp();
    ctx.clock.set(addDays(closed.closedAt, 30 - ONE_SECOND_IN_DAYS));

    const report = await runJob(ctx, { jobName: 'reply_text_cleanup' });

    expect(report.kind === 'ran' && report.run.counts).toEqual({
      replyTextsDeleted: 0,
      callOfferDetailsDeleted: 0,
    });
    expect(await replyTextCount(ctx, closed.replyId)).toBe(1);
    expect(await callOfferDetailsCount(ctx, closed.callOfferId)).toBe(1);
  });

  it('deletes reply text exactly at 30 days after close and keeps the reply facts', async () => {
    const closed = await closedBlockerWithHelp();
    const sentAt = new Date(TEST_NOW);
    ctx.clock.set(addDays(closed.closedAt, 30));

    const report = await runJob(ctx, { jobName: 'reply_text_cleanup' });

    expect(report.kind === 'ran' && report.run).toMatchObject({
      status: 'succeeded',
      counts: { replyTextsDeleted: 1, callOfferDetailsDeleted: 1 },
    });
    expect(await replyTextCount(ctx, closed.replyId)).toBe(0);
    expect(await readReplyFact(closed.replyId)).toEqual([
      {
        helper_id: closed.helper.id,
        blocker_id: closed.blockerId,
        sent_at: sentAt,
        text_deleted_at: addDays(closed.closedAt, 30),
      },
    ]);
  });

  it("deletes a call offer's details on the same day and keeps the fact of the offer", async () => {
    const closed = await closedBlockerWithHelp();
    ctx.clock.set(addDays(closed.closedAt, 30));

    await runJob(ctx, { jobName: 'reply_text_cleanup' });

    expect(await callOfferDetailsCount(ctx, closed.callOfferId)).toBe(0);
    expect(
      await countOf(
        ctx,
        `select count(*)::int as count from network.call_offers o
         where o.id = $1 and o.details_deleted_at is not null`,
        closed.callOfferId,
      ),
    ).toBe(1);
  });

  it('catches a missed day: text that was due while no run happened goes on the next run', async () => {
    const closed = await closedBlockerWithHelp();
    ctx.clock.set(addDays(closed.closedAt, 47));

    const report = await runJob(ctx, { jobName: 'reply_text_cleanup' });

    expect(report.kind === 'ran' && report.run.counts).toMatchObject({ replyTextsDeleted: 1 });
    expect(await replyTextCount(ctx, closed.replyId)).toBe(0);
  });

  it('deletes nothing on a second run', async () => {
    const closed = await closedBlockerWithHelp();
    ctx.clock.set(addDays(closed.closedAt, 31));
    await runJob(ctx, { jobName: 'reply_text_cleanup' });

    const second = await runJob(ctx, { jobName: 'reply_text_cleanup' });

    expect(second.kind === 'ran' && second.run).toMatchObject({
      status: 'succeeded',
      counts: { replyTextsDeleted: 0, callOfferDetailsDeleted: 0 },
    });
  });

  it('leaves the text of a reply on an open blocker alone, however old', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    const { blockerId } = await postBlocker(ctx, asker);
    const replyId = await sendReply(ctx, helper, blockerId);
    ctx.clock.advance(400);

    await runJob(ctx, { jobName: 'reply_text_cleanup' });

    expect(await replyTextCount(ctx, replyId)).toBe(1);
  });
});

describe('the scheduler’s address (spec 07 D7)', () => {
  const rightSecret = TEST_SECRETS.JOB_SECRET;

  it('runs the job for a caller who sends the job secret', async () => {
    const result = await runJobFromScheduler(ctx, {
      jobName: 'flag_check',
      bearerToken: rightSecret,
    });

    expect(result.ok && result.value.kind === 'ran' && result.value.run).toMatchObject({
      jobName: 'flag_check',
      status: 'succeeded',
      counts: FLAG_COUNTS,
    });
  });

  it.each([
    ['a wrong secret', 'not-the-secret'],
    ['no secret at all', null],
    ['an empty secret', ''],
    ['the secret with one more character', `${rightSecret}x`],
    ['the start of the secret', rightSecret.slice(0, -1)],
    ['a token far longer than any secret', 'x'.repeat(5000)],
  ])('refuses %s, and runs and records nothing', async (_what, bearerToken) => {
    const result = await runJobFromScheduler(ctx, { jobName: 'flag_check', bearerToken });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'job_secret_wrong' },
    });
    expect(vi.mocked(runFlagCheck)).not.toHaveBeenCalled();
    expect(await readJobRuns(ctx)).toEqual([]);
  });

  it('refuses a wrong secret before it looks at the name, so the address says nothing about which jobs exist', async () => {
    const result = await runJobFromScheduler(ctx, {
      jobName: 'no_such_job',
      bearerToken: 'not-the-secret',
    });

    expect(result).toMatchObject({ ok: false, error: { reason: 'job_secret_wrong' } });
  });

  it('answers "not found" for a job it does not know, asked for with the right secret', async () => {
    const result = await runJobFromScheduler(ctx, {
      jobName: 'no_such_job',
      bearerToken: rightSecret,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'job_not_found' },
    });
    expect(await readJobRuns(ctx)).toEqual([]);
  });

  it('answers "not found", not "wrong secret", for a name far longer than any job’s, asked for with the right secret', async () => {
    const result = await runJobFromScheduler(ctx, {
      jobName: 'x'.repeat(5000),
      bearerToken: rightSecret,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'job_not_found' },
    });
    expect(await readJobRuns(ctx)).toEqual([]);
  });

  it('refuses every token when no secret is configured', async () => {
    const unconfigured: AppContext = {
      ...ctx,
      config: { ...ctx.config, secrets: { ...ctx.config.secrets, jobSecret: '' } },
    };

    const result = await runJobFromScheduler(unconfigured, {
      jobName: 'flag_check',
      bearerToken: '',
    });

    expect(result).toMatchObject({ ok: false, error: { reason: 'job_secret_wrong' } });
  });

  it('never puts the secret in its refusal', async () => {
    const result = await runJobFromScheduler(ctx, { jobName: 'flag_check', bearerToken: 'nope' });

    expect(JSON.stringify(result)).not.toContain(rightSecret);
  });

  it('reports a failed run as a result, not a refusal, and a skipped one while the switch is off', async () => {
    vi.mocked(runFlagCheck).mockRejectedValue(new Error('the sender is down'));

    const failed = await runJobFromScheduler(ctx, {
      jobName: 'flag_check',
      bearerToken: rightSecret,
    });
    const skipped = await runJobFromScheduler(offCtx, {
      jobName: 'flag_check',
      bearerToken: rightSecret,
    });

    expect(failed.ok && failed.value.kind === 'ran' && failed.value.run.status).toBe('failed');
    expect(skipped).toEqual({
      ok: true,
      value: { kind: 'skipped', jobName: 'flag_check', reason: 'network_off' },
    });
  });
});

describe('the recent runs, for the prototype’s controls', () => {
  it('lists the most recent runs of every job, newest first, up to the limit', async () => {
    await runJob(ctx, { jobName: 'weekly_digest' });
    ctx.clock.advance(1);
    await runJob(ctx, { jobName: 'flag_check' });
    ctx.clock.advance(1);
    await runJob(ctx, { jobName: 'reply_text_cleanup' });

    const runs = await listRecentJobRuns(ctx, { limit: 2 });

    expect(runs.map((run) => run.jobName)).toEqual(['reply_text_cleanup', 'flag_check']);
    expect(runs[0]).toMatchObject({
      status: 'succeeded',
      startedAt: addDays(new Date(TEST_NOW), 2),
      counts: { replyTextsDeleted: 0, callOfferDetailsDeleted: 0 },
    });
  });

  it.each([0, 51, 1.5])('refuses a limit of %s', async (limit) => {
    await expect(listRecentJobRuns(ctx, { limit })).rejects.toThrow();
  });
});
