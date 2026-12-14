/**
 * The monthly update's ONE final save (spec 08 A3: S6 to S9, "the Submit path at the top of what
 * gets tested"; spec 02 A5.3, D2 step 8; ASSUMPTIONS B1, B10, B12, D3).
 *
 * Runs `submitUpdateWithBlockers` on a real (in-memory) database as the founder, so the save
 * function, its triggers and the row rules all apply. The features it calls are replaced by
 * plain data of their contract's types: the tidy step's signed offer and the help feature's
 * facts. The month is the matching feature's own (`atlanticMonthOf`, E2), not a stand-in.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { submitUpdateWithBlockers } from '@/features/blockers/service';
import { readNewTopicOffer } from '@/features/tidy';
import { appError } from '@/lib/errors';
import { err, ok } from '@/lib/result';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  insertTopic,
  markStillStuck,
  mergeTopic,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import {
  cardInput,
  cardWithoutChoice,
  countRows,
  daysAgo,
  readStoredBlockers,
  solved,
  stillStuck,
  THIS_MONTH,
} from './blockers-fixtures';

vi.mock('@/features/tidy', () => ({ tidyBlockers: vi.fn(), readNewTopicOffer: vi.fn() }));
vi.mock('@/features/help', () => ({
  summariseHelpOnBlockers: vi.fn(() => Promise.resolve([])),
  listMyDidYouTalkQuestions: vi.fn(() => Promise.resolve([])),
}));
vi.mock('@/features/board', () => ({
  listBestAnswersForTopics: vi.fn(() => Promise.resolve([])),
  countBeenThereBlockers: vi.fn(() => Promise.resolve(0)),
}));

const ANSWERS = { wins: 'Signed a second pilot.', focus: 'Closing the round.' };

describe('the monthly update’s final save', () => {
  let ctx: TestContext;

  /** A new company with one founder on the pilot list: every test starts from its own. */
  async function newCompany(): Promise<{ company: TestCompany; founder: TestPerson }> {
    const company = await insertCompany(ctx);
    return { company, founder: await insertFounder(ctx, company) };
  }

  function submitAs(founder: TestPerson, input: Parameters<typeof submitUpdateWithBlockers>[1]) {
    return personContext(ctx, founder.id).then((person) => submitUpdateWithBlockers(person, input));
  }

  async function readUpdateAnswers(companyId: string): Promise<unknown> {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ answers: unknown }>(
        `select u.answers from os.monthly_updates u where u.company_id = $1 and u.month = $2`,
        [companyId, THIS_MONTH],
      ),
    );
    return rows[0]?.answers ?? null;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  beforeEach(() => {
    vi.mocked(readNewTopicOffer).mockReset();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('one save, all or nothing', () => {
    it('saves the status taps, the new blockers and the update together', async () => {
      const { company, founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      const card = cardInput({ sharingChoice: 'with_name' });

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [solved(old.blockerId)],
        newBlockers: [card],
      });

      expect(result).toMatchObject({
        ok: true,
        value: {
          savedBlockers: [
            {
              blockerId: card.id,
              wasNew: true,
              topic: { id: 'b2b-enterprise', broadName: 'Sales' },
              topicWasAdded: false,
            },
          ],
          statusTapsApplied: 1,
          updateWasRecorded: true,
        },
      });
      const stored = await readStoredBlockers(ctx, company.id);
      expect(stored.map((blocker) => blocker.status)).toEqual(['solved', 'open']);
      expect(stored[1]).toMatchObject({
        id: card.id,
        updateMonth: THIS_MONTH,
        originalText: card.originalText,
        wording: card.wording,
        sharingChoice: 'with_name',
      });
      expect(await readUpdateAnswers(company.id)).toEqual(ANSWERS);
    });

    it('saves nothing at all when one part fails part-way', async () => {
      const other = await newCompany();
      const taken = await postBlocker(ctx, other.founder);
      const { company, founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      vi.mocked(readNewTopicOffer).mockResolvedValue(
        ok({ broadName: 'Operations', specificName: 'Customs paperwork', example: null }),
      );
      const before = await countRows(ctx);

      // The tap and the first card (with its new topic) are fine. The second card's id belongs
      // to another company's blocker, which the database refuses after the others were written.
      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [solved(old.blockerId)],
        newBlockers: [
          cardInput({ topic: { kind: 'offered_new', offerToken: 'signed-offer' } }),
          cardInput({ id: taken.blockerId }),
        ],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'blocker_id_taken' },
      });
      expect(await countRows(ctx)).toEqual(before);
      expect((await readStoredBlockers(ctx, company.id)).map((one) => one.status)).toEqual([
        'open',
      ]);
      expect(await readUpdateAnswers(company.id)).toBeNull();
    });

    it('makes no copy when Submit is pressed a second time', async () => {
      const { company, founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      const stuck = await postBlocker(ctx, founder, { at: daysAgo(ctx, 39) });
      const input = {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [solved(old.blockerId), stillStuck(stuck.blockerId)],
        newBlockers: [cardInput(), cardInput({ sharingChoice: 'volta_only' as const })],
      };

      const first = await submitAs(founder, input);
      const afterFirst = await countRows(ctx);
      const second = await submitAs(founder, input);

      expect(first).toMatchObject({ ok: true, value: { statusTapsApplied: 2 } });
      expect(second).toMatchObject({
        ok: true,
        value: {
          savedBlockers: [{ wasNew: false }, { wasNew: false }],
          statusTapsApplied: 0,
          updateWasRecorded: true,
        },
      });
      expect(await countRows(ctx)).toEqual(afterFirst);
      expect(await readStoredBlockers(ctx, company.id)).toHaveLength(4);
    });

    it('saves nothing when the database refuses a card the schema let through', async () => {
      const { company, founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      const before = await countRows(ctx);

      // G16: an id that carries its own time (a version 7 uuid) reads as an id, so only the
      // database's constraint refuses it, after the tap and the first card were written.
      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [solved(old.blockerId)],
        newBlockers: [cardInput(), cardInput({ id: '018f4e2a-7b3c-7abc-8def-0123456789ab' })],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'blockers_id_is_not_time_ordered' },
      });
      // Privacy rule 6: the message is the feature's own, not the database's, which names the row.
      expect(JSON.stringify(result)).not.toContain('Acme Robotics');
      expect(await countRows(ctx)).toEqual(before);
      expect((await readStoredBlockers(ctx, company.id)).map((one) => one.status)).toEqual([
        'open',
      ]);
      expect(await readUpdateAnswers(company.id)).toBeNull();
    });

    it('stores a headline and a "Would help" line on one line, whatever a direct request sends', async () => {
      const { company, founder } = await newCompany();
      const before = await countRows(ctx);
      const save = { updateMonth: THIS_MONTH, updateAnswers: ANSWERS, statusTaps: [] };

      const withControlCharacter = await submitAs(founder, {
        ...save,
        newBlockers: [cardInput({ headline: 'Buyer gone quiet\u0007' })],
      });
      const nothingSavedYet = await countRows(ctx);
      const withLineBreaks = await submitAs(founder, {
        ...save,
        newBlockers: [
          cardInput({
            headline: 'Enterprise buyer\r\nhas gone quiet',
            wouldHelp: 'how others got\nprocurement moving',
            sharingChoice: 'with_name',
          }),
        ],
      });

      expect(withControlCharacter).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(nothingSavedYet).toEqual(before);
      expect(withLineBreaks).toMatchObject({ ok: true });
      const stored = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ headline: string; would_help: string | null }>(
          `select s.headline, s.would_help
           from network.shared_blockers s
           join network.blockers b on b.id = s.blocker_id
           where b.company_id = $1`,
          [company.id],
        ),
      );
      expect(stored).toEqual([
        {
          headline: 'Enterprise buyer has gone quiet',
          would_help: 'how others got procurement moving',
        },
      ]);
    });

    it('saves an update that has no new blocker and no open one', async () => {
      const { company, founder } = await newCompany();

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [],
      });

      expect(result).toMatchObject({
        ok: true,
        value: { savedBlockers: [], updateWasRecorded: true },
      });
      expect(await readUpdateAnswers(company.id)).toEqual(ANSWERS);
    });

    it('saves the blockers and says so when a co-founder’s update was already in', async () => {
      const { company, founder } = await newCompany();
      const coFounder = await insertFounder(ctx, company);
      await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [],
      });

      const result = await submitAs(coFounder, {
        updateMonth: THIS_MONTH,
        updateAnswers: { wins: 'A different answer.' },
        statusTaps: [],
        newBlockers: [cardInput()],
      });

      expect(result).toMatchObject({
        ok: true,
        value: { savedBlockers: [{ wasNew: true }], updateWasRecorded: false },
      });
      expect(await readStoredBlockers(ctx, company.id)).toHaveLength(1);
      expect(await readUpdateAnswers(company.id)).toEqual(ANSWERS);
    });
  });

  describe('the required status taps', () => {
    it('refuses an update that leaves an open blocker without a status, and saves nothing', async () => {
      const { company, founder } = await newCompany();
      await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      const before = await countRows(ctx);

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardInput()],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'status_tap_missing' },
      });
      expect(await countRows(ctx)).toEqual(before);
      expect(await readUpdateAnswers(company.id)).toBeNull();
    });

    it('asks for no tap on a blocker that already had a status this month', async () => {
      const { founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      await markStillStuck(ctx, founder, old.blockerId, daysAgo(ctx, 5));

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [],
      });

      expect(result).toMatchObject({ ok: true, value: { statusTapsApplied: 0 } });
    });

    it('counts a tap made late on the month’s last evening in Halifax for that month’s update (E2)', async () => {
      const { founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      // 30 Nov, 22:00 in Halifax, which is already 1 Dec in UTC.
      await markStillStuck(ctx, founder, old.blockerId, new Date('2026-12-01T02:00:00.000Z'));
      const noTaps = { updateAnswers: ANSWERS, statusTaps: [], newBlockers: [] };

      const forDecember = await submitAs(founder, { ...noTaps, updateMonth: '2026-12' });
      const forNovember = await submitAs(founder, { ...noTaps, updateMonth: THIS_MONTH });

      expect(forDecember).toMatchObject({ ok: false, error: { reason: 'status_tap_missing' } });
      expect(forNovember).toMatchObject({ ok: true, value: { statusTapsApplied: 0 } });
    });

    it('keeps a blocker open on "Still stuck" and logs the tap with the update’s month', async () => {
      const { company, founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [stillStuck(old.blockerId)],
        newBlockers: [],
      });

      expect(result).toMatchObject({ ok: true, value: { statusTapsApplied: 1 } });
      expect((await readStoredBlockers(ctx, company.id))[0]?.status).toBe('open');
      const logged = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ status: string; update_month: string | null }>(
          `select l.status, l.update_month from network.blocker_status_log l where l.blocker_id = $1`,
          [old.blockerId],
        ),
      );
      expect(logged).toEqual([{ status: 'still_stuck', update_month: THIS_MONTH }]);
    });

    it('refuses a tap on another company’s blocker and saves nothing', async () => {
      const other = await newCompany();
      const theirs = await postBlocker(ctx, other.founder);
      const { founder } = await newCompany();
      const before = await countRows(ctx);

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [solved(theirs.blockerId)],
        newBlockers: [cardInput()],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('refuses "who helped" naming someone who did not help on that blocker', async () => {
      const bystander = await newCompany();
      const { founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      const before = await countRows(ctx);

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [
          {
            blockerId: old.blockerId,
            status: 'solved_with_help',
            tapId: randomUUID(),
            outcome: {
              helpedByPersonId: bystander.founder.id,
              whatHelped: null,
              shareWhatHelped: false,
            },
          },
        ],
        newBlockers: [],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'helped_by_not_a_helper' },
      });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('records who helped and shares the "What helped?" line the founder chose to share', async () => {
      const helper = await newCompany();
      const { founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: daysAgo(ctx, 40) });
      await sendReply(ctx, helper.founder, old.blockerId);

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [
          {
            blockerId: old.blockerId,
            status: 'solved_with_help',
            tapId: randomUUID(),
            outcome: {
              helpedByPersonId: helper.founder.id,
              whatHelped: '  Sent procurement a one-page summary.  ',
              shareWhatHelped: true,
            },
          },
        ],
        newBlockers: [],
      });

      expect(result).toMatchObject({ ok: true, value: { statusTapsApplied: 1 } });
      const outcomes = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ helped_by_person_id: string; what_helped: string; shared: string | null }>(
          `select o.helped_by_person_id, o.what_helped, a.what_helped as shared
           from network.outcomes o
           left join network.shared_answers a on a.outcome_id = o.id
           where o.blocker_id = $1`,
          [old.blockerId],
        ),
      );
      expect(outcomes).toEqual([
        {
          helped_by_person_id: helper.founder.id,
          what_helped: 'Sent procurement a one-page summary.',
          shared: 'Sent procurement a one-page summary.',
        },
      ]);
    });
  });

  describe('the cap of 4 open blockers', () => {
    it('refuses a fifth open blocker and saves nothing', async () => {
      const { founder } = await newCompany();
      const open = [];
      for (let posted = 0; posted < 3; posted += 1) open.push(await postBlocker(ctx, founder));
      const before = await countRows(ctx);

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: open.map((one) => stillStuck(one.blockerId)),
        newBlockers: [cardInput(), cardInput()],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_cap_reached' },
      });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('lets a final status in the same update free the slot a new blocker needs', async () => {
      const { company, founder } = await newCompany();
      const open = [];
      for (let posted = 0; posted < 4; posted += 1) open.push(await postBlocker(ctx, founder));
      const [first, ...rest] = open;
      if (first === undefined) throw new Error('No blocker was posted.');

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [solved(first.blockerId), ...rest.map((one) => stillStuck(one.blockerId))],
        newBlockers: [cardInput()],
      });

      expect(result).toMatchObject({ ok: true, value: { savedBlockers: [{ wasNew: true }] } });
      const statuses = (await readStoredBlockers(ctx, company.id)).map((one) => one.status);
      expect(statuses.filter((status) => status === 'open')).toHaveLength(4);
    });

    it('counts an Only Volta blocker towards the cap', async () => {
      const { founder } = await newCompany();
      const open = [];
      for (let posted = 0; posted < 4; posted += 1) {
        open.push(await postBlocker(ctx, founder, { sharingChoice: 'volta_only' }));
      }

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: open.map((one) => stillStuck(one.blockerId)),
        newBlockers: [cardInput()],
      });

      expect(result).toMatchObject({ ok: false, error: { reason: 'blocker_cap_reached' } });
    });
  });

  describe('the sharing choice and the lock', () => {
    it('refuses a card that has no sharing choice', async () => {
      const { founder } = await newCompany();
      const before = await countRows(ctx);

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardWithoutChoice()],
      });

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('shows an Only Volta blocker to no other founder', async () => {
      const { founder } = await newCompany();
      const reader = await newCompany();
      const card = cardInput({ sharingChoice: 'volta_only' });
      await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [card],
      });

      const seen = await asPersonInTest(ctx.db, reader.founder.id, async (sql) => ({
        shared: await sql.query(
          `select s.blocker_id from network.shared_blockers s where s.blocker_id = $1`,
          [card.id],
        ),
        base: await sql.query(`select b.id from network.blockers b where b.id = $1`, [card.id]),
      }));
      const sharedRows = await asServiceInTest(ctx.db, (sql) =>
        sql.query(`select s.blocker_id from network.shared_blockers s where s.blocker_id = $1`, [
          card.id,
        ]),
      );

      expect(seen).toEqual({ shared: [], base: [] });
      expect(sharedRows).toEqual([]);
    });

    it('puts a name on the shared card only for a blocker shared with a name', async () => {
      const { company, founder } = await newCompany();
      const reader = await newCompany();
      const named = cardInput({ sharingChoice: 'with_name' });
      const unnamed = cardInput({ sharingChoice: 'without_name' });
      await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [named, unnamed],
      });

      const shared = await asPersonInTest(ctx.db, reader.founder.id, (sql) =>
        sql.query<{ blocker_id: string; shown_name: string | null; shown_company: string | null }>(
          `select s.blocker_id, s.shown_name, s.shown_company
           from network.shared_blockers s
           where s.blocker_id = any($1::uuid[])`,
          [[named.id, unnamed.id]],
        ),
      );

      expect(shared).toHaveLength(2);
      expect(shared.find((row) => row.blocker_id === named.id)).toMatchObject({
        shown_name: founder.fullName,
        shown_company: company.name,
      });
      expect(shared.find((row) => row.blocker_id === unnamed.id)).toMatchObject({
        shown_name: null,
        shown_company: null,
      });
    });

    it('never changes a posted blocker: a second save with other words or another audience is skipped', async () => {
      const { company, founder } = await newCompany();
      const card = cardInput({ sharingChoice: 'volta_only' });
      const input = {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [card],
      };
      await submitAs(founder, input);

      const again = await submitAs(founder, {
        ...input,
        newBlockers: [
          {
            ...card,
            wording: 'Different words.',
            sharingChoice: 'with_name',
            topic: { kind: 'listed', topicId: TEST_TOPICS.hiring.id, setBy: 'founder' },
          },
        ],
      });

      expect(again).toMatchObject({
        ok: true,
        value: { savedBlockers: [{ wasNew: false, topic: { id: 'b2b-enterprise' } }] },
      });
      expect(await readStoredBlockers(ctx, company.id)).toMatchObject([
        { wording: card.wording, sharingChoice: 'volta_only', topicId: 'b2b-enterprise' },
      ]);
    });

    it('lets nobody edit a posted blocker straight in the database', async () => {
      const { founder } = await newCompany();
      const posted = await postBlocker(ctx, founder, { sharingChoice: 'volta_only' });

      const asFounder = asPersonInTest(ctx.db, founder.id, (sql) =>
        sql.query(`update network.blockers set sharing_choice = 'with_name' where id = $1`, [
          posted.blockerId,
        ]),
      );
      const asTheService = asServiceInTest(ctx.db, (sql) =>
        sql.query(`update network.blockers set wording = 'Other words' where id = $1`, [
          posted.blockerId,
        ]),
      );

      await expect(asFounder).rejects.toMatchObject({ code: '42501' });
      await expect(asTheService).rejects.toThrow('blocker_is_locked');
    });
  });

  describe('the topic', () => {
    it('refuses a topic that is no longer on the list, and saves nothing', async () => {
      const { founder } = await newCompany();
      const hidden = await insertTopic(ctx, {
        id: `hidden-${randomUUID().slice(0, 8)}`,
        broadName: 'Sales',
        specificName: `Hidden topic ${randomUUID().slice(0, 8)}`,
        isActive: false,
      });
      const before = await countRows(ctx);

      const inactive = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardInput({ topic: { kind: 'listed', topicId: hidden, setBy: 'founder' } })],
      });
      const unknown = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [
          cardInput({ topic: { kind: 'listed', topicId: 'no-such-topic', setBy: 'founder' } }),
        ],
      });

      expect(inactive).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'topic_not_found' },
      });
      expect(unknown).toMatchObject({ ok: false, error: { reason: 'topic_not_found' } });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('refuses a card whose topic Volta staff merged away after the preview, and saves nothing', async () => {
      const { founder } = await newCompany();
      const staff = await insertStaff(ctx);
      const merged = await insertTopic(ctx, {
        id: `added-${randomUUID().slice(0, 8)}`,
        broadName: 'Talent and team',
        specificName: `Added topic ${randomUUID().slice(0, 8)}`,
        origin: 'added',
      });
      const card = cardInput({ topic: { kind: 'listed', topicId: merged, setBy: 'founder' } });
      const input = {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [card],
      };
      // L5: the page was opened, and its cards made, before the merge.
      await mergeTopic(ctx, staff, merged, TEST_TOPICS.hiring.id);
      const before = await countRows(ctx);

      const refused = await submitAs(founder, input);
      const afterRefusal = await countRows(ctx);
      const pickedAgain = await submitAs(founder, {
        ...input,
        newBlockers: [
          { ...card, topic: { kind: 'listed', topicId: TEST_TOPICS.hiring.id, setBy: 'founder' } },
        ],
      });

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'topic_not_found' },
      });
      expect(afterRefusal).toEqual(before);
      // The founder picks another topic on the same card, and it goes in under the same id.
      expect(pickedAgain).toMatchObject({
        ok: true,
        value: { savedBlockers: [{ blockerId: card.id, wasNew: true, topic: { id: 'hiring' } }] },
      });
    });

    it('adds a new topic only from the tidy step’s signed offer, read for this founder', async () => {
      const { company, founder } = await newCompany();
      vi.mocked(readNewTopicOffer).mockResolvedValue(
        ok({ broadName: 'Operations', specificName: 'Export licences', example: null }),
      );
      const card = cardInput({
        topic: { kind: 'offered_new', offerToken: 'signed-offer' },
        sharingChoice: 'volta_only',
      });

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [card],
      });

      expect(readNewTopicOffer).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ person: expect.objectContaining({ personId: founder.id }) }),
        { offerToken: 'signed-offer' },
      );
      expect(result).toMatchObject({
        ok: true,
        value: {
          savedBlockers: [
            {
              topic: { broadName: 'Operations', specificName: 'Export licences' },
              topicWasAdded: true,
            },
          ],
        },
      });
      expect(await readStoredBlockers(ctx, company.id)).toMatchObject([{ topicSetBy: 'ai' }]);
    });

    it('passes on the tidy step’s refusal of an offer, and saves nothing', async () => {
      const { founder } = await newCompany();
      vi.mocked(readNewTopicOffer).mockResolvedValue(
        err(appError('invalid_input', 'new_topic_offer_invalid', 'That topic cannot be used.')),
      );
      const before = await countRows(ctx);

      const result = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardInput({ topic: { kind: 'offered_new', offerToken: 'forged' } })],
      });

      expect(result).toMatchObject({ ok: false, error: { reason: 'new_topic_offer_invalid' } });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('puts two founders who accept the same new topic into one topic', async () => {
      const first = await newCompany();
      const second = await newCompany();
      vi.mocked(readNewTopicOffer)
        .mockResolvedValueOnce(
          ok({ broadName: 'Operations', specificName: 'Warehouse leases', example: null }),
        )
        .mockResolvedValueOnce(
          ok({ broadName: 'operations', specificName: ' warehouse  LEASES', example: null }),
        );
      const submitNew = (founder: TestPerson) =>
        submitAs(founder, {
          updateMonth: THIS_MONTH,
          updateAnswers: ANSWERS,
          statusTaps: [],
          newBlockers: [cardInput({ topic: { kind: 'offered_new', offerToken: 'signed-offer' } })],
        });

      const firstResult = await submitNew(first.founder);
      const secondResult = await submitNew(second.founder);

      expect(firstResult).toMatchObject({
        ok: true,
        value: { savedBlockers: [{ topicWasAdded: true }] },
      });
      expect(secondResult).toMatchObject({
        ok: true,
        value: {
          savedBlockers: [{ topicWasAdded: false, topic: { specificName: 'Warehouse leases' } }],
        },
      });
    });
  });

  describe('who may save', () => {
    it('refuses staff, a coach and a founder who is not on the pilot list', async () => {
      const staff = await insertStaff(ctx);
      const coach = await insertCoach(ctx);
      const offThePilot = await insertFounder(ctx, await insertCompany(ctx), {
        onPilotList: false,
      });
      const before = await countRows(ctx);
      const empty = {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [],
      };

      const asStaff = await submitAs(staff, empty);
      const asCoach = await submitAs(coach, empty);
      const asOffThePilot = await submitAs(offThePilot, empty);

      expect(asStaff).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'founders_only' },
      });
      expect(asCoach).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(asOffThePilot).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_not_enabled' },
      });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('refuses a request that is not shaped as the form sends it', async () => {
      const { founder } = await newCompany();
      const before = await countRows(ctx);

      const badMonth = await submitAs(founder, {
        updateMonth: 'November',
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [],
      });
      const blockerTextAsAnAnswer = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: { 'network-blocker-1': 'An unfinished blocker.' },
        statusTaps: [],
        newBlockers: [],
      });
      const sameCardTwice = cardInput();
      const twice = await submitAs(founder, {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [sameCardTwice, sameCardTwice],
      });

      expect(badMonth).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(blockerTextAsAnAnswer).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(twice).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await countRows(ctx)).toEqual(before);
    });
  });
});
