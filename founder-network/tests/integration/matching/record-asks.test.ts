/**
 * The matching half of the weekly job against a real (in-memory) database (F7; spec 06 J; spec 07
 * A4.4; ASSUMPTIONS E1 to E9, I3, I4; Laura 20 Nov, L3): `recordAsksForWeek` reads the facts,
 * runs the rule and saves the asks.
 *
 * The rule itself is tested rule by rule in `src/features/matching/rule.test.ts`. These tests
 * check what only a database can show: that the facts are read from the right rows, that what is
 * saved is what was planned, and that the database's own rules never fail a run.
 *
 * Every test gets its own database, because the job looks at every blocker there is.
 *
 * The settings feature is replaced by plain data (CONTRACTS section 0, rule 3): every switch is
 * on unless a test switches one off for a founder.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { answerAsk, recordAsksForWeek } from '@/features/matching';
import { insertAsks } from '@/features/matching/repository';
import { addDays } from '@/lib/clock';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertAsk,
  insertBeenThereHistory,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  mergeTopic,
  offerCall,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type PostBlockerOptions,
  type TestPerson,
} from '../../support/factories';

import {
  ALL_SWITCHES_ON,
  countAsks,
  createRecordingLogger,
  markDigestSent,
  readAsksAbout,
  readAsksSentCount,
  readHelpersAskedAbout,
  takeOffPilotList,
} from './matching-fixtures';

/** Which switch a test turned off for which founder. Emptied before every test. */
const switchedOff = vi.hoisted(() => new Map<string, 'whole_email' | 'asks_part'>());

vi.mock('@/features/settings', () => ({
  listDigestPreferencesForJob: (_ctx: unknown, input: { readonly personIds: readonly string[] }) =>
    Promise.resolve(
      input.personIds.map((personId) => ({
        personId,
        switches: {
          ...ALL_SWITCHES_ON,
          isDigestOn: switchedOff.get(personId) !== 'whole_email',
          isAsksPartOn: switchedOff.get(personId) !== 'asks_part',
        },
      })),
    ),
}));

const B2B = TEST_TOPICS.b2bEnterprise.id;
const FIRST_CUSTOMER = TEST_TOPICS.firstCustomer.id;
/** The ISO week of the test clock's start (a Friday). */
const THIS_WEEK = '2026-W47';
const NEXT_WEEK = '2026-W48';
/** The first Tuesday of November 2026 at the digest's hour (H8): three more runs fit the month. */
const FIRST_TUESDAY_OF_NOVEMBER = '2026-11-03T13:00:00.000Z';
/** The first Tuesday of December 2026 at the digest's hour: a new month in Atlantic time. */
const FIRST_TUESDAY_OF_DECEMBER = '2026-12-01T13:00:00.000Z';
const DAYS_PER_WEEK = 7;
/** A topic a founder adds with a blocker (D2): a new broad topic with one specific topic. */
const ADDED_TOPIC = { broadName: 'Running the company', specificName: 'Insurance and audits' };

