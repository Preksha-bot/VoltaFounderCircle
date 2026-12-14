/**
 * A weekly email run whose hand-overs fail, with NOTHING replaced: the job runner, the real
 * digest and the real flag check on a real (in-memory) database (connection C6; spec 07 A4.5,
 * A4.7; spec 08 P15).
 *
 * `./jobs.test.ts` tries the runner's rules with the five jobs' own work replaced. This file is
 * the check that the pieces agree on the one thing that crosses three features: a week in which
 * the email sender refused every founder's email must not be on record as a run that succeeded,
 * because "the weekly email has not run" is told to Volta staff from that record.
 *
 * Each test has a database of its own.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AppContext } from '@/app-context/types';
import { runAs } from '@/db/actor';
import { runJob, type JobRun } from '@/features/jobs';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  insertCompanyWithFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  sendReply,
  type TestPerson,
} from '../../support/factories';

describe('a weekly email run whose hand-overs fail, with every feature real', () => {
  let ctx: TestContext;

  /** A founder with one reply on a blocker they posted: something for this week's email. */
  async function founderWithAReply(): Promise<TestPerson> {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    const { blockerId } = await postBlocker(ctx, asker, { sharingChoice: 'without_name' });
    await sendReply(ctx, helper, blockerId);
    return asker;
  }

  /** The test context with an email sender that refuses every email. */
  function withASenderThatRefusesEveryone(): AppContext {
    return {
      ...ctx,
      connections: {
        ...ctx.connections,
        email: {
          findRecipient: (personId) => ctx.connections.email.findRecipient(personId),
          send: () => Promise.resolve({ status: 'failed', reason: 'sender_refused' }),
        },
      },
    };
  }

  /** The run a job's report holds, or a failed test when the job was skipped. */
  async function runOf(
    appCtx: AppContext,
    jobName: 'weekly_digest' | 'flag_check',
  ): Promise<JobRun> {
    const report = await runJob(appCtx, { jobName });
    if (report.kind !== 'ran') throw new Error(`The job ${jobName} was skipped.`);
    return report.run;
  }

  function digestRowCount(): Promise<number> {
    return runAs(ctx.db, { kind: 'service' }, async (sql) => {
      const rows = await sql.query<{ count: number }>(
        `select count(d.id)::int as count from network.digests_sent d`,
      );
      return rows[0]?.count ?? 0;
    });
  }

  beforeEach(async () => {
    ctx = await createTestContext();
    ctx.clock.set(TEST_NOW);
    await insertStartingTopics(ctx);
    await insertStaff(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('records a run in which the sender refused everyone as failed, with its counts, and Volta staff are told the weekly email did not run', async () => {
    await founderWithAReply();
    await founderWithAReply();

    const digestRun = await runOf(withASenderThatRefusesEveryone(), 'weekly_digest');

    expect(digestRun).toMatchObject({
      status: 'failed',
      counts: { foundersConsidered: 2, digestsSent: 0, failed: 2 },
    });
    expect(await digestRowCount()).toBe(0);

    // The daily flag check looks for a run of the weekly email that succeeded since it was due.
    const flagRun = await runOf(ctx, 'flag_check');

    expect(flagRun).toMatchObject({ status: 'succeeded', counts: { digestsMissedFlagged: 1 } });
  });

  it('keeps a run in which one hand-over failed and one email went out as succeeded, and the next run sends the one that was missed', async () => {
    const first = await founderWithAReply();
    const second = await founderWithAReply();
    ctx.connections.email.failNext('sender_refused');

    const digestRun = await runOf(ctx, 'weekly_digest');

    expect(digestRun).toMatchObject({
      status: 'succeeded',
      counts: { foundersConsidered: 2, digestsSent: 1, failed: 1 },
    });
    const flagRun = await runOf(ctx, 'flag_check');
    expect(flagRun.counts).toMatchObject({ digestsMissedFlagged: 0 });

    const secondRun = await runOf(ctx, 'weekly_digest');

    expect(secondRun).toMatchObject({
      status: 'succeeded',
      counts: { digestsSent: 1, alreadySent: 1, failed: 0 },
    });
    const weeklyEmails = ctx.connections.email.sent.filter(
      (message) => message.kind === 'weekly_digest',
    );
    expect(weeklyEmails.map((message) => message.toPersonId).sort()).toEqual(
      [first.id, second.id].sort(),
    );
  });
});
