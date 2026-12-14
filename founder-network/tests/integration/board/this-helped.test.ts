/**
 * "This helped" on an answer in Find help, against a real (in-memory) database (Preksha, 30 Nov;
 * ASSUMPTIONS F7): marking, taking the mark back, pressing twice, the count across founders, the
 * founder's own company's answers, who is refused, and that the count never names anyone.
 *
 * The services are called as each person, so the row rules apply. The Server Action is run end
 * to end without Next.js: the app's `action()` is rebuilt over the test context and
 * `revalidatePath` is recorded instead of run. What the database itself refuses, tried straight
 * in SQL, is `./this-helped-row-rules.test.ts`.
 */

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import {
  listAnswersForFindHelp,
  markAnswerHelpful,
  type FindHelpAnswer,
  type MarkAnswerHelpfulInput,
} from '@/features/board';
import { markAnswerHelpfulAction } from '@/features/board/actions';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { daysAgo } from './board-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as TestContext | null,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('@/app-context/action', async (importOriginal) => {
  const original = await importOriginal<typeof ActionModule>();
  return {
    ...original,
    action: original.createActionBuilder(() => {
      if (contexts.current === null) throw new Error('The test has not set its context yet.');
      return Promise.resolve(contexts.current);
    }),
  };
});

const NEWER_ANSWER = 'Asked the programme officer for a call instead of waiting.';
const OLDER_ANSWER = 'Paid a contractor for a two-week trial before making an offer.';
const LUMEN_ANSWER = 'Sent a one-page security summary before the review.';

/** One stored mark, as the service reads it: what a write really left behind. */
interface StoredMark {
  readonly personId: string;
  readonly markedAt: string;
}

