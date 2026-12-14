/**
 * A helper's answer to an ask, against a real (in-memory) database (F7; spec 03 R13 to R15; spec
 * 07 A1.3, A1.7, A1.9; ASSUMPTIONS H3, H4):
 *
 *   answerAsk          the signed-in helper, about one blocker (called by the help feature)
 *   findAskForLink     what the "Not this time" Confirm page shows; changes nothing
 *   answerAskFromLink  "Not this time" from the email, with no login, after the link was verified
 *
 * Each test builds its own asker, helper and blocker, so the tests share one database.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { answerAsk, answerAskFromLink, findAskForLink } from '@/features/matching';
import { addDays } from '@/lib/clock';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest } from '../../support/database';
import {
  closeBlocker,
  insertAsk,
  insertCoach,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  type TestPerson,
} from '../../support/factories';

import { readAsk, readAsksSentCount, takeOffPilotList } from './matching-fixtures';

// Answering an ask never reads a setting. The settings feature is another builder's, so it is
// replaced here and must not be reached (CONTRACTS section 0, rule 3).
vi.mock('@/features/settings', () => ({
  listDigestPreferencesForJob: () => {
    throw new Error('Answering an ask must not read the settings.');
  },
}));

interface AskScene {
  readonly asker: TestPerson;
  readonly helper: TestPerson;
  readonly blockerId: string;
  readonly askId: string;
}

describe("a helper's answer to an ask", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  async function newFounder(): Promise<TestPerson> {
    return (await insertCompanyWithFounder(ctx)).founder;
  }

  /** An open blocker shared without a name, and one founder of another company asked about it. */
  async function buildAskScene(): Promise<AskScene> {
    const asker = await newFounder();
    const helper = await newFounder();
    const { blockerId } = await postBlocker(ctx, asker);
    const askId = await insertAsk(ctx, blockerId, helper);
    return { asker, helper, blockerId, askId };
  }

  describe('answerAsk: the signed-in helper', () => {
    it('records "I can help" on the helper\'s own ask, at the time of the clock', async () => {
      const { helper, blockerId, askId } = await buildAskScene();

      const result = await answerAsk(await personContext(ctx, helper.id), {
        blockerId,
        answer: 'can_help',
      });

      expect(result).toEqual({ ok: true, value: { hadAsk: true, answer: 'can_help' } });
      expect(await readAsk(ctx, askId)).toMatchObject({
        answer: 'can_help',
        answeredAt: ctx.clock.now(),
      });
    });

    it('is not an error when the helper has no ask about the blocker: they came from the board', async () => {
      const { blockerId, askId } = await buildAskScene();
      const fromTheBoard = await newFounder();

      const result = await answerAsk(await personContext(ctx, fromTheBoard.id), {
        blockerId,
        answer: 'can_help',
      });

      expect(result).toEqual({ ok: true, value: { hadAsk: false, answer: 'none' } });
      expect(await readAsk(ctx, askId)).toMatchObject({ answer: 'none', answeredAt: null });
    });

    it('lets "Not this time" become "I can help" after signing in (H4)', async () => {
      const { helper, blockerId, askId } = await buildAskScene();
      const asHelper = await personContext(ctx, helper.id);
      await answerAsk(asHelper, { blockerId, answer: 'not_this_time' });

      const result = await answerAsk(asHelper, { blockerId, answer: 'can_help' });

      expect(result).toEqual({ ok: true, value: { hadAsk: true, answer: 'can_help' } });
      expect((await readAsk(ctx, askId)).answer).toBe('can_help');
    });

    it('never takes "I can help" back (ask_already_answered)', async () => {
      const { helper, blockerId, askId } = await buildAskScene();
      const asHelper = await personContext(ctx, helper.id);
      await answerAsk(asHelper, { blockerId, answer: 'can_help' });

      const result = await answerAsk(asHelper, { blockerId, answer: 'not_this_time' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'ask_already_answered' },
      });
      expect((await readAsk(ctx, askId)).answer).toBe('can_help');
    });

    it('keeps the first time when the same answer is given again', async () => {
      const { helper, blockerId, askId } = await buildAskScene();
      const firstTime = ctx.clock.now();
      await answerAsk(await personContext(ctx, helper.id), { blockerId, answer: 'can_help' });
      const laterCtx = await createTestContext({ db: ctx.db, now: addDays(firstTime, 2) });

      const result = await answerAsk(await personContext(laterCtx, helper.id), {
        blockerId,
        answer: 'can_help',
      });

      expect(result).toEqual({ ok: true, value: { hadAsk: true, answer: 'can_help' } });
      expect((await readAsk(ctx, askId)).answeredAt).toEqual(firstTime);
    });

    it("cannot answer another founder's ask: only the helper's own ask is touched", async () => {
      const { asker, blockerId, askId } = await buildAskScene();
      const stranger = await newFounder();

      const asStranger = await answerAsk(await personContext(ctx, stranger.id), {
        blockerId,
        answer: 'not_this_time',
      });
      const asAsker = await answerAsk(await personContext(ctx, asker.id), {
        blockerId,
        answer: 'can_help',
      });

      expect(asStranger).toEqual({ ok: true, value: { hadAsk: false, answer: 'none' } });
      expect(asAsker).toEqual({ ok: true, value: { hadAsk: false, answer: 'none' } });
      expect(await readAsk(ctx, askId)).toMatchObject({ answer: 'none', answeredAt: null });
    });

    it("cannot answer for the helper as the helper's co-founder, a member of staff or a coach", async () => {
      const asker = await newFounder();
      const { company, founder: helper } = await insertCompanyWithFounder(ctx);
      const coFounder = await insertFounder(ctx, company);
      const { blockerId } = await postBlocker(ctx, asker);
      const askId = await insertAsk(ctx, blockerId, helper);
      const wrongPeople = [coFounder, await insertStaff(ctx), await insertCoach(ctx)];

      for (const wrongPerson of wrongPeople) {
        const result = await answerAsk(await personContext(ctx, wrongPerson.id), {
          blockerId,
          answer: 'not_this_time',
        });
        const visible = await asPersonInTest(ctx.db, wrongPerson.id, (sql) =>
          sql.query<{ id: string }>(`select a.id from network.asks a where a.id = $1`, [askId]),
        );

        expect(result).toEqual({ ok: true, value: { hadAsk: false, answer: 'none' } });
        expect(visible).toEqual([]);
      }
      expect(await readAsk(ctx, askId)).toMatchObject({ answer: 'none', answeredAt: null });
    });

    it('touches only their own ask when two founders were asked about one blocker (E4; Laura 20 Nov, L3)', async () => {
      const { helper: first, blockerId, askId: firstAskId } = await buildAskScene();
      const second = await newFounder();
      const secondAskId = await insertAsk(ctx, blockerId, second);

      const result = await answerAsk(await personContext(ctx, second.id), {
        blockerId,
        answer: 'can_help',
      });
      const visibleToSecond = await asPersonInTest(ctx.db, second.id, (sql) =>
        sql.query<{ helper_id: string }>(
          `select a.helper_id from network.asks a where a.blocker_id = $1`,
          [blockerId],
        ),
      );

      expect(result).toEqual({ ok: true, value: { hadAsk: true, answer: 'can_help' } });
      expect((await readAsk(ctx, secondAskId)).answer).toBe('can_help');
      expect(await readAsk(ctx, firstAskId)).toMatchObject({ answer: 'none', answeredAt: null });
      // The second founder cannot tell that someone was asked before them, or who (spec 03 R15).
      expect(visibleToSecond).toEqual([{ helper_id: second.id }]);
      expect(first.id).not.toBe(second.id);
    });

    it('changes nothing for a founder who no longer has the network (I3)', async () => {
      const { helper, blockerId, askId } = await buildAskScene();
      await takeOffPilotList(ctx, helper);

      const result = await answerAsk(await personContext(ctx, helper.id), {
        blockerId,
        answer: 'can_help',
      });

      expect(result).toEqual({ ok: true, value: { hadAsk: false, answer: 'none' } });
      expect((await readAsk(ctx, askId)).answer).toBe('none');
    });

    it('refuses a blocker id or an answer that is not one (invalid_input)', async () => {
      const { helper, blockerId, askId } = await buildAskScene();
      const asHelper = await personContext(ctx, helper.id);

      const badId = await answerAsk(asHelper, { blockerId: 'not-an-id', answer: 'can_help' });
      const badAnswer = await answerAsk(asHelper, {
        blockerId,
        // What a direct POST could send: `none` is not an answer a person can give.
        answer: 'none' as 'can_help',
      });

      expect(badId).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(badAnswer).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect((await readAsk(ctx, askId)).answer).toBe('none');
    });

    it('reads any id the database reads as a uuid, whatever its version digit', async () => {
      const { helper } = await buildAskScene();
      // A fixed id as seeded data may write one: a uuid to Postgres, though not a version 4.
      const fixedId = '00000000-0000-0000-0000-00000000b10c';

      const result = await answerAsk(await personContext(ctx, helper.id), {
        blockerId: fixedId,
        answer: 'can_help',
      });

      expect(result).toEqual({ ok: true, value: { hadAsk: false, answer: 'none' } });
    });
  });

  describe('findAskForLink: what the "Not this time" Confirm page shows', () => {
    it('gives the ask the link names, and changes nothing (spec 07 A1.7)', async () => {
      const { helper, blockerId, askId } = await buildAskScene();

      const state = await findAskForLink(ctx, { askId, helperId: helper.id });

      expect(state).toEqual({ askId, blockerId, answer: 'none', canStillAnswer: true });
      expect(await readAsk(ctx, askId)).toMatchObject({ answer: 'none', answeredAt: null });
    });

    it('shows an answer already on record, which may still be confirmed again (H4)', async () => {
      const { helper, askId } = await buildAskScene();
      await answerAskFromLink(ctx, { askId, helperId: helper.id });

      const state = await findAskForLink(ctx, { askId, helperId: helper.id });

      expect(state).toMatchObject({ answer: 'not_this_time', canStillAnswer: true });
    });

    it("gives nothing for another founder's ask, or for ids that are not ids", async () => {
      const { asker, askId } = await buildAskScene();
      const stranger = await newFounder();

      expect(await findAskForLink(ctx, { askId, helperId: stranger.id })).toBeNull();
      expect(await findAskForLink(ctx, { askId, helperId: asker.id })).toBeNull();
      expect(await findAskForLink(ctx, { askId: randomUUID(), helperId: stranger.id })).toBeNull();
      expect(await findAskForLink(ctx, { askId: 'not-an-id', helperId: stranger.id })).toBeNull();
      expect(await findAskForLink(ctx, { askId, helperId: 'not-an-id' })).toBeNull();
    });

    it('says the link no longer acts once the blocker has closed (H3)', async () => {
      const { asker, helper, blockerId, askId } = await buildAskScene();
      await closeBlocker(ctx, asker, blockerId);

      const state = await findAskForLink(ctx, { askId, helperId: helper.id });

      expect(state).toEqual({ askId, blockerId, answer: 'none', canStillAnswer: false });
    });

    it('says the link no longer acts once the helper said "I can help" (H4)', async () => {
      const { helper, blockerId, askId } = await buildAskScene();
      await answerAsk(await personContext(ctx, helper.id), { blockerId, answer: 'can_help' });

      const state = await findAskForLink(ctx, { askId, helperId: helper.id });

      expect(state).toEqual({ askId, blockerId, answer: 'can_help', canStillAnswer: false });
    });
  });

  describe('answerAskFromLink: "Not this time" from the email, with no login', () => {
    it('records "Not this time" at the time of the clock', async () => {
      const { helper, askId } = await buildAskScene();

      const result = await answerAskFromLink(ctx, { askId, helperId: helper.id });

      expect(result).toEqual({ ok: true, value: { hadAsk: true, answer: 'not_this_time' } });
      expect(await readAsk(ctx, askId)).toMatchObject({
        answer: 'not_this_time',
        answeredAt: ctx.clock.now(),
      });
    });

    it('does nothing more: nobody is told and the asker sees no change (spec 03 R15)', async () => {
      const { asker, helper, blockerId, askId } = await buildAskScene();
      ctx.connections.email.clear();

      await answerAskFromLink(ctx, { askId, helperId: helper.id });

      expect(ctx.connections.email.sent).toEqual([]);
      expect(await readAsksSentCount(ctx, blockerId)).toBe(1);
      // All the asker can read of the asks is that count: the ask itself is the helper's alone.
      const visibleToAsker = await asPersonInTest(ctx.db, asker.id, (sql) =>
        sql.query<{ id: string }>(`select a.id from network.asks a where a.blocker_id = $1`, [
          blockerId,
        ]),
      );
      expect(visibleToAsker).toEqual([]);
    });

    it('changes nothing when Confirm is pressed twice (spec 07 A1.9)', async () => {
      const { helper, askId } = await buildAskScene();
      const firstTime = ctx.clock.now();
      await answerAskFromLink(ctx, { askId, helperId: helper.id });
      const laterCtx = await createTestContext({ db: ctx.db, now: addDays(firstTime, 1) });

      const again = await answerAskFromLink(laterCtx, { askId, helperId: helper.id });

      expect(again).toEqual({ ok: true, value: { hadAsk: true, answer: 'not_this_time' } });
      expect((await readAsk(ctx, askId)).answeredAt).toEqual(firstTime);
    });

    it("refuses a link made for one founder on another founder's ask (ask_not_found)", async () => {
      const { asker, askId } = await buildAskScene();
      const stranger = await newFounder();

      const asStranger = await answerAskFromLink(ctx, { askId, helperId: stranger.id });
      const asAsker = await answerAskFromLink(ctx, { askId, helperId: asker.id });

      expect(asStranger).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'ask_not_found' },
      });
      expect(asAsker).toMatchObject({ ok: false, error: { reason: 'ask_not_found' } });
      expect(await readAsk(ctx, askId)).toMatchObject({ answer: 'none', answeredAt: null });
    });

    it('answers ask_not_found for an ask nobody has and for ids that are not ids', async () => {
      const { helper, askId } = await buildAskScene();

      const unknown = await answerAskFromLink(ctx, { askId: randomUUID(), helperId: helper.id });
      const badAskId = await answerAskFromLink(ctx, { askId: 'not-an-id', helperId: helper.id });
      const badHelperId = await answerAskFromLink(ctx, { askId, helperId: 'not-an-id' });

      for (const result of [unknown, badAskId, badHelperId]) {
        expect(result).toMatchObject({ ok: false, error: { reason: 'ask_not_found' } });
      }
    });

    it("leaves the other founder's ask alone when two were asked about one blocker (Laura 20 Nov, L3)", async () => {
      const { helper: first, blockerId, askId: firstAskId } = await buildAskScene();
      const second = await newFounder();
      const secondAskId = await insertAsk(ctx, blockerId, second);

      const result = await answerAskFromLink(ctx, { askId: secondAskId, helperId: second.id });
      const withTheOthersAsk = await answerAskFromLink(ctx, {
        askId: firstAskId,
        helperId: second.id,
      });

      expect(result).toEqual({ ok: true, value: { hadAsk: true, answer: 'not_this_time' } });
      expect(withTheOthersAsk).toMatchObject({ ok: false, error: { reason: 'ask_not_found' } });
      expect((await readAsk(ctx, secondAskId)).answer).toBe('not_this_time');
      expect(await readAsk(ctx, firstAskId)).toMatchObject({
        helperId: first.id,
        answer: 'none',
        answeredAt: null,
      });
    });

    it('no longer acts once the blocker has closed (ask_closed, H3)', async () => {
      const { asker, helper, blockerId, askId } = await buildAskScene();
      await closeBlocker(ctx, asker, blockerId);

      const result = await answerAskFromLink(ctx, { askId, helperId: helper.id });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'ask_closed' },
      });
      expect((await readAsk(ctx, askId)).answer).toBe('none');
    });

    it('never takes "I can help" back (ask_already_answered, H4)', async () => {
      const { helper, blockerId, askId } = await buildAskScene();
      await answerAsk(await personContext(ctx, helper.id), { blockerId, answer: 'can_help' });

      const result = await answerAskFromLink(ctx, { askId, helperId: helper.id });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'ask_already_answered' },
      });
      expect((await readAsk(ctx, askId)).answer).toBe('can_help');
    });

    it('gives refusals whose wording names no founder and quotes no blocker (privacy rule 6)', async () => {
      const { asker, helper, blockerId, askId } = await buildAskScene();
      await closeBlocker(ctx, asker, blockerId);

      const result = await answerAskFromLink(ctx, { askId, helperId: helper.id });

      if (result.ok) throw new Error('Expected the closed blocker to refuse the answer.');
      expect(result.error.message).not.toContain(asker.fullName);
      expect(result.error.message).not.toContain(helper.fullName);
      expect(result.error.message).not.toContain('Enterprise buyer');
    });
  });
});
