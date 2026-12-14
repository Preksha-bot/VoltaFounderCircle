/**
 * The journey as nobody signed in drives it: a scheduler calls the jobs' address, and a mail app
 * presses its own Unsubscribe button (connection C6; spec 07 D2, D7; ASSUMPTIONS H6, I4;
 * CONTRACTS section 0, rule 11).
 *
 * The two route handlers are called as Next.js calls them, with a real `Request`. The app's
 * `route()` is rebuilt over the test context, because there is no running app; no feature is
 * replaced, so the scheduler's call runs the real weekly job and the real flag check, and the
 * one-click address really switches the email off for the next run.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { POST as runJobFromScheduler } from '@/app/api/jobs/[job]/route';
import { POST as oneClickUnsubscribe } from '@/app/email/[action]/[token]/one-click/route';
import type * as RouteModule from '@/app-context/route';
import type { AppContext } from '@/app-context/types';

import { TEST_SECRETS } from '../../support/context';
import {
  insertBeenThereHistory,
  insertCompanyWithFounder,
  insertStaff,
  insertStartingTopics,
  TEST_TOPICS,
} from '../../support/factories';

import {
  asksAbout,
  BUYER_HEADLINE,
  BUYER_TEXT,
  createJourneyContext,
  emailsTo,
  found,
  onlyEmailTo,
  postThroughMonthlyForm,
  type JourneyContext,
} from './journey-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as AppContext | null,
}));

vi.mock('@/app-context/route', async (importOriginal) => {
  const original = await importOriginal<typeof RouteModule>();
  return {
    ...original,
    route: original.createRouteRunner(() => {
      if (contexts.current === null) throw new Error('The test has not set its context yet.');
      return Promise.resolve(contexts.current);
    }),
  };
});

/** Calls the scheduler's address for one job, as Supabase Cron would. */
function callScheduler(job: string, bearerToken: string | null): Promise<Response> {
  const headers = new Headers();
  if (bearerToken !== null) headers.set('authorization', `Bearer ${bearerToken}`);
  const request = new Request(`http://localhost:4330/api/jobs/${job}`, {
    method: 'POST',
    headers,
  });
  return runJobFromScheduler(request, { params: Promise.resolve({ job }) });
}

describe('the journey with nobody signed in: the scheduler and the Unsubscribe button', () => {
  let ctx: JourneyContext;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    contexts.current = ctx;
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    contexts.current = null;
    await ctx.db.close();
  });

  it('runs the real weekly job and the real flag check for a caller with the job secret, and nothing for anyone else', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    const staff = await insertStaff(ctx);
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    const [saved] = await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'without_name');
    const { blockerId } = found(saved, 'the saved blocker');
    ctx.clock.set('2026-11-03T13:00:00.000Z');

    // No secret, or a wrong one: refused, whatever the job's name, and nothing runs.
    for (const [job, token] of [
      ['weekly_digest', null],
      ['weekly_digest', 'not-the-secret'],
      ['no_such_job', 'not-the-secret'],
    ] as const) {
      expect((await callScheduler(job, token)).status).toBe(403);
    }
    expect((await callScheduler('no_such_job', TEST_SECRETS.JOB_SECRET)).status).toBe(404);
    expect(await asksAbout(ctx, blockerId)).toEqual([]);
    expect(ctx.connections.email.sent).toEqual([]);

    // With the secret: the weekly job runs, the helper is asked and emailed.
    const weekly = await callScheduler('weekly_digest', TEST_SECRETS.JOB_SECRET);
    expect(weekly.status).toBe(200);
    expect(await weekly.json()).toMatchObject({
      ok: true,
      kind: 'ran',
      run: { jobName: 'weekly_digest', status: 'succeeded', counts: { asksSent: 1, failed: 0 } },
    });
    expect((await asksAbout(ctx, blockerId)).map((ask) => ask.helperId)).toEqual([helper.id]);
    expect(onlyEmailTo(ctx, helper).textBody).toContain(BUYER_HEADLINE);

    // The next morning's flag check has nothing to say: the weekly email ran, nothing is old.
    ctx.clock.set('2026-11-04T07:00:00.000Z');
    const flags = await callScheduler('flag_check', TEST_SECRETS.JOB_SECRET);
    expect(flags.status).toBe(200);
    expect(await flags.json()).toMatchObject({
      run: { status: 'succeeded', counts: { emailsSent: 0, digestsMissedFlagged: 0 } },
    });
    expect(emailsTo(ctx, staff)).toEqual([]);
    // What a scheduler is answered with holds counts and ids, never a name or a headline.
    for (const hidden of [BUYER_HEADLINE, asker.fullName, helper.fullName, helper.email]) {
      expect(
        JSON.stringify(await (await callScheduler('flag_check', TEST_SECRETS.JOB_SECRET)).json()),
      ).not.toContain(hidden);
    }
  });

  it("switches the weekly email off from the mail app's own Unsubscribe button, and the next run sends that founder nothing", async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    const { founder: otherAsker } = await insertCompanyWithFounder(ctx);
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'without_name');
    ctx.clock.set('2026-11-03T13:00:00.000Z');
    expect((await callScheduler('weekly_digest', TEST_SECRETS.JOB_SECRET)).status).toBe(200);

    // The two headers a mail app reads (H6; spec 07 D2), exactly as the email carries them.
    const { headers } = onlyEmailTo(ctx, helper);
    expect(headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    const oneClickUrl = new URL(found(headers['List-Unsubscribe'], 'the header').slice(1, -1));
    const [, root, action, token, last] = oneClickUrl.pathname.split('/');
    expect([root, action, last]).toEqual(['email', 'stop', 'one-click']);
    const params = { action: found(action, 'action'), token: decodeURIComponent(token ?? '') };

    const pressed = await oneClickUnsubscribe(new Request(oneClickUrl, { method: 'POST' }), {
      params: Promise.resolve(params),
    });
    expect(pressed.status).toBe(200);
    // A second press, as mail apps do, is harmless (spec 07 A1.9).
    const pressedAgain = await oneClickUnsubscribe(new Request(oneClickUrl, { method: 'POST' }), {
      params: Promise.resolve(params),
    });
    expect(pressedAgain.status).toBe(200);
    // A code that is not ours changes nothing and says so.
    const forged = await oneClickUnsubscribe(new Request(oneClickUrl, { method: 'POST' }), {
      params: Promise.resolve({ action: 'stop', token: `${params.token}x` }),
    });
    expect(forged.status).toBe(400);

    // A week on, another founder posts on the topic the helper has been through. With the whole
    // email off they are neither asked nor written to.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-10T12:00:00.000Z');
    const [another] = await postThroughMonthlyForm(ctx, otherAsker, [BUYER_TEXT], 'without_name');
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    expect((await callScheduler('weekly_digest', TEST_SECRETS.JOB_SECRET)).status).toBe(200);
    expect(emailsTo(ctx, helper)).toEqual([]);
    expect(await asksAbout(ctx, found(another, 'the second blocker').blockerId)).toEqual([]);
  });
});
