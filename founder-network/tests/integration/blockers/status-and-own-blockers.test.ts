/**
 * A status at any time, and the founder's own open and past blockers (spec 01 B-2, B-7 to B-9,
 * P-1 to P-6, E-2, E-5; spec 03 A5; ASSUMPTIONS B12 to B14, E11, F4, G15). Taking a blocker down
 * (B18) and the 6 months a closed one is kept (B19) are in `./take-down-and-keeping.test.ts`.
 *
 * Each privacy rule the feature touches is tried as the wrong person: another company's founder,
 * a founder who is not on the pilot list, and staff.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getBlockersFormSection,
  getMyBlocker,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  listBlockersAwaitingStatusForJob,
  listOwnBlockerHeadlinesForJob,
  listPastBlockers,
  setBlockerStatus,
} from '@/features/blockers/service';
import type { StatusTapInput } from '@/features/blockers/types';
import { countBeenThereBlockers, listBestAnswersForTopics } from '@/features/board';
import { listMyDidYouTalkQuestions, summariseHelpOnBlockers } from '@/features/help';
import type { BlockerHelpSummary } from '@/features/help';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  markStillStuck,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { countRows, daysAgo, solved, stillStuck, THIS_MONTH } from './blockers-fixtures';

vi.mock('@/features/tidy', () => ({ tidyBlockers: vi.fn(), readNewTopicOffer: vi.fn() }));
vi.mock('@/features/help', () => ({
  summariseHelpOnBlockers: vi.fn(),
  listMyDidYouTalkQuestions: vi.fn(),
}));
vi.mock('@/features/board', () => ({
  listBestAnswersForTopics: vi.fn(),
  countBeenThereBlockers: vi.fn(),
}));

describe('a status at any time, and the founder’s own blockers', () => {
  let ctx: TestContext;

  async function newCompany(): Promise<{ company: TestCompany; founder: TestPerson }> {
    const company = await insertCompany(ctx);
    return { company, founder: await insertFounder(ctx, company) };
  }

  function tapAs(person: TestPerson, tap: StatusTapInput) {
    return personContext(ctx, person.id).then((personCtx) => setBlockerStatus(personCtx, tap));
  }

  /** What the help feature would report: one reply on `blockerId` from `helper`. */
  function oneReplyFrom(helper: TestPerson, blockerId: string): BlockerHelpSummary {
    return {
      blockerId,
      replies: [
        {
          id: randomUUID(),
          helper: { personId: helper.id, fullName: helper.fullName, companyName: 'Tidewrack Labs' },
          sentAt: ctx.clock.now(),
        },
      ],
      callOffers: [],
    };
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  beforeEach(() => {
    vi.mocked(summariseHelpOnBlockers).mockReset().mockResolvedValue([]);
    vi.mocked(listMyDidYouTalkQuestions).mockReset().mockResolvedValue([]);
    vi.mocked(listBestAnswersForTopics).mockReset().mockResolvedValue([]);
    vi.mocked(countBeenThereBlockers).mockReset().mockResolvedValue(0);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('setBlockerStatus', () => {
    it('keeps a blocker open on "Still stuck" and logs one tap however often it is pressed', async () => {
      const { founder } = await newCompany();
      const posted = await postBlocker(ctx, founder);
      const tap = stillStuck(posted.blockerId);

      const first = await tapAs(founder, tap);
      const second = await tapAs(founder, tap);

      expect(first).toEqual({ ok: true, value: { changed: true, status: 'open' } });
      expect(second).toEqual({ ok: true, value: { changed: false, status: 'open' } });
      const logged = await asServiceInTest(ctx.db, (sql) =>
        sql.query(`select l.id from network.blocker_status_log l where l.blocker_id = $1`, [
          posted.blockerId,
        ]),
      );
      expect(logged).toHaveLength(1);
    });

    it('closes a blocker for good on a final status, takes it off the board and frees its slot', async () => {
      const { founder } = await newCompany();
      const posted = await postBlocker(ctx, founder);
      const tap = solved(posted.blockerId);

      const first = await tapAs(founder, tap);
      const repeat = await tapAs(founder, tap);
      const otherStatus = await tapAs(founder, {
        ...solved(posted.blockerId),
        status: 'no_longer_priority',
      });
      const stuckAgain = await tapAs(founder, stillStuck(posted.blockerId));

      expect(first).toEqual({ ok: true, value: { changed: true, status: 'solved' } });
      expect(repeat).toEqual({ ok: true, value: { changed: false, status: 'solved' } });
      expect(otherStatus).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_already_closed' },
      });
      expect(stuckAgain).toMatchObject({ ok: false, error: { reason: 'blocker_already_closed' } });
      const shared = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ is_open: boolean }>(
          `select s.is_open from network.shared_blockers s where s.blocker_id = $1`,
          [posted.blockerId],
        ),
      );
      expect(shared).toEqual([{ is_open: false }]);
      const section = await getMyOpenBlockersSection(await personContext(ctx, founder.id));
      expect(section.slots).toEqual({ openCount: 0, maxOpen: 4, remaining: 4 });
    });

    it('shares the "What helped?" line only when the founder chose to', async () => {
      const { founder } = await newCompany();
      const kept = await postBlocker(ctx, founder);
      const sharedOne = await postBlocker(ctx, founder);
      const outcome = { helpedByPersonId: null, whatHelped: 'A smaller first order.' };

      await tapAs(founder, {
        ...solved(kept.blockerId),
        outcome: { ...outcome, shareWhatHelped: false },
      });
      await tapAs(founder, {
        ...solved(sharedOne.blockerId),
        outcome: { ...outcome, shareWhatHelped: true },
      });

      const answers = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ blocker_id: string }>(
          `select o.blocker_id
           from network.shared_answers a
           join network.outcomes o on o.id = a.outcome_id
           where o.blocker_id = any($1::uuid[])`,
          [[kept.blockerId, sharedOne.blockerId]],
        ),
      );
      expect(answers).toEqual([{ blocker_id: sharedOne.blockerId }]);
    });

    it('refuses "What helped?" with "No longer a priority", a shared line that was not written, and an outcome with "Still stuck"', async () => {
      const { founder } = await newCompany();
      const posted = await postBlocker(ctx, founder);
      const before = await countRows(ctx);

      const notSolved = await tapAs(founder, {
        ...solved(posted.blockerId),
        status: 'no_longer_priority',
        outcome: { helpedByPersonId: null, whatHelped: 'It went away.', shareWhatHelped: false },
      });
      const noLine = await tapAs(founder, {
        ...solved(posted.blockerId),
        outcome: { helpedByPersonId: null, whatHelped: '   ', shareWhatHelped: true },
      });
      const stuckWithOutcome = await tapAs(founder, {
        ...stillStuck(posted.blockerId),
        outcome: { helpedByPersonId: null, whatHelped: null, shareWhatHelped: false },
      });

      for (const result of [notSolved, noLine, stuckWithOutcome]) {
        expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      }
      expect(await countRows(ctx)).toEqual(before);
    });

    it('refuses a final status dated before the blocker was posted, as a conflict the founder can read', async () => {
      const { founder } = await newCompany();
      // The clock stood 30 days ahead when the blocker was posted, and was then moved back (the
      // prototype's "Back to real time").
      ctx.clock.advance(30);
      const posted = await postBlocker(ctx, founder);
      ctx.clock.advance(-30);
      const before = await countRows(ctx);

      const closed = await tapAs(founder, solved(posted.blockerId));
      const stuck = await tapAs(founder, stillStuck(posted.blockerId));

      expect(closed).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blockers_closed_at_not_before_posted_at' },
      });
      expect(await countRows(ctx)).toEqual({ ...before, statusLog: before.statusLog + 1 });
      // "Still stuck" closes nothing, so it has no close date to refuse.
      expect(stuck).toEqual({ ok: true, value: { changed: true, status: 'open' } });
    });

    it('lets a co-founder give the status, and nobody from another company', async () => {
      const { company, founder } = await newCompany();
      const coFounder = await insertFounder(ctx, company);
      const outsider = await newCompany();
      const offThePilot = await insertFounder(ctx, company, { onPilotList: false });
      const staff = await insertStaff(ctx);
      const posted = await postBlocker(ctx, founder, { sharingChoice: 'with_name' });

      const asOutsider = await tapAs(outsider.founder, solved(posted.blockerId));
      const asOffThePilot = await tapAs(offThePilot, solved(posted.blockerId));
      const asStaff = await tapAs(staff, solved(posted.blockerId));
      const asCoFounder = await tapAs(coFounder, solved(posted.blockerId));

      expect(asOutsider).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
      expect(asOffThePilot).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_not_enabled' },
      });
      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(asCoFounder).toEqual({ ok: true, value: { changed: true, status: 'solved' } });
    });
  });

  describe('getMyOpenBlockersSection', () => {
    it('lists the company’s open blockers newest first, the same for a co-founder', async () => {
      const { company, founder } = await newCompany();
      const coFounder = await insertFounder(ctx, company);
      const older = await postBlocker(ctx, founder, {
        at: daysAgo(ctx, 3),
        headline: 'Older',
        sharingChoice: 'volta_only',
      });
      const newer = await postBlocker(ctx, founder, { at: daysAgo(ctx, 1), headline: 'Newer' });
      await closeBlocker(ctx, founder, (await postBlocker(ctx, founder)).blockerId);

      const mine = await getMyOpenBlockersSection(await personContext(ctx, founder.id));
      const theirs = await getMyOpenBlockersSection(await personContext(ctx, coFounder.id));

      expect(mine.cards.map((card) => card.blockerId)).toEqual([newer.blockerId, older.blockerId]);
      expect(mine.cards).toMatchObject([
        {
          headline: 'Newer',
          sharingChoice: 'without_name',
          topic: {
            id: 'first-customer',
            broadName: 'Sales',
            specificName: 'First paying customer',
          },
          standing: { kind: 'waiting' },
          postedAt: daysAgo(ctx, 1),
          bestAnswers: [],
        },
        { headline: 'Older', sharingChoice: 'volta_only', standing: { kind: 'only_volta' } },
      ]);
      expect(mine.slots).toEqual({ openCount: 2, maxOpen: 4, remaining: 2 });
      expect(mine.now).toEqual(ctx.clock.now());
      expect(theirs.cards).toEqual(mine.cards);
    });

    it('says where each blocker stands: asked, then helped', async () => {
      const { founder } = await newCompany();
      const helper = await newCompany();
      const asked = await postBlocker(ctx, founder, { at: daysAgo(ctx, 2) });
      const helped = await postBlocker(ctx, founder, { at: daysAgo(ctx, 1) });
      await asServiceInTest(ctx.db, (sql) =>
        sql.query(
          `insert into network.asks (blocker_id, helper_id, week, asked_at)
           values ($1, $2, '2026-W47', $3)`,
          [asked.blockerId, helper.founder.id, ctx.clock.now().toISOString()],
        ),
      );
      vi.mocked(summariseHelpOnBlockers).mockResolvedValue([
        oneReplyFrom(helper.founder, helped.blockerId),
      ]);
      const person = await personContext(ctx, founder.id);

      const section = await getMyOpenBlockersSection(person);

      expect(summariseHelpOnBlockers).toHaveBeenCalledExactlyOnceWith(person, {
        blockerIds: [helped.blockerId, asked.blockerId],
      });
      expect(section.cards.map((card) => card.standing)).toEqual([
        { kind: 'has_help', replyCount: 1, callOfferCount: 0 },
        { kind: 'asked', askedCount: 1 },
      ]);
    });

    it('puts the best answers of each card’s own topic on it, Only Volta cards included', async () => {
      const { founder } = await newCompany();
      await postBlocker(ctx, founder, {
        topicId: TEST_TOPICS.hiring.id,
        sharingChoice: 'volta_only',
        at: daysAgo(ctx, 2),
      });
      await postBlocker(ctx, founder, { topicId: TEST_TOPICS.grants.id, at: daysAgo(ctx, 1) });
      const answer = {
        answerId: randomUUID(),
        whatHelped: 'Paid a contractor for the first month.',
        topic: TEST_TOPICS.hiring,
        sharedOn: '2026-11-02',
      };
      vi.mocked(listBestAnswersForTopics).mockResolvedValue([
        { topicId: TEST_TOPICS.hiring.id, answers: [answer] },
      ]);
      const person = await personContext(ctx, founder.id);

      const section = await getMyOpenBlockersSection(person);

      expect(listBestAnswersForTopics).toHaveBeenCalledExactlyOnceWith(person, {
        topicIds: ['grants', 'hiring'],
      });
      expect(section.cards.map((card) => card.bestAnswers)).toEqual([[], [answer]]);
    });

    it('shows another company’s founder, a founder off the pilot list and staff nothing', async () => {
      const { company, founder } = await newCompany();
      await postBlocker(ctx, founder, { sharingChoice: 'with_name' });
      const outsider = await newCompany();
      const offThePilot = await insertFounder(ctx, company, { onPilotList: false });
      const staff = await insertStaff(ctx);

      for (const person of [outsider.founder, offThePilot, staff]) {
        const section = await getMyOpenBlockersSection(await personContext(ctx, person.id));
        expect(section.cards).toEqual([]);
      }
    });
  });

  describe('getMyBlocker', () => {
    it('shows an open blocker as posted, with where it stands and who could be named as helping', async () => {
      const { founder } = await newCompany();
      const helper = await newCompany();
      const posted = await postBlocker(ctx, founder, {
        originalText: 'Acme Robotics went quiet on us.',
        wording: 'A large customer went quiet on us.',
      });
      vi.mocked(summariseHelpOnBlockers).mockResolvedValue([
        oneReplyFrom(helper.founder, posted.blockerId),
      ]);

      const result = await getMyBlocker(await personContext(ctx, founder.id), {
        blockerId: posted.blockerId,
      });

      expect(result).toMatchObject({
        ok: true,
        value: {
          blockerId: posted.blockerId,
          wording: 'A large customer went quiet on us.',
          status: 'open',
          standing: { kind: 'has_help', replyCount: 1, callOfferCount: 0 },
          outcome: null,
          helpers: [{ personId: helper.founder.id, fullName: helper.founder.fullName }],
        },
      });
      // The founder's original text is not part of the view (spec 01 G-13).
      expect(JSON.stringify(result)).not.toContain('Acme Robotics');
    });

    it('shows a closed blocker with how it ended and nothing about replies', async () => {
      const { founder } = await newCompany();
      const helper = await newCompany();
      const posted = await postBlocker(ctx, founder);
      await sendReply(ctx, helper.founder, posted.blockerId);
      ctx.clock.advance(1);
      await closeBlocker(ctx, founder, posted.blockerId, {
        status: 'solved_with_help',
        helpedByPersonId: helper.founder.id,
        whatHelped: 'A one-page summary for procurement.',
        shareWhatHelped: true,
      });

      const result = await getMyBlocker(await personContext(ctx, founder.id), {
        blockerId: posted.blockerId,
      });

      expect(result).toMatchObject({
        ok: true,
        value: {
          status: 'solved_with_help',
          standing: null,
          helpers: [],
          outcome: {
            finalStatus: 'solved_with_help',
            closedAt: ctx.clock.now(),
            helpedByName: helper.founder.fullName,
            whatHelped: 'A one-page summary for procurement.',
            isWhatHelpedShared: true,
          },
        },
      });
      expect(summariseHelpOnBlockers).not.toHaveBeenCalled();
    });

    it('finds nothing for another company’s blocker, shared or Only Volta, nor for staff', async () => {
      const { founder } = await newCompany();
      const shared = await postBlocker(ctx, founder, { sharingChoice: 'with_name' });
      const voltaOnly = await postBlocker(ctx, founder, { sharingChoice: 'volta_only' });
      const outsider = await personContext(ctx, (await newCompany()).founder.id);
      const staff = await personContext(ctx, (await insertStaff(ctx)).id);

      const results = [
        await getMyBlocker(outsider, { blockerId: shared.blockerId }),
        await getMyBlocker(outsider, { blockerId: voltaOnly.blockerId }),
        await getMyBlocker(staff, { blockerId: shared.blockerId }),
        await getMyBlocker(outsider, { blockerId: randomUUID() }),
        await getMyBlocker(outsider, { blockerId: 'not-an-id' }),
      ];

      for (const result of results) {
        expect(result).toMatchObject({
          ok: false,
          error: { code: 'not_found', reason: 'blocker_not_found' },
        });
      }
    });
  });

  describe('listPastBlockers', () => {
    it('lists the company’s ended blockers, most recently closed first, and never a conversation', async () => {
      const { company, founder } = await newCompany();
      const coFounder = await insertFounder(ctx, company);
      const helper = await newCompany();
      const first = await postBlocker(ctx, founder, { headline: 'Closed first' });
      const second = await postBlocker(ctx, founder, { headline: 'Closed second' });
      await postBlocker(ctx, founder, { headline: 'Still open' });
      await sendReply(ctx, helper.founder, first.blockerId, 'A reply nobody should see here.');
      ctx.clock.advance(1);
      await closeBlocker(ctx, founder, first.blockerId, { status: 'no_longer_priority' });
      ctx.clock.advance(1);
      await closeBlocker(ctx, founder, second.blockerId, {
        whatHelped: 'Asked for a smaller order.',
      });

      const past = await listPastBlockers(await personContext(ctx, coFounder.id));

      expect(past).toMatchObject([
        {
          blockerId: second.blockerId,
          headline: 'Closed second',
          topic: { id: 'first-customer' },
          outcome: {
            finalStatus: 'solved',
            helpedByName: null,
            whatHelped: 'Asked for a smaller order.',
            isWhatHelpedShared: false,
          },
        },
        {
          blockerId: first.blockerId,
          headline: 'Closed first',
          outcome: { finalStatus: 'no_longer_priority', whatHelped: null },
        },
      ]);
      expect(Object.keys(past[0] ?? {}).sort()).toEqual([
        'blockerId',
        'headline',
        'outcome',
        'topic',
      ]);
      expect(JSON.stringify(past)).not.toContain('A reply nobody should see here.');
    });

    it('shows another company’s founder and staff nothing', async () => {
      const { founder } = await newCompany();
      const posted = await postBlocker(ctx, founder, { sharingChoice: 'with_name' });
      await closeBlocker(ctx, founder, posted.blockerId);
      const outsider = await newCompany();
      const staff = await insertStaff(ctx);

      expect(await listPastBlockers(await personContext(ctx, outsider.founder.id))).toEqual([]);
      expect(await listPastBlockers(await personContext(ctx, staff.id))).toEqual([]);
    });
  });

  describe('getBlockersFormSection', () => {
    it('lists the open blockers oldest first and marks the ones that need a status this month', async () => {
      const { founder } = await newCompany();
      const helper = await newCompany();
      const untouched = await postBlocker(ctx, founder, { at: daysAgo(ctx, 50) });
      const tappedThisMonth = await postBlocker(ctx, founder, { at: daysAgo(ctx, 45) });
      const tappedLastMonth = await postBlocker(ctx, founder, { at: daysAgo(ctx, 44) });
      await markStillStuck(ctx, founder, tappedThisMonth.blockerId, daysAgo(ctx, 4));
      await markStillStuck(ctx, founder, tappedLastMonth.blockerId, daysAgo(ctx, 30));
      vi.mocked(summariseHelpOnBlockers).mockResolvedValue([
        oneReplyFrom(helper.founder, untouched.blockerId),
      ]);

      const view = await getBlockersFormSection(await personContext(ctx, founder.id), {
        updateMonth: THIS_MONTH,
      });

      expect(view).toMatchObject({
        updateMonth: THIS_MONTH,
        openBlockers: [
          {
            blockerId: untouched.blockerId,
            needsStatusTap: true,
            postedAt: daysAgo(ctx, 50),
            helpers: [{ personId: helper.founder.id }],
          },
          { blockerId: tappedThisMonth.blockerId, needsStatusTap: false, helpers: [] },
          { blockerId: tappedLastMonth.blockerId, needsStatusTap: true },
        ],
        slots: { openCount: 3, maxOpen: 4, remaining: 1 },
      });
    });

    it('counts a month in Atlantic time: a tap late on 30 Nov in Halifax is November’s (E2)', async () => {
      const { founder } = await newCompany();
      const posted = await postBlocker(ctx, founder, { at: daysAgo(ctx, 45) });
      // 30 Nov, 22:00 in Halifax, which is already 1 Dec in UTC.
      await markStillStuck(ctx, founder, posted.blockerId, new Date('2026-12-01T02:00:00.000Z'));
      const person = await personContext(ctx, founder.id);

      const november = await getBlockersFormSection(person, { updateMonth: '2026-11' });
      const december = await getBlockersFormSection(person, { updateMonth: '2026-12' });

      expect(november?.openBlockers).toMatchObject([{ needsStatusTap: false }]);
      expect(december?.openBlockers).toMatchObject([{ needsStatusTap: true }]);
    });

    it('is not shown to staff, to a founder off the pilot list, or while the off switch is set', async () => {
      const { founder } = await newCompany();
      const offThePilot = await insertFounder(ctx, await insertCompany(ctx), {
        onPilotList: false,
      });
      const staff = await insertStaff(ctx);
      const offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
      const input = { updateMonth: THIS_MONTH };

      expect(await getBlockersFormSection(await personContext(ctx, staff.id), input)).toBeNull();
      expect(
        await getBlockersFormSection(await personContext(ctx, offThePilot.id), input),
      ).toBeNull();
      expect(
        await getBlockersFormSection(await personContext(offCtx, founder.id), input),
      ).toBeNull();
      expect(await getNetworkDashboardCard(await personContext(ctx, staff.id))).toBeNull();
      expect(await getNetworkDashboardCard(await personContext(ctx, offThePilot.id))).toBeNull();
      expect(await getNetworkDashboardCard(await personContext(offCtx, founder.id))).toBeNull();
    });
  });

  describe('getNetworkDashboardCard', () => {
    it('shows the count, the open blockers with a reply at once, and the waiting questions', async () => {
      const { founder } = await newCompany();
      const helper = await newCompany();
      const posted = await postBlocker(ctx, founder, { headline: 'Buyer went quiet' });
      const question = {
        offerId: randomUUID(),
        blockerId: posted.blockerId,
        headline: 'Buyer went quiet',
        helperFirstName: 'Mei',
        currentAnswer: null,
      };
      vi.mocked(countBeenThereBlockers).mockResolvedValue(2);
      vi.mocked(listMyDidYouTalkQuestions).mockResolvedValue([question]);
      vi.mocked(summariseHelpOnBlockers).mockResolvedValue([
        oneReplyFrom(helper.founder, posted.blockerId),
      ]);

      const card = await getNetworkDashboardCard(await personContext(ctx, founder.id));

      expect(card).toEqual({
        beenThereCount: 2,
        openBlockers: [
          {
            blockerId: posted.blockerId,
            headline: 'Buyer went quiet',
            standing: { kind: 'has_help', replyCount: 1, callOfferCount: 0 },
          },
        ],
        didYouTalkQuestions: [question],
      });
    });
  });

  describe('the weekly job’s two reads', () => {
    it('lists open blockers posted before this month that have had no status this month', async () => {
      const jobCtx = await createTestContext();
      try {
        await insertStartingTopics(jobCtx);
        const founder = await insertFounder(jobCtx, await insertCompany(jobCtx));
        const waiting = await postBlocker(jobCtx, founder, {
          at: daysAgo(jobCtx, 40),
          headline: 'Waiting',
          sharingChoice: 'volta_only',
        });
        const tapped = await postBlocker(jobCtx, founder, { at: daysAgo(jobCtx, 39) });
        const closed = await postBlocker(jobCtx, founder, { at: daysAgo(jobCtx, 38) });
        await postBlocker(jobCtx, founder, { at: daysAgo(jobCtx, 2) });
        await markStillStuck(jobCtx, founder, tapped.blockerId, daysAgo(jobCtx, 3));
        await closeBlocker(jobCtx, founder, closed.blockerId);

        const awaiting = await listBlockersAwaitingStatusForJob(jobCtx);

        expect(awaiting).toEqual([
          {
            blockerId: waiting.blockerId,
            founderId: founder.id,
            headline: 'Waiting',
            postedAt: daysAgo(jobCtx, 40),
          },
        ]);
      } finally {
        await jobCtx.db.close();
      }
    });

    it('starts a new month of waiting at midnight in Halifax, not in UTC (E2)', async () => {
      // 30 Nov, 22:00 in Halifax: 1 Dec in UTC, and still November for the email.
      const jobCtx = await createTestContext({ now: '2026-12-01T02:00:00.000Z' });
      try {
        await insertStartingTopics(jobCtx);
        const founder = await insertFounder(jobCtx, await insertCompany(jobCtx));
        const postedInNovember = await postBlocker(jobCtx, founder, {
          at: new Date('2026-11-10T12:00:00.000Z'),
        });
        const tappedTonight = await postBlocker(jobCtx, founder, {
          at: new Date('2026-10-10T12:00:00.000Z'),
        });
        await markStillStuck(jobCtx, founder, tappedTonight.blockerId);

        const onTheLastEvening = await listBlockersAwaitingStatusForJob(jobCtx);
        // Two hours later it is 1 Dec in Halifax too: both now wait for December's status.
        jobCtx.clock.set('2026-12-01T04:00:00.000Z');
        const afterMidnight = await listBlockersAwaitingStatusForJob(jobCtx);

        expect(onTheLastEvening).toEqual([]);
        expect(afterMidnight.map((blocker) => blocker.blockerId).sort()).toEqual(
          [postedInNovember.blockerId, tappedTonight.blockerId].sort(),
        );
      } finally {
        await jobCtx.db.close();
      }
    });

    it('reads headlines with the founder each belongs to, open or closed, and leaves unknown ids out', async () => {
      const { founder } = await newCompany();
      const open = await postBlocker(ctx, founder, { headline: 'Open one', at: daysAgo(ctx, 2) });
      const closed = await postBlocker(ctx, founder, {
        headline: 'Closed one',
        sharingChoice: 'volta_only',
        at: daysAgo(ctx, 1),
      });
      await closeBlocker(ctx, founder, closed.blockerId);

      const headlines = await listOwnBlockerHeadlinesForJob(ctx, {
        blockerIds: [closed.blockerId, open.blockerId, open.blockerId, randomUUID(), 'not-an-id'],
      });

      expect(headlines).toEqual([
        { blockerId: open.blockerId, founderId: founder.id, headline: 'Open one', isOpen: true },
        {
          blockerId: closed.blockerId,
          founderId: founder.id,
          headline: 'Closed one',
          isOpen: false,
        },
      ]);
      expect(await listOwnBlockerHeadlinesForJob(ctx, { blockerIds: [] })).toEqual([]);
    });
  });

  describe('the row rules behind the screens', () => {
    it('lets another founder read neither the blocker, its status log nor its outcome', async () => {
      const { founder } = await newCompany();
      const posted = await postBlocker(ctx, founder, { sharingChoice: 'with_name' });
      await markStillStuck(ctx, founder, posted.blockerId);
      ctx.clock.advance(1);
      await closeBlocker(ctx, founder, posted.blockerId, { whatHelped: 'A private line.' });
      const outsider = await newCompany();

      const seen = await asPersonInTest(ctx.db, outsider.founder.id, async (sql) => ({
        blockers: await sql.query(`select b.id from network.blockers b where b.id = $1`, [
          posted.blockerId,
        ]),
        log: await sql.query(
          `select l.id from network.blocker_status_log l where l.blocker_id = $1`,
          [posted.blockerId],
        ),
        outcomes: await sql.query(`select o.id from network.outcomes o where o.blocker_id = $1`, [
          posted.blockerId,
        ]),
      }));

      expect(seen).toEqual({ blockers: [], log: [], outcomes: [] });
    });
  });
});
