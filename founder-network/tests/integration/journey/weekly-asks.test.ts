/**
 * The journey, step 2: the weekly job asks founders who have been through a blocker's topic, one
 * at a time (F7, F8; spec 03 R12, R16; spec 06 M2 to M12; ASSUMPTIONS E1 to E6, E9, E11; Laura
 * 20 Nov, L3; privacy rule 2).
 *
 * Nothing is replaced. "Been through it" is earned the way the app records it: one founder
 * solved a blocker of their own on the topic, one replied to it, one tapped "I've been through
 * this" on the board. The job is run through the job runner, on the fixed clock, a week apart.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getMyOpenBlockersSection, setBlockerStatus } from '@/features/blockers';
import { tapBeenThere } from '@/features/board';
import { sendReply } from '@/features/help';
import { runJob } from '@/features/jobs';

import {
  insertBeenThereHistory,
  insertCompanyWithFounder,
  insertStartingTopics,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import {
  asksAbout,
  blockersAskedOf,
  createJourneyContext,
  emailsTo,
  everythingWrittenIn,
  found,
  onlyEmailTo,
  pathOfLink,
  postThroughMonthlyForm,
  runJobNow,
  signedInAs,
  type JourneyContext,
} from './journey-fixtures';

const BUYER_TEXT =
  'A hospital procurement team has had our enterprise contract for five months. How do we get procurement moving again?';
const RUNWAY_TEXT =
  'We have eleven weeks of runway left and cash flow is tight. What should we cut first?';
const EARLIER_BUYER_TEXT =
  'Our enterprise pilot ended and procurement has not answered in six weeks.';

/** The weekly email is due on Tuesdays at 13:00 UTC (H8). */
const RUNS = {
  novemberWeek1: '2026-11-03T13:00:00.000Z',
  novemberWeek2: '2026-11-10T13:00:00.000Z',
  novemberWeek3: '2026-11-17T13:00:00.000Z',
  novemberWeek4: '2026-11-24T13:00:00.000Z',
  decemberWeek1: '2026-12-01T13:00:00.000Z',
} as const;

