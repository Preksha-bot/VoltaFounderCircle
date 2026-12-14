/**
 * The asks that go into a week's emails, against a real (in-memory) database (F7; spec 07 A4.5;
 * spec 06 M15; spec 03 R12): `listAsksForDigest`.
 *
 * Every test gets its own database: one of them runs the matching half of the job, which looks
 * at every blocker there is, so a blocker another test left open would get an ask too.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { answerAsk, listAsksForDigest, recordAsksForWeek } from '@/features/matching';
import type { AskForDigest } from '@/features/matching';
import { addDays } from '@/lib/clock';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertAsk,
  insertBeenThereHistory,
  insertCompanyWithFounder,
  insertStartingTopics,
  postBlocker,
  tapBeenThere,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { ALL_SWITCHES_ON, markDigestSent, removeFromBeenThereList } from './matching-fixtures';

// The settings feature is another builder's: every founder has every switch on here (CONTRACTS
// section 0, rule 3).
vi.mock('@/features/settings', () => ({
  listDigestPreferencesForJob: (_ctx: unknown, input: { readonly personIds: readonly string[] }) =>
    Promise.resolve(input.personIds.map((personId) => ({ personId, switches: ALL_SWITCHES_ON }))),
}));

const B2B = TEST_TOPICS.b2bEnterprise.id;
const FIRST_CUSTOMER = TEST_TOPICS.firstCustomer.id;
const THIS_WEEK = '2026-W47';
const LAST_WEEK = '2026-W46';
const DAYS_PER_WEEK = 7;
const SOLVED_IN_MARCH = new Date('2026-03-10T12:00:00.000Z');

describe('listAsksForDigest', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  async function newFounder(): Promise<TestPerson> {
    return (await insertCompanyWithFounder(ctx)).founder;
  }

  /** A blocker on B2B sales shared without a name by a new founder, posted `daysAgo` days ago. */
  async function shareBlocker(daysAgo = 1): Promise<{ asker: TestPerson; blockerId: string }> {
    const asker = await newFounder();
    const { blockerId } = await postBlocker(ctx, asker, {
      topicId: B2B,
      at: addDays(ctx.clock.now(), -daysAgo),
    });
    return { asker, blockerId };
  }

  /** The asks of the week that went to one of the given helpers. */
  async function asksOfWeekFor(...helpers: readonly TestPerson[]): Promise<AskForDigest[]> {
    const helperIds = new Set(helpers.map((helper) => helper.id));
    const asks = await listAsksForDigest(ctx, { week: THIS_WEEK });
    return asks.filter((ask) => helperIds.has(ask.helperId));
  }

  it('lists an unanswered ask of the week with why that founder was asked (spec 06 M15)', async () => {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, B2B, { source: 'solved', at: SOLVED_IN_MARCH });
    const { blockerId } = await shareBlocker();
    const askId = await insertAsk(ctx, blockerId, helper);

    const asks = await asksOfWeekFor(helper);

    expect(asks).toEqual([
      {
        askId,
        blockerId,
        helperId: helper.id,
        askedAt: ctx.clock.now(),
        pickedBy: 'rule',
        reason: {
          matchKind: 'strong',
          source: 'solved',
          topicId: B2B,
          happenedAt: SOLVED_IN_MARCH,
        },
      },
    ]);
  });

  it('lists the asks a run of the same week saved, so a catch-up run still delivers them (spec 07 A4.5)', async () => {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, B2B, { at: SOLVED_IN_MARCH });
    const { blockerId } = await shareBlocker();
    await recordAsksForWeek(ctx);

    const firstRead = await asksOfWeekFor(helper);
    const secondRead = await asksOfWeekFor(helper);

    expect(firstRead.map((ask) => ask.blockerId)).toEqual([blockerId]);
    expect(secondRead).toEqual(firstRead);
  });

  it("explains a partial match by the founder's record on a sibling topic", async () => {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, FIRST_CUSTOMER, {
      source: 'replied',
      at: SOLVED_IN_MARCH,
    });
    const { blockerId } = await shareBlocker(8);
    await insertAsk(ctx, blockerId, helper);

    const [ask] = await asksOfWeekFor(helper);

    expect(ask?.reason).toEqual({
      matchKind: 'partial',
      source: 'replied',
      topicId: FIRST_CUSTOMER,
      happenedAt: SOLVED_IN_MARCH,
    });
  });

  it("names the founder's strongest source: solved before tapped (E5)", async () => {
    const helper = await newFounder();
    const { blockerId: tappedOn } = await shareBlocker();
    await tapBeenThere(ctx, helper, tappedOn);
    await insertBeenThereHistory(ctx, helper, B2B, { source: 'solved', at: SOLVED_IN_MARCH });
    const { blockerId } = await shareBlocker();
    await insertAsk(ctx, blockerId, helper);

    const asks = await asksOfWeekFor(helper);

    expect(asks.find((ask) => ask.blockerId === blockerId)?.reason).toMatchObject({
      matchKind: 'strong',
      source: 'solved',
    });
  });

  it('gives no reason when the founder has taken the topic off their list since', async () => {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, B2B);
    const { blockerId } = await shareBlocker();
    const askId = await insertAsk(ctx, blockerId, helper);
    await removeFromBeenThereList(ctx, helper, B2B);

    const asks = await asksOfWeekFor(helper);

    expect(asks).toEqual([
      {
        askId,
        blockerId,
        helperId: helper.id,
        askedAt: ctx.clock.now(),
        pickedBy: 'rule',
        reason: null,
      },
    ]);
  });

  it('leaves out an ask that was answered, either way', async () => {
    const saidYes = await newFounder();
    const saidNo = await newFounder();
    const { blockerId } = await shareBlocker();
    await insertAsk(ctx, blockerId, saidYes);
    await insertAsk(ctx, blockerId, saidNo);
    await answerAsk(await personContext(ctx, saidYes.id), { blockerId, answer: 'can_help' });
    await answerAsk(await personContext(ctx, saidNo.id), { blockerId, answer: 'not_this_time' });

    expect(await asksOfWeekFor(saidYes, saidNo)).toEqual([]);
  });

  /** An unanswered ask saved by a run of an earlier week, `weeksAgo` weeks before the clock. */
  async function askOfAnEarlierWeek(weeksAgo = 1): Promise<{ helper: TestPerson; askId: string }> {
    const helper = await newFounder();
    const { blockerId } = await shareBlocker(weeksAgo * DAYS_PER_WEEK + 3);
    const askedAt = addDays(ctx.clock.now(), -weeksAgo * DAYS_PER_WEEK);
    return { helper, askId: await insertAsk(ctx, blockerId, helper, askedAt) };
  }

  it("leaves out an ask of an earlier week that reached its founder in that week's email", async () => {
    const { helper } = await askOfAnEarlierWeek();
    await markDigestSent(ctx, helper, LAST_WEEK);

    expect(await asksOfWeekFor(helper)).toEqual([]);
  });

  it('lists an ask of an earlier week whose founder has had no weekly email since: it never reached them (spec 07 A4.5; E4)', async () => {
    const { helper, askId } = await askOfAnEarlierWeek();

    const asks = await asksOfWeekFor(helper);

    expect(asks.map((ask) => ask.askId)).toEqual([askId]);
  });

  it('leaves out an ask of an earlier week once a later email went to its founder: it is told once', async () => {
    const { helper } = await askOfAnEarlierWeek(2);
    // The email of two weeks ago was never handed over; last week's run caught up.
    await markDigestSent(ctx, helper, LAST_WEEK);

    expect(await asksOfWeekFor(helper)).toEqual([]);
  });

  it('does not count an email from before the ask was saved as the one that carried it', async () => {
    const { helper, askId } = await askOfAnEarlierWeek();
    await markDigestSent(ctx, helper, '2026-W45');

    const asks = await asksOfWeekFor(helper);

    expect(asks.map((ask) => ask.askId)).toEqual([askId]);
  });

  it('leaves out an ask of a later week than the one asked for', async () => {
    const helper = await newFounder();
    const { blockerId } = await shareBlocker();
    await insertAsk(ctx, blockerId, helper, addDays(ctx.clock.now(), DAYS_PER_WEEK));

    expect(await asksOfWeekFor(helper)).toEqual([]);
  });

  it('leaves out an ask on a blocker that has closed since', async () => {
    const helper = await newFounder();
    const { asker, blockerId } = await shareBlocker();
    await insertAsk(ctx, blockerId, helper);
    await closeBlocker(ctx, asker, blockerId);

    expect(await asksOfWeekFor(helper)).toEqual([]);
  });

  it("lists one founder's asks together, oldest blocker first", async () => {
    const helper = await newFounder();
    const other = await newFounder();
    const { blockerId: newer } = await shareBlocker(1);
    const { blockerId: older } = await shareBlocker(5);
    await insertAsk(ctx, newer, helper);
    await insertAsk(ctx, older, other);
    await insertAsk(ctx, older, helper);

    const asks = await listAsksForDigest(ctx, { week: THIS_WEEK });

    const ofHelper = asks.filter((ask) => ask.helperId === helper.id);
    expect(ofHelper.map((ask) => ask.blockerId)).toEqual([older, newer]);
    const positions = asks.flatMap((ask, index) => (ask.helperId === helper.id ? [index] : []));
    expect(positions[1]).toBe((positions[0] ?? 0) + 1);
  });

  it('carries ids, dates and closed-set words only: nothing of the blocker or the asker', async () => {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, B2B);
    const { asker, blockerId } = await shareBlocker();
    await insertAsk(ctx, blockerId, helper);

    const [ask] = await asksOfWeekFor(helper);

    expect(Object.keys(ask ?? {}).sort()).toEqual([
      'askId',
      'askedAt',
      'blockerId',
      'helperId',
      'pickedBy',
      'reason',
    ]);
    expect(Object.keys(ask?.reason ?? {}).sort()).toEqual([
      'happenedAt',
      'matchKind',
      'source',
      'topicId',
    ]);
    const serialised = JSON.stringify(ask);
    expect(serialised).not.toContain(asker.id);
    expect(serialised).not.toContain(asker.companyId ?? 'no company');
    expect(serialised).not.toContain('Enterprise buyer');
  });

  it('throws for a week that is not an ISO week: a bug of the caller', async () => {
    await expect(listAsksForDigest(ctx, { week: '2026-11' })).rejects.toThrow();
    await expect(listAsksForDigest(ctx, { week: '2026-W54' })).rejects.toThrow();
  });
});