describe('recordAsksForWeek', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    switchedOff.clear();
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  /** A founder at a company of their own, on the pilot list. */
  async function newFounder(): Promise<TestPerson> {
    return (await insertCompanyWithFounder(ctx)).founder;
  }

  /** A founder of another company who solved a blocker on the topic some months ago. */
  async function newHelper(topicId: string = B2B): Promise<TestPerson> {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, topicId, { at: addDays(ctx.clock.now(), -90) });
    return helper;
  }

  /**
   * A founder of another company whose only record on B2B sales is a tap: the WEAKEST match
   * there is (E5). The "leaves out" tests pair this founder with one who solved the topic and
   * must not be asked, so the rule would pick the excluded founder first if the exclusion broke.
   * With equal records the tie is broken by id, which is random, and a broken rule would pass
   * half the time.
   */
  async function newWeakerHelper(): Promise<TestPerson> {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, B2B, {
      source: 'tapped',
      at: addDays(ctx.clock.now(), -90),
    });
    return helper;
  }

  /** A blocker on B2B sales, shared without a name, posted yesterday (so in its first week). */
  async function shareBlocker(
    asker: TestPerson,
    options: PostBlockerOptions = {},
  ): Promise<string> {
    const posted = await postBlocker(ctx, asker, {
      topicId: B2B,
      at: addDays(ctx.clock.now(), -1),
      ...options,
    });
    return posted.blockerId;
  }

  /** Reads the topic a blocker is filed under now. */
  async function readTopicOf(blockerId: string): Promise<{ topicId: string }> {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ topic_id: string }>(`select b.topic_id from network.blockers b where b.id = $1`, [
        blockerId,
      ]),
    );
    const [row] = rows;
    if (row === undefined) throw new Error('Expected the blocker to be stored.');
    return { topicId: row.topic_id };
  }

  it('asks a founder who has been through the same topic, in the week and at the time of the run', async () => {
    const helper = await newHelper();
    const blockerId = await shareBlocker(await newFounder());

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 1, asksSent: 1 });
    expect(await readAsksAbout(ctx, blockerId)).toEqual([
      {
        askId: expect.any(String),
        blockerId,
        helperId: helper.id,
        week: THIS_WEEK,
        askedAt: ctx.clock.now(),
        answer: 'none',
        answeredAt: null,
      },
    ]);
  });

  it("keeps the asker's count on the blocker: 1 after the first run, 2 after the second (E11)", async () => {
    await newHelper();
    await newHelper();
    const blockerId = await shareBlocker(await newFounder());

    await recordAsksForWeek(ctx);
    expect(await readAsksSentCount(ctx, blockerId)).toBe(1);

    ctx.clock.advance(DAYS_PER_WEEK);
    await recordAsksForWeek(ctx);
    expect(await readAsksSentCount(ctx, blockerId)).toBe(2);
  });

  it('asks about a blocker shared with a name as well as one shared without (E9)', async () => {
    await newHelper();
    const blockerId = await shareBlocker(await newFounder(), { sharingChoice: 'with_name' });

    await recordAsksForWeek(ctx);

    expect(await readAsksAbout(ctx, blockerId)).toHaveLength(1);
  });

  it('never asks about an Only Volta blocker (E9)', async () => {
    await newHelper();
    const blockerId = await shareBlocker(await newFounder(), { sharingChoice: 'volta_only' });

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 0, blockersAsked: 0, asksSent: 0 });
    expect(await readAsksAbout(ctx, blockerId)).toEqual([]);
  });

  it('never asks about a blocker that has closed', async () => {
    await newHelper();
    const asker = await newFounder();
    const blockerId = await shareBlocker(asker);
    await closeBlocker(ctx, asker, blockerId, { status: 'no_longer_priority' });

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded.asksSent).toBe(0);
    expect(await readAsksAbout(ctx, blockerId)).toEqual([]);
  });

  it('sends no ask for a "not sure" blocker or one under "Something else" (E7 rule 2)', async () => {
    const helper = await newHelper();
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.somethingElse.id);
    const notSure = await shareBlocker(await newFounder(), { topicCertainty: 'not_sure' });
    const somethingElse = await shareBlocker(await newFounder(), {
      topicId: TEST_TOPICS.somethingElse.id,
      topicSetBy: 'founder',
      topicCertainty: 'picked',
    });

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 2, blockersAsked: 0, asksSent: 0 });
    expect(await readAsksAbout(ctx, notSure)).toEqual([]);
    expect(await readAsksAbout(ctx, somethingElse)).toEqual([]);
  });

  it("leaves out everyone at the asker's own company (spec 06 M3)", async () => {
    const { company, founder: asker } = await insertCompanyWithFounder(ctx);
    const coFounder = await insertFounder(ctx, company);
    await insertBeenThereHistory(ctx, coFounder, B2B);
    const helper = await newWeakerHelper();
    const blockerId = await shareBlocker(asker);

    await recordAsksForWeek(ctx);

    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([helper.id]);
  });

  it('leaves out a founder who switched the asks part or the whole email off (spec 06 M11b)', async () => {
    const asksOff = await newHelper();
    const emailOff = await newHelper();
    const helper = await newWeakerHelper();
    switchedOff.set(asksOff.id, 'asks_part');
    switchedOff.set(emailOff.id, 'whole_email');
    const blockerId = await shareBlocker(await newFounder());

    await recordAsksForWeek(ctx);

    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([helper.id]);
  });

  it('leaves out a founder who does not have the network (I3)', async () => {
    const offThePilot = await newHelper();
    await takeOffPilotList(ctx, offThePilot);
    const helper = await newWeakerHelper();
    const blockerId = await shareBlocker(await newFounder());

    await recordAsksForWeek(ctx);

    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([helper.id]);
  });

  it('sends no ask for the blocker of a founder who no longer has the network (I3)', async () => {
    await newHelper();
    const asker = await newFounder();
    const blockerId = await shareBlocker(asker);
    await takeOffPilotList(ctx, asker);

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 0, blockersAsked: 0, asksSent: 0 });
    expect(await readAsksAbout(ctx, blockerId)).toEqual([]);
  });

  it("leaves out a founder who already had this week's email: the ask would not reach them", async () => {
    const alreadyEmailed = await newHelper();
    await markDigestSent(ctx, alreadyEmailed, THIS_WEEK);
    const emailedLastWeek = await newWeakerHelper();
    await markDigestSent(ctx, emailedLastWeek, '2026-W46');
    const blockerId = await shareBlocker(await newFounder());

    await recordAsksForWeek(ctx);

    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([emailedLastWeek.id]);
  });

  it('asks nobody about a blocker that already has a reply (it has been taken up)', async () => {
    await newHelper();
    const blockerId = await shareBlocker(await newFounder());
    await sendReply(ctx, await newFounder(), blockerId);

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 0, asksSent: 0 });
  });

  it('asks nobody about a blocker that already has a call offer (it has been taken up)', async () => {
    await newHelper();
    const blockerId = await shareBlocker(await newFounder());
    await offerCall(ctx, await newFounder(), blockerId);

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded.asksSent).toBe(0);
    expect(await readAsksAbout(ctx, blockerId)).toEqual([]);
  });

  it('asks one founder about a blocker in one run, however many match (E1; L3)', async () => {
    await newHelper();
    await newHelper();
    await newHelper();
    await newHelper();
    const blockerId = await shareBlocker(await newFounder());

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 1, asksSent: 1 });
    expect(await readAsksAbout(ctx, blockerId)).toHaveLength(1);
  });

  it("asks a strong match in a blocker's first week, and widens to a partial one for the second ask (M10, E4)", async () => {
    const strong = await newHelper(B2B);
    const partial = await newHelper(FIRST_CUSTOMER);
    await newHelper(TEST_TOPICS.hiring.id);
    const blockerId = await shareBlocker(await newFounder());

    await recordAsksForWeek(ctx);
    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([strong.id]);

    ctx.clock.advance(DAYS_PER_WEEK);
    const secondWeek = await recordAsksForWeek(ctx);

    expect(secondWeek.asksSent).toBe(1);
    const asks = await readAsksAbout(ctx, blockerId);
    expect(asks.map((ask) => [ask.helperId, ask.week])).toEqual([
      [strong.id, THIS_WEEK],
      [partial.id, NEXT_WEEK],
    ]);
  });

  it('asks a second founder the following week, then nobody else that calendar month (E4; L3)', async () => {
    ctx.clock.set(FIRST_TUESDAY_OF_NOVEMBER);
    await newHelper();
    await newHelper();
    await newHelper();
    await newHelper();
    const blockerId = await shareBlocker(await newFounder());

    // The runs of 3, 10, 17 and 24 November: all four in one month in Atlantic time.
    const sentByRun: number[] = [];
    for (let run = 0; run < 4; run += 1) {
      const recorded = await recordAsksForWeek(ctx);
      sentByRun.push(recorded.asksSent);
      ctx.clock.advance(DAYS_PER_WEEK);
    }

    expect(sentByRun).toEqual([1, 1, 0, 0]);
    expect(await readAsksSentCount(ctx, blockerId)).toBe(2);
    expect(new Set(await readHelpersAskedAbout(ctx, blockerId)).size).toBe(2);
  });

  it('asks about a blocker again the next month, and never the same founder twice (E4; L3)', async () => {
    ctx.clock.set(FIRST_TUESDAY_OF_NOVEMBER);
    const helpers = [await newHelper(), await newHelper(), await newHelper()];
    const blockerId = await shareBlocker(await newFounder());
    await recordAsksForWeek(ctx);
    ctx.clock.advance(DAYS_PER_WEEK);
    await recordAsksForWeek(ctx);

    // December: the count of two starts again, and one founder has not been asked yet.
    ctx.clock.set(FIRST_TUESDAY_OF_DECEMBER);
    const firstOfDecember = await recordAsksForWeek(ctx);
    ctx.clock.advance(DAYS_PER_WEEK);
    const secondOfDecember = await recordAsksForWeek(ctx);

    expect(firstOfDecember.asksSent).toBe(1);
    // Nobody is left: all three were asked once, and nobody is asked about one blocker twice.
    expect(secondOfDecember.asksSent).toBe(0);
    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual(
      helpers.map((helper) => helper.id).sort(),
    );
  });

  it('asks no second founder once the first said "I can help" (spec 03 R16)', async () => {
    const helpers = [await newHelper(), await newHelper(), await newHelper(), await newHelper()];
    const blockerId = await shareBlocker(await newFounder());
    await recordAsksForWeek(ctx);
    const [firstAsk] = await readAsksAbout(ctx, blockerId);
    const firstHelper = helpers.find((helper) => helper.id === firstAsk?.helperId);
    if (firstHelper === undefined) throw new Error('Expected the first ask to go to a helper.');
    await answerAsk(await personContext(ctx, firstHelper.id), { blockerId, answer: 'can_help' });

    ctx.clock.advance(DAYS_PER_WEEK);
    const secondWeek = await recordAsksForWeek(ctx);

    expect(secondWeek).toEqual({ blockersConsidered: 1, blockersAsked: 0, asksSent: 0 });
    expect(await readAsksAbout(ctx, blockerId)).toHaveLength(1);
  });

  it('asks the second founder after the first said "Not this time" (E4)', async () => {
    const helpers = [await newHelper(), await newHelper()];
    const blockerId = await shareBlocker(await newFounder());
    await recordAsksForWeek(ctx);
    const [firstAsk] = await readAsksAbout(ctx, blockerId);
    const firstHelper = helpers.find((helper) => helper.id === firstAsk?.helperId);
    if (firstHelper === undefined) throw new Error('Expected the first ask to go to a helper.');
    await answerAsk(await personContext(ctx, firstHelper.id), {
      blockerId,
      answer: 'not_this_time',
    });

    ctx.clock.advance(DAYS_PER_WEEK);
    const secondWeek = await recordAsksForWeek(ctx);

    expect(secondWeek).toEqual({ blockersConsidered: 1, blockersAsked: 1, asksSent: 1 });
    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual(
      helpers.map((helper) => helper.id).sort(),
    );
  });

  it('is safe to run twice: a second run in the same week saves nothing (spec 07 A4.4)', async () => {
    await newHelper();
    await newHelper();
    await newHelper();
    await newHelper();
    const blockerId = await shareBlocker(await newFounder());

    const firstRun = await recordAsksForWeek(ctx);
    const secondRun = await recordAsksForWeek(ctx);

    expect(firstRun.asksSent).toBe(1);
    expect(secondRun).toEqual({ blockersConsidered: 1, blockersAsked: 0, asksSent: 0 });
    expect(await readAsksSentCount(ctx, blockerId)).toBe(1);
  });

  it('never asks a founder a third time in one calendar month, whatever they answered (E2)', async () => {
    const helper = await newHelper();
    const earlierOne = await shareBlocker(await newFounder(), { topicId: FIRST_CUSTOMER });
    const earlierTwo = await shareBlocker(await newFounder(), { topicId: FIRST_CUSTOMER });
    await insertAsk(ctx, earlierOne, helper, new Date('2026-11-03T13:00:00.000Z'));
    await insertAsk(ctx, earlierTwo, helper, new Date('2026-11-10T13:00:00.000Z'));
    await answerAsk(await personContext(ctx, helper.id), {
      blockerId: earlierOne,
      answer: 'not_this_time',
    });
    const blockerId = await shareBlocker(await newFounder());

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded.asksSent).toBe(0);
    expect(await readAsksAbout(ctx, blockerId)).toEqual([]);
  });

  it('never asks a third time in the month after one of the two blockers was taken down (E2)', async () => {
    const helper = await newHelper();
    const firstAsker = await newFounder();
    const takenDown = await shareBlocker(firstAsker, { topicId: FIRST_CUSTOMER });
    const stillThere = await shareBlocker(await newFounder(), { topicId: FIRST_CUSTOMER });
    await insertAsk(ctx, takenDown, helper, new Date('2026-11-03T13:00:00.000Z'));
    await insertAsk(ctx, stillThere, helper, new Date('2026-11-10T13:00:00.000Z'));
    // The founder takes the first blocker down. Its ask stays, with no blocker (migration 0024).
    await asPersonInTest(ctx.db, firstAsker.id, (sql) =>
      sql.query(`select network.take_down_blocker($1::uuid, $2::timestamptz)`, [
        takenDown,
        ctx.clock.now().toISOString(),
      ]),
    );
    const blockerId = await shareBlocker(await newFounder());

    const recorded = await recordAsksForWeek(ctx);

    expect(await countAsks(ctx)).toBe(2);
    expect(recorded.asksSent).toBe(0);
    expect(await readAsksAbout(ctx, blockerId)).toEqual([]);
  });

  it('counts the month of the cap in Atlantic time: a new month brings 2 new asks (E2)', async () => {
    const helper = await newHelper();
    const earlierOne = await shareBlocker(await newFounder(), { topicId: FIRST_CUSTOMER });
    const earlierTwo = await shareBlocker(await newFounder(), { topicId: FIRST_CUSTOMER });
    // The first hours of 1 December in UTC are still 30 November in Halifax: both asks count
    // towards November, so December starts with none. The run is the next week's, so the cap of
    // one weekly email (E13) is not what is tested here.
    await insertAsk(ctx, earlierOne, helper, new Date('2026-12-01T01:00:00.000Z'));
    await insertAsk(ctx, earlierTwo, helper, new Date('2026-12-01T02:00:00.000Z'));
    ctx.clock.set('2026-12-08T13:00:00.000Z');
    const blockerId = await shareBlocker(await newFounder());

    await recordAsksForWeek(ctx);

    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([helper.id]);
  });

  it("gives each waiting blocker its ask oldest first, until the founder's two of the month are used (E6, E2)", async () => {
    const onlyHelper = await newHelper();
    const now = ctx.clock.now();
    const oldest = await shareBlocker(await newFounder(), { at: addDays(now, -3) });
    const middle = await shareBlocker(await newFounder(), { at: addDays(now, -2) });
    const newest = await shareBlocker(await newFounder(), { at: addDays(now, -1) });

    const recorded = await recordAsksForWeek(ctx);

    // One founder, two asks a month: the two oldest blockers get them.
    expect(recorded).toEqual({ blockersConsidered: 3, blockersAsked: 2, asksSent: 2 });
    expect(await readHelpersAskedAbout(ctx, oldest)).toEqual([onlyHelper.id]);
    expect(await readHelpersAskedAbout(ctx, middle)).toEqual([onlyHelper.id]);
    expect(await readHelpersAskedAbout(ctx, newest)).toEqual([]);
  });

  it('gives a blocker its first ask before an older blocker gets its second (E6)', async () => {
    const now = ctx.clock.now();
    // An older blocker that was asked about once, last week. That founder has since switched
    // the asks off, so one founder is left for both blockers, with one ask left this month.
    const askedLastWeek = await newHelper();
    const askedBefore = await shareBlocker(await newFounder(), { at: addDays(now, -10) });
    await insertAsk(ctx, askedBefore, askedLastWeek, addDays(now, -DAYS_PER_WEEK));
    switchedOff.set(askedLastWeek.id, 'asks_part');
    const onlyHelperLeft = await newHelper();
    const earlier = await shareBlocker(await newFounder(), { topicId: TEST_TOPICS.hiring.id });
    await insertAsk(ctx, earlier, onlyHelperLeft, addDays(now, -DAYS_PER_WEEK));
    const neverAskedAbout = await shareBlocker(await newFounder());

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded.asksSent).toBe(1);
    expect(await readHelpersAskedAbout(ctx, neverAskedAbout)).toEqual([onlyHelperLeft.id]);
    expect(await readHelpersAskedAbout(ctx, askedBefore)).toEqual([askedLastWeek.id]);
  });

  it('asks about a blocker under the topic its added topic was merged into (D5; Laura 20 Nov, L5)', async () => {
    const helper = await newHelper(B2B);
    const blockerId = await shareBlocker(await newFounder(), { newTopic: ADDED_TOPIC });
    const { topicId: addedTopicId } = await readTopicOf(blockerId);

    const beforeTheMerge = await recordAsksForWeek(ctx);
    await mergeTopic(ctx, await insertStaff(ctx), addedTopicId, B2B);
    const afterTheMerge = await recordAsksForWeek(ctx);

    // Nobody has been through a topic that was only just added, so nobody is asked at first.
    expect(beforeTheMerge.asksSent).toBe(0);
    expect(afterTheMerge).toEqual({ blockersConsidered: 1, blockersAsked: 1, asksSent: 1 });
    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([helper.id]);
  });

  it('asks a founder whose been-there record moved with a merged topic (D5; Laura 20 Nov, L5)', async () => {
    const earlier = await shareBlocker(await newFounder(), {
      newTopic: ADDED_TOPIC,
      sharingChoice: 'volta_only',
    });
    const { topicId: addedTopicId } = await readTopicOf(earlier);
    const helper = await newHelper(addedTopicId);
    const blockerId = await shareBlocker(await newFounder());

    const beforeTheMerge = await recordAsksForWeek(ctx);
    await mergeTopic(ctx, await insertStaff(ctx), addedTopicId, B2B);
    const afterTheMerge = await recordAsksForWeek(ctx);

    // The added topic sits under another broad topic, so before the merge it is no match at all.
    expect(beforeTheMerge.asksSent).toBe(0);
    expect(afterTheMerge.asksSent).toBe(1);
    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([helper.id]);
  });

  it('sends no ask for a blocker under a new topic that waits for Volta staff (30 Nov)', async () => {
    const blockerId = await shareBlocker(await newFounder(), {
      newTopic: { broadName: 'Hardware', specificName: 'Safety certification' },
      at: addDays(ctx.clock.now(), -8),
    });
    const { topicId: waitingTopicId } = await readTopicOf(blockerId);
    await newHelper(waitingTopicId);

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 0, asksSent: 0 });
    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([]);
  });

  it('still gives a blocker under a waiting subtopic of a listed topic a partial match (30 Nov)', async () => {
    const helper = await newHelper(B2B);
    const blockerId = await shareBlocker(await newFounder(), {
      newTopic: { broadName: 'Sales', specificName: 'Pilot to paid contract' },
      at: addDays(ctx.clock.now(), -8),
    });

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 1, asksSent: 1 });
    expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([helper.id]);
  });

  it('asks nobody when nobody has been anywhere, as at launch (spec 06 M9; E10)', async () => {
    await newFounder();
    const blockerId = await shareBlocker(await newFounder());

    const recorded = await recordAsksForWeek(ctx);

    expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 0, asksSent: 0 });
    expect(await readAsksSentCount(ctx, blockerId)).toBe(0);
    expect(ctx.connections.email.sent).toEqual([]);
  });

  it('records nothing while the off switch is set (I3, I4)', async () => {
    await newHelper();
    await shareBlocker(await newFounder());
    const switchedOffCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });

    const recorded = await recordAsksForWeek(switchedOffCtx);

    expect(recorded).toEqual({ blockersConsidered: 0, blockersAsked: 0, asksSent: 0 });
    expect(await countAsks(ctx)).toBe(0);
  });

  it('logs the week and counts only: no id of a person, no name, no text (privacy rule 6)', async () => {
    await newHelper();
    await shareBlocker(await newFounder());
    const { logger, lines } = createRecordingLogger();

    await recordAsksForWeek({ ...ctx, logger });

    expect(lines).toEqual([
      {
        event: 'matching.asks_recorded',
        fields: {
          week: THIS_WEEK,
          asksPlanned: 1,
          staffPicksWaiting: 0,
          staffPicksNotSent: 0,
          blockersConsidered: 1,
          blockersAsked: 1,
          asksSent: 1,
        },
      },
    ]);
  });
});