describe('"This helped" on an answer (F7)', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let lumen: TestCompany;
  let mei: TestPerson;
  let meiCoFounder: TestPerson;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;
  let coach: TestPerson;
  let newerAnswerId: string;
  let olderAnswerId: string;
  let lumenAnswerId: string;

  /** A founder of a new company, with the network. */
  async function newFounder(): Promise<TestPerson> {
    return insertFounder(ctx, await insertCompany(ctx));
  }

  /** Posts a blocker as `founder`, solves it and shares its "What helped?" line; its answer id. */
  async function shareAnswer(
    founder: TestPerson,
    whatHelped: string,
    sharedDaysAgo: number,
  ): Promise<string> {
    const posted = await postBlocker(ctx, founder, {
      topicId: TEST_TOPICS.grants.id,
      at: daysAgo(ctx, sharedDaysAgo + 20),
    });
    await closeBlocker(ctx, founder, posted.blockerId, {
      whatHelped,
      shareWhatHelped: true,
      at: daysAgo(ctx, sharedDaysAgo),
    });
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ outcome_id: string }>(
        `select outcome_id from network.shared_answers where what_helped = $1`,
        [whatHelped],
      ),
    );
    const [row] = rows;
    if (row === undefined) throw new Error('The answer was not shared.');
    return row.outcome_id;
  }

  async function mark(
    person: TestPerson,
    input: MarkAnswerHelpfulInput,
  ): ReturnType<typeof markAnswerHelpful> {
    return markAnswerHelpful(await personContext(ctx, person.id), input);
  }

  async function findHelpAnswer(person: TestPerson, answerId: string): Promise<FindHelpAnswer> {
    const list = await listAnswersForFindHelp(await personContext(ctx, person.id), {
      topicId: null,
    });
    const answer = list.answers.find((candidate) => candidate.answerId === answerId);
    if (answer === undefined) throw new Error('Find help does not list that answer.');
    return answer;
  }

  function readStoredMarks(answerId: string): Promise<StoredMark[]> {
    return asServiceInTest(ctx.db, async (sql) => {
      const rows = await sql.query<{ person_id: string; marked_at: Date | string }>(
        `select person_id, marked_at from network.answer_helpful_marks
         where outcome_id = $1 order by person_id`,
        [answerId],
      );
      return rows.map((row) => ({
        personId: row.person_id,
        markedAt: new Date(row.marked_at).toISOString(),
      }));
    });
  }

  /** Takes every mark off every answer, as the service, so each test starts from none. */
  function removeAllMarks(): Promise<unknown> {
    return asServiceInTest(ctx.db, (sql) => sql.query(`delete from network.answer_helpful_marks`));
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);

    lumen = await insertCompany(ctx, { name: 'Lumen Health' });
    mei = await insertFounder(ctx, lumen, { fullName: 'Mei Tanaka' });
    meiCoFounder = await insertFounder(ctx, lumen, { fullName: 'Jonas Ekberg' });
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);

    const sam = await newFounder();
    newerAnswerId = await shareAnswer(sam, NEWER_ANSWER, 2);
    olderAnswerId = await shareAnswer(sam, OLDER_ANSWER, 9);
    lumenAnswerId = await shareAnswer(mei, LUMEN_ANSWER, 5);
  });

  beforeEach(async () => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(revalidatePath).mockClear();
    await removeAllMarks();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('Find help', () => {
    it('shows every other company’s answer with no mark and no count before anyone presses', async () => {
      const viewer = await newFounder();

      expect((await findHelpAnswer(viewer, newerAnswerId)).helpful).toEqual({
        kind: 'can_mark',
        count: 0,
        isMarkedByMe: false,
      });
    });

    it('shows the founder’s own company’s answer with its count and no way to mark it', async () => {
      await mark(await newFounder(), { answerId: lumenAnswerId, isHelpful: true });

      for (const founder of [mei, meiCoFounder]) {
        expect((await findHelpAnswer(founder, lumenAnswerId)).helpful).toEqual({
          kind: 'own_company',
          count: 1,
        });
      }
    });

    it('keeps the newest answer first, however many founders marked an older one', async () => {
      const viewer = await newFounder();
      for (let marker = 0; marker < 3; marker += 1) {
        await mark(await newFounder(), { answerId: olderAnswerId, isHelpful: true });
      }

      const list = await listAnswersForFindHelp(await personContext(ctx, viewer.id), {
        topicId: null,
      });

      expect(list.answers.map((answer) => answer.answerId)).toEqual([
        newerAnswerId,
        lumenAnswerId,
        olderAnswerId,
      ]);
      expect(list.answers.map((answer) => answer.helpful.count)).toEqual([0, 0, 3]);
    });
  });

  describe('markAnswerHelpful', () => {
    it('puts the founder’s mark on, with the time from the app’s clock, and gives back the count', async () => {
      const founder = await newFounder();

      const result = await mark(founder, { answerId: newerAnswerId, isHelpful: true });

      expect(result).toEqual({
        ok: true,
        value: { answerId: newerAnswerId, isMarkedByMe: true, count: 1 },
      });
      expect(await readStoredMarks(newerAnswerId)).toEqual([
        { personId: founder.id, markedAt: ctx.clock.now().toISOString() },
      ]);
      expect((await findHelpAnswer(founder, newerAnswerId)).helpful).toEqual({
        kind: 'can_mark',
        count: 1,
        isMarkedByMe: true,
      });
    });

    it('takes the founder’s mark back when pressed again', async () => {
      const founder = await newFounder();
      await mark(founder, { answerId: newerAnswerId, isHelpful: true });

      const result = await mark(founder, { answerId: newerAnswerId, isHelpful: false });

      expect(result).toEqual({
        ok: true,
        value: { answerId: newerAnswerId, isMarkedByMe: false, count: 0 },
      });
      expect(await readStoredMarks(newerAnswerId)).toEqual([]);
    });

    it('keeps one mark when the same press arrives twice, one after the other or together', async () => {
      const founder = await newFounder();

      await mark(founder, { answerId: newerAnswerId, isHelpful: true });
      const again = await mark(founder, { answerId: newerAnswerId, isHelpful: true });
      const together = await Promise.all([
        mark(founder, { answerId: newerAnswerId, isHelpful: true }),
        mark(founder, { answerId: newerAnswerId, isHelpful: true }),
      ]);

      expect(again).toMatchObject({ ok: true, value: { isMarkedByMe: true, count: 1 } });
      expect(together.every((result) => result.ok)).toBe(true);
      expect(await readStoredMarks(newerAnswerId)).toHaveLength(1);
    });

    it('takes nothing more away when "off" arrives twice', async () => {
      const founder = await newFounder();
      const other = await newFounder();
      await mark(other, { answerId: newerAnswerId, isHelpful: true });
      await mark(founder, { answerId: newerAnswerId, isHelpful: true });

      await mark(founder, { answerId: newerAnswerId, isHelpful: false });
      const again = await mark(founder, { answerId: newerAnswerId, isHelpful: false });

      expect(again).toMatchObject({ ok: true, value: { isMarkedByMe: false, count: 1 } });
      expect(await readStoredMarks(newerAnswerId)).toEqual([
        expect.objectContaining({ personId: other.id }),
      ]);
    });

    it('counts every founder who marked the answer, and tells each founder only about their own mark', async () => {
      const [first, second, third, onlyLooking] = [
        await newFounder(),
        await newFounder(),
        await newFounder(),
        await newFounder(),
      ];

      await mark(first, { answerId: olderAnswerId, isHelpful: true });
      await mark(second, { answerId: olderAnswerId, isHelpful: true });
      const lastSave = await mark(third, { answerId: olderAnswerId, isHelpful: true });

      expect(lastSave).toMatchObject({ ok: true, value: { count: 3 } });
      expect((await findHelpAnswer(first, olderAnswerId)).helpful).toEqual({
        kind: 'can_mark',
        count: 3,
        isMarkedByMe: true,
      });
      expect((await findHelpAnswer(onlyLooking, olderAnswerId)).helpful).toEqual({
        kind: 'can_mark',
        count: 3,
        isMarkedByMe: false,
      });
    });

    it('refuses a founder and their co-founder on their own company’s answer, and stores nothing', async () => {
      for (const founder of [mei, meiCoFounder]) {
        const result = await mark(founder, { answerId: lumenAnswerId, isHelpful: true });

        expect(result).toMatchObject({
          ok: false,
          error: { code: 'not_allowed', reason: 'own_company_answer' },
        });
      }
      expect(await readStoredMarks(lumenAnswerId)).toEqual([]);
    });

    it('refuses staff, a coach and a founder who is not on the pilot list, and stores nothing', async () => {
      const refusals = [
        await mark(staff, { answerId: newerAnswerId, isHelpful: true }),
        await mark(coach, { answerId: newerAnswerId, isHelpful: true }),
        await mark(founderOffThePilot, { answerId: newerAnswerId, isHelpful: true }),
      ];

      expect(refusals.map((result) => (result.ok ? 'saved' : result.error.reason))).toEqual([
        'founders_only',
        'founders_only',
        'network_not_enabled',
      ]);
      expect(await readStoredMarks(newerAnswerId)).toEqual([]);
    });

    it('refuses everyone while the off switch is set', async () => {
      const founder = await newFounder();

      const result = await markAnswerHelpful(await personContext(offCtx, founder.id), {
        answerId: newerAnswerId,
        isHelpful: true,
      });

      expect(result).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readStoredMarks(newerAnswerId)).toEqual([]);
    });

    it('cannot take another founder’s mark away: "off" from someone else leaves it on', async () => {
      const markedIt = await newFounder();
      const someoneElse = await newFounder();
      await mark(markedIt, { answerId: newerAnswerId, isHelpful: true });

      const result = await mark(someoneElse, { answerId: newerAnswerId, isHelpful: false });

      expect(result).toMatchObject({ ok: true, value: { isMarkedByMe: false, count: 1 } });
      expect(await readStoredMarks(newerAnswerId)).toEqual([
        expect.objectContaining({ personId: markedIt.id }),
      ]);
    });

    it('says an answer is not found for an unknown id and for something that is not an id', async () => {
      const founder = await newFounder();

      const unknown = await mark(founder, {
        answerId: 'cccccccc-0000-4000-8000-000000000001',
        isHelpful: true,
      });
      const notAnId = await mark(founder, { answerId: 'first-answer', isHelpful: true });

      for (const result of [unknown, notAnId]) {
        expect(result).toMatchObject({
          ok: false,
          error: { code: 'not_found', reason: 'answer_not_found' },
        });
      }
    });

    it('never names who marked an answer: no person id or name in what Find help or a save gives back', async () => {
      const [first, second] = [await newFounder(), await newFounder()];
      await mark(first, { answerId: newerAnswerId, isHelpful: true });

      const saved = await mark(second, { answerId: newerAnswerId, isHelpful: true });
      const list = await listAnswersForFindHelp(await personContext(ctx, mei.id), {
        topicId: null,
      });
      const seen = JSON.stringify([saved, list]);

      for (const person of [first, second]) {
        expect(seen).not.toContain(person.id);
        expect(seen).not.toContain(person.fullName);
        expect(seen).not.toContain(person.email);
      }
      expect(saved.ok && Object.keys(saved.value).sort()).toEqual([
        'answerId',
        'count',
        'isMarkedByMe',
      ]);
      expect(Object.keys((await findHelpAnswer(mei, newerAnswerId)).helpful).sort()).toEqual([
        'count',
        'isMarkedByMe',
        'kind',
      ]);
    });
  });

  describe('markAnswerHelpfulAction', () => {
    it('saves for a founder with the network, and renders no page again', async () => {
      const founder = await newFounder();
      ctx.connections.session.signIn(founder.id);

      const result = await markAnswerHelpfulAction({ answerId: newerAnswerId, isHelpful: true });

      expect(result).toEqual({
        ok: true,
        value: { answerId: newerAnswerId, isMarkedByMe: true, count: 1 },
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a call from nobody signed in, staff, a coach and a founder off the pilot list', async () => {
      const notSignedIn = await markAnswerHelpfulAction({
        answerId: newerAnswerId,
        isHelpful: true,
      });
      const refusals: Awaited<ReturnType<typeof markAnswerHelpfulAction>>[] = [];
      for (const person of [staff, coach, founderOffThePilot]) {
        ctx.connections.session.signIn(person.id);
        refusals.push(await markAnswerHelpfulAction({ answerId: newerAnswerId, isHelpful: true }));
      }

      expect(notSignedIn).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(refusals).toMatchObject([
        { ok: false, error: { reason: 'founders_only' } },
        { ok: false, error: { reason: 'founders_only' } },
        { ok: false, error: { reason: 'network_not_enabled' } },
      ]);
      expect(await readStoredMarks(newerAnswerId)).toEqual([]);
    });

    it('refuses an argument without the state wanted, or asking to "toggle"', async () => {
      ctx.connections.session.signIn((await newFounder()).id);

      const results = [
        await markAnswerHelpfulAction({ answerId: newerAnswerId }),
        await markAnswerHelpfulAction({ answerId: newerAnswerId, isHelpful: 'toggle' }),
        await markAnswerHelpfulAction({ answerId: 'first-answer', isHelpful: true }),
        await markAnswerHelpfulAction(newerAnswerId),
      ];

      for (const result of results) {
        expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      }
      expect(await readStoredMarks(newerAnswerId)).toEqual([]);
    });

    it('refuses the founder’s own company’s answer with a message safe to show', async () => {
      ctx.connections.session.signIn(mei.id);

      const result = await markAnswerHelpfulAction({ answerId: lumenAnswerId, isHelpful: true });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'not_allowed',
          reason: 'own_company_answer',
          message: 'You cannot mark an answer from your own company.',
        },
      });
    });
  });
});