describe('the journey, step 2: one new ask per blocker per weekly run, two a month', () => {
  let ctx: JourneyContext;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  /** The line under the asker's own card on the network page, for one blocker. */
  async function standingOf(asker: TestPerson, blockerId: string): Promise<unknown> {
    const section = await getMyOpenBlockersSection(await signedInAs(ctx, asker));
    return section.cards.find((card) => card.blockerId === blockerId)?.standing;
  }

  it('asks the founder who solved it first, the one who replied a week later, nobody else that month, and the one who tapped the month after', async () => {
    const { founder: solvedIt } = await insertCompanyWithFounder(ctx);
    const { founder: repliedToIt } = await insertCompanyWithFounder(ctx);
    const { founder: tappedIt } = await insertCompanyWithFounder(ctx);
    const { company: askerCompany, founder: asker } = await insertCompanyWithFounder(ctx);

    // October: one founder posts on the topic, another replies, and the first marks it solved.
    ctx.clock.set('2026-10-06T12:00:00.000Z');
    const [earlier] = await postThroughMonthlyForm(
      ctx,
      solvedIt,
      [EARLIER_BUYER_TEXT],
      'without_name',
    );
    const earlierId = found(earlier, 'the October blocker').blockerId;
    ctx.clock.set('2026-10-08T12:00:00.000Z');
    const replied = await sendReply(await signedInAs(ctx, repliedToIt), {
      replyId: randomUUID(),
      blockerId: earlierId,
      text: 'We asked for the budget holder by name. It moved in a week.',
      contact: null,
      share: { email: true, slackMemberId: true },
    });
    expect(replied).toMatchObject({ ok: true });
    ctx.clock.set('2026-10-20T12:00:00.000Z');
    const closed = await setBlockerStatus(await signedInAs(ctx, solvedIt), {
      blockerId: earlierId,
      status: 'solved',
      tapId: randomUUID(),
      outcome: { helpedByPersonId: null, whatHelped: null, shareWhatHelped: false },
    });
    expect(closed).toMatchObject({ ok: true, value: { changed: true, status: 'solved' } });

    // November: the asker's monthly update, an hour before the weekly email.
    ctx.clock.set('2026-11-03T12:00:00.000Z');
    const saved = await postThroughMonthlyForm(
      ctx,
      asker,
      [BUYER_TEXT, RUNWAY_TEXT],
      'without_name',
    );
    const buyerId = found(saved[0], 'the buyer blocker').blockerId;
    const runwayId = found(saved[1], 'the runway blocker').blockerId;
    const tapped = await tapBeenThere(await signedInAs(ctx, tappedIt), { blockerId: buyerId });
    expect(tapped).toMatchObject({
      ok: true,
      value: { wasNew: true, topic: { id: TEST_TOPICS.b2bEnterprise.id } },
    });
    ctx.connections.email.clear();

    // Week 1: ONE founder is asked, the best match (solved it themselves: E5).
    ctx.clock.set(RUNS.novemberWeek1);
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1, blockersAsked: 1 });
    expect((await asksAbout(ctx, buyerId)).map((ask) => ask.helperId)).toEqual([solvedIt.id]);
    expect(await asksAbout(ctx, runwayId)).toEqual([]);
    const firstAsk = emailsTo(ctx, solvedIt).find((email) =>
      email.textBody.includes("A founder is stuck on something you've been through"),
    );
    const firstAskBody = found(
      firstAsk,
      'the ask in the email to the founder who solved it',
    ).textBody;
    expect(pathOfLink(firstAskBody, 'I can help')).toBe(`/network/board/${buyerId}`);
    expect(firstAskBody).toContain('Asked by: a founder (name not shared)');
    expect(firstAskBody).toContain('Why you: you marked "B2B and enterprise sales" solved in');
    for (const email of ctx.connections.email.sent) {
      for (const hidden of [asker.fullName, askerCompany.name, asker.email]) {
        expect(everythingWrittenIn(email)).not.toContain(hidden);
      }
    }
    expect(
      emailsTo(ctx, repliedToIt).filter((email) => email.textBody.includes('I can help')),
    ).toEqual([]);
    expect(emailsTo(ctx, tappedIt)).toEqual([]);
    expect(emailsTo(ctx, asker)).toEqual([]);
    expect(await standingOf(asker, buyerId)).toEqual({ kind: 'asked', askedCount: 1 });
    expect(await standingOf(asker, runwayId)).toEqual({ kind: 'waiting' });

    // The same week again: nobody else is asked and nobody is written to twice.
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 0, digestsSent: 0 });

    // Week 2: the first has not said "I can help", so the second is asked.
    ctx.connections.email.clear();
    ctx.clock.set(RUNS.novemberWeek2);
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1 });
    expect((await asksAbout(ctx, buyerId)).map((ask) => ask.helperId)).toEqual([
      solvedIt.id,
      repliedToIt.id,
    ]);
    expect(onlyEmailTo(ctx, repliedToIt).textBody).toContain(
      'Why you: you replied to a blocker on "B2B and enterprise sales" in',
    );
    expect(emailsTo(ctx, solvedIt)).toEqual([]);
    expect(emailsTo(ctx, tappedIt)).toEqual([]);
    expect(await standingOf(asker, buyerId)).toEqual({ kind: 'asked', askedCount: 2 });

    // Weeks 3 and 4: two founders were asked this calendar month, so nobody else is.
    for (const run of [RUNS.novemberWeek3, RUNS.novemberWeek4]) {
      ctx.connections.email.clear();
      ctx.clock.set(run);
      expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 0 });
      expect(emailsTo(ctx, tappedIt)).toEqual([]);
    }
    expect(await asksAbout(ctx, buyerId)).toHaveLength(2);

    // December: a new month, and the blocker is still open: the third founder may be asked.
    ctx.connections.email.clear();
    ctx.clock.set(RUNS.decemberWeek1);
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1 });
    expect((await asksAbout(ctx, buyerId)).map((ask) => ask.helperId)).toEqual([
      solvedIt.id,
      repliedToIt.id,
      tappedIt.id,
    ]);
    expect(onlyEmailTo(ctx, tappedIt).textBody).toContain(
      'Why you: you tapped "I\'ve been through this" on "B2B and enterprise sales" in',
    );
    expect(await standingOf(asker, buyerId)).toEqual({ kind: 'asked', askedCount: 3 });
    // The blocker nobody has been through was never asked about (E10).
    expect(await asksAbout(ctx, runwayId)).toEqual([]);
  });

  it('never asks one founder about more than two blockers in a calendar month, and catches up the month after', async () => {
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    const blockerIds: string[] = [];
    for (const minutesLater of [0, 1, 2]) {
      const { founder: asker } = await insertCompanyWithFounder(ctx);
      ctx.clock.set(`2026-11-03T12:0${minutesLater}:00.000Z`);
      const [saved] = await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'with_name');
      blockerIds.push(found(saved, 'the saved blocker').blockerId);
    }
    const [oldest, middle, newest] = blockerIds;

    ctx.clock.set(RUNS.novemberWeek1);
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 2, digestsSent: 1 });
    // E6: the oldest blockers are served first. One email carries both asks (spec 01 E-1).
    expect(await blockersAskedOf(ctx, helper)).toEqual([oldest, middle].sort());
    const email = onlyEmailTo(ctx, helper);
    expect(email.textBody).toContain(`/network/board/${oldest}`);
    expect(email.textBody).toContain(`/network/board/${middle}`);
    expect(email.textBody).not.toContain(`/network/board/${newest}`);

    // The rest of November: the helper is at their two, so the third blocker waits.
    for (const run of [RUNS.novemberWeek2, RUNS.novemberWeek3, RUNS.novemberWeek4]) {
      ctx.clock.set(run);
      expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 0 });
    }
    expect(await blockersAskedOf(ctx, helper)).toEqual([oldest, middle].sort());

    // December: asked about the third, and never a second time about the first two (E4).
    ctx.clock.set(RUNS.decemberWeek1);
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1 });
    expect(await blockersAskedOf(ctx, helper)).toEqual([...blockerIds].sort());
  });

  it('still tells a founder they were asked when the email with the ask could not be handed over that week (spec 07 A4.5)', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: bestMatch } = await insertCompanyWithFounder(ctx);
    await insertBeenThereHistory(ctx, bestMatch, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    const [saved] = await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'without_name');
    const blockerId = found(saved, 'the saved blocker').blockerId;

    // Week 1: the ask is recorded, and then the email sender refuses the one email of the run.
    ctx.clock.set(RUNS.novemberWeek1);
    ctx.connections.email.failNext('sender_refused');
    // A run that handed over nothing and failed for someone is recorded as failed, with its
    // counts, so the flag check and the scheduler see it (code review, 12 Dec).
    expect(await runJob(ctx, { jobName: 'weekly_digest' })).toMatchObject({
      kind: 'ran',
      run: { status: 'failed', counts: { asksSent: 1, digestsSent: 0, failed: 1 } },
    });
    expect((await asksAbout(ctx, blockerId)).map((ask) => ask.helperId)).toEqual([bestMatch.id]);
    expect(emailsTo(ctx, bestMatch)).toEqual([]);
    // The asker's own card already counts that founder as asked (E11).
    expect(await standingOf(asker, blockerId)).toEqual({ kind: 'asked', askedCount: 1 });

    // The timetable's next trigger is the next Tuesday (H8). "A missed or cut-short run catches
    // up on the next trigger": the founder on record as asked must now be told, because the
    // rule never asks the same founder about the same blocker again (E4).
    ctx.clock.set(RUNS.novemberWeek2);
    await runJobNow(ctx, 'weekly_digest');

    expect(await asksAbout(ctx, blockerId)).toHaveLength(1);
    const told = emailsTo(ctx, bestMatch).filter((email) =>
      email.textBody.includes(`/network/board/${blockerId}`),
    );
    expect(told).toHaveLength(1);
  });
});