describe('saving a plan (the repository behind recordAsksForWeek)', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('leaves out a blocker that closed after the plan was made, without failing the run', async () => {
    const helper = (await insertCompanyWithFounder(ctx)).founder;
    const asker = (await insertCompanyWithFounder(ctx)).founder;
    const stillOpen = (await postBlocker(ctx, asker, { topicId: B2B })).blockerId;
    const closedSince = (await postBlocker(ctx, asker, { topicId: B2B })).blockerId;
    const onlyVolta = (await postBlocker(ctx, asker, { topicId: B2B, sharingChoice: 'volta_only' }))
      .blockerId;
    await closeBlocker(ctx, asker, closedSince);
    const plan = [stillOpen, closedSince, onlyVolta].map((blockerId) => ({
      blockerId,
      helperId: helper.id,
      pickedBy: 'rule' as const,
    }));

    const saved = await asServiceInTest(ctx.db, (sql) =>
      insertAsks(sql, plan, THIS_WEEK, ctx.clock.now()),
    );

    expect(saved).toEqual([{ blockerId: stillOpen, helperId: helper.id }]);
    expect(await countAsks(ctx)).toBe(1);
  });

  it('skips a founder already asked about the blocker instead of failing (E4)', async () => {
    const helper = (await insertCompanyWithFounder(ctx)).founder;
    const another = (await insertCompanyWithFounder(ctx)).founder;
    const asker = (await insertCompanyWithFounder(ctx)).founder;
    const blockerId = (await postBlocker(ctx, asker, { topicId: B2B })).blockerId;
    await insertAsk(ctx, blockerId, helper, addDays(ctx.clock.now(), -7));
    const plan = [
      { blockerId, helperId: helper.id, pickedBy: 'rule' as const },
      { blockerId, helperId: another.id, pickedBy: 'rule' as const },
    ];

    const saved = await asServiceInTest(ctx.db, (sql) =>
      insertAsks(sql, plan, THIS_WEEK, ctx.clock.now()),
    );

    expect(saved).toEqual([{ blockerId, helperId: another.id }]);
    expect(await readAsksSentCount(ctx, blockerId)).toBe(2);
  });
});
