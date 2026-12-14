/**
 * "How can I help?" against a real (in-memory) database: which cards a founder sees, in which
 * group and order, what a card can and cannot carry, the tab's number, and "I've been through
 * this" (F12; spec 03 R19 to R28; ASSUMPTIONS F1 to F3, G16; privacy rules 1 and 2).
 *
 * The board every test reads is posted once, in `beforeAll`. A test that changes something does
 * it as a founder of its own, made for that test, so no test depends on another.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { countBeenThereBlockers, getHelpBoard, tapBeenThere } from '@/features/board';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertBeenThereHistory,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { blockerIdEnding, daysAgo, readStoredBeenThere } from './board-fixtures';

const NAMED_HIRING = blockerIdEnding(1);
const UNNAMED_B2B = blockerIdEnding(2);
const UNNAMED_GRANTS = blockerIdEnding(3);
const OLDER_GRANTS = blockerIdEnding(4);
const VOLTA_ONLY_CASHFLOW = blockerIdEnding(5);
const CLOSED_FIRST_CUSTOMER = blockerIdEnding(6);
const OWN_COMPANYS_HIRING = blockerIdEnding(7);
const UNKNOWN_BLOCKER = blockerIdEnding(99);

const ORIGINAL_TEXT_MARK = 'ORIGINAL-TEXT';

describe('the "How can I help?" board', () => {
  let ctx: TestContext;
  let viewerCompany: TestCompany;
  let viewer: TestPerson;
  let coFounder: TestPerson;
  let lumen: TestCompany;
  let mei: TestPerson;
  let tidewrack: TestCompany;
  let sam: TestPerson;
  let noor: TestPerson;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;
  let coach: TestPerson;

  /** A founder of a new company, who sees the whole board and has been through nothing. */
  async function newViewer(): Promise<TestPerson> {
    return insertFounder(ctx, await insertCompany(ctx));
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);

    viewerCompany = await insertCompany(ctx, { name: 'Brightwater AI' });
    viewer = await insertFounder(ctx, viewerCompany, { fullName: 'Priya Raman' });
    coFounder = await insertFounder(ctx, viewerCompany, { fullName: 'Lucas Brandt' });
    lumen = await insertCompany(ctx, { name: 'Lumen Health' });
    mei = await insertFounder(ctx, lumen, { fullName: 'Mei Tanaka' });
    tidewrack = await insertCompany(ctx, { name: 'Tidewrack Labs' });
    sam = await insertFounder(ctx, tidewrack, { fullName: 'Sam Oduya' });
    noor = await insertFounder(ctx, await insertCompany(ctx, { name: 'Kelpline Systems' }), {
      fullName: 'Noor Haddad',
    });
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);

    // Shared today. The card with the LOWER id is posted EARLIER in the day, so an order by the
    // time of day would put it second (G16).
    await postBlocker(ctx, mei, {
      id: NAMED_HIRING,
      topicId: TEST_TOPICS.hiring.id,
      sharingChoice: 'with_name',
      headline: 'First engineering hire keeps falling through',
      wouldHelp: 'how others closed their first hire',
      originalText: `${ORIGINAL_TEXT_MARK} our first hire at Lumen Health fell through twice`,
      at: daysAgo(ctx, 0, 9),
    });
    await postBlocker(ctx, sam, {
      id: UNNAMED_GRANTS,
      topicId: TEST_TOPICS.grants.id,
      sharingChoice: 'without_name',
      headline: 'Grant decision is three months late',
      wouldHelp: null,
      originalText: `${ORIGINAL_TEXT_MARK} Tidewrack Labs is waiting on a grant`,
      at: daysAgo(ctx, 0, 14),
    });
    // Shared two days ago, by the founder who also shared a card with her name.
    await postBlocker(ctx, mei, {
      id: UNNAMED_B2B,
      topicId: TEST_TOPICS.b2bEnterprise.id,
      sharingChoice: 'without_name',
      headline: 'Enterprise buyer has gone quiet after a pilot',
      wouldHelp: 'how others got procurement moving again',
      originalText: `${ORIGINAL_TEXT_MARK} Acme Robotics has had our bid for five months`,
      at: daysAgo(ctx, 2),
    });
    // Shared yesterday, on the same topic as today's grants card.
    await postBlocker(ctx, noor, {
      id: OLDER_GRANTS,
      topicId: TEST_TOPICS.grants.id,
      sharingChoice: 'without_name',
      headline: 'Which grant to apply for first',
      at: daysAgo(ctx, 1),
    });
    // Never on anyone's board: Only Volta, closed, and (for the viewer) their own company's.
    await postBlocker(ctx, sam, {
      id: VOLTA_ONLY_CASHFLOW,
      topicId: TEST_TOPICS.cashflow.id,
      sharingChoice: 'volta_only',
      headline: 'Two months of runway left',
      at: daysAgo(ctx, 1),
    });
    await postBlocker(ctx, noor, {
      id: CLOSED_FIRST_CUSTOMER,
      topicId: TEST_TOPICS.firstCustomer.id,
      sharingChoice: 'with_name',
      headline: 'Nobody will pay for the pilot',
      at: daysAgo(ctx, 5),
    });
    await closeBlocker(ctx, noor, CLOSED_FIRST_CUSTOMER, { at: daysAgo(ctx, 3) });
    await postBlocker(ctx, coFounder, {
      id: OWN_COMPANYS_HIRING,
      topicId: TEST_TOPICS.hiring.id,
      sharingChoice: 'without_name',
      headline: 'Cannot match big-company salaries',
      at: daysAgo(ctx, 0, 10),
    });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('getHelpBoard', () => {
    it('lists other founders’ open shared blockers by day, newest first, then by id', async () => {
      const board = await getHelpBoard(await personContext(ctx, viewer.id));

      expect(board.beenThere).toEqual([]);
      expect(board.rest.map((card) => card.blockerId)).toEqual([
        NAMED_HIRING,
        UNNAMED_GRANTS,
        OLDER_GRANTS,
        UNNAMED_B2B,
      ]);
    });

    it('gives a card its headline, wording, "Would help" line, topic and the day it was shared', async () => {
      const board = await getHelpBoard(await personContext(ctx, viewer.id));

      expect(board.rest.find((card) => card.blockerId === UNNAMED_B2B)).toEqual({
        blockerId: UNNAMED_B2B,
        headline: 'Enterprise buyer has gone quiet after a pilot',
        // The wording as shared, which the board's search reads (11 Dec). Never the original text.
        wording: 'A large customer has had our bid for five months. How do we close it?',
        wouldHelp: 'how others got procurement moving again',
        topic: {
          id: 'b2b-enterprise',
          broadName: 'Sales',
          specificName: 'B2B and enterprise sales',
        },
        author: { kind: 'unnamed' },
        sharedOn: '2026-11-18',
      });
    });

    it('gives a card with no "Would help" line a null one', async () => {
      const board = await getHelpBoard(await personContext(ctx, viewer.id));

      expect(board.rest.find((card) => card.blockerId === UNNAMED_GRANTS)?.wouldHelp).toBeNull();
    });

    it('carries name and company on a card shared with a name', async () => {
      const board = await getHelpBoard(await personContext(ctx, viewer.id));

      expect(board.rest.find((card) => card.blockerId === NAMED_HIRING)?.author).toEqual({
        kind: 'named',
        fullName: 'Mei Tanaka',
        companyName: 'Lumen Health',
      });
    });

    it('carries no name on a card shared without one, even from a founder who named another', async () => {
      const board = await getHelpBoard(await personContext(ctx, viewer.id));
      const unnamed = board.rest.filter((card) => card.blockerId !== NAMED_HIRING);

      expect(unnamed.map((card) => card.author)).toEqual([
        { kind: 'unnamed' },
        { kind: 'unnamed' },
        { kind: 'unnamed' },
      ]);
      // Sam and Noor shared nothing with a name: nothing on the board can say who they are.
      const everything = JSON.stringify(board);
      expect(everything).not.toContain('Sam Oduya');
      expect(everything).not.toContain('Tidewrack Labs');
      expect(everything).not.toContain('Noor Haddad');
      expect(everything).not.toContain('Kelpline Systems');
    });

    it('never returns original text, a founder id or a company id', async () => {
      const board = await getHelpBoard(await personContext(ctx, viewer.id));
      const everything = JSON.stringify(board);

      for (const card of board.rest) {
        expect(Object.keys(card).sort()).toEqual([
          'author',
          'blockerId',
          'headline',
          'sharedOn',
          'topic',
          'wording',
          'wouldHelp',
        ]);
      }
      expect(everything).not.toContain(ORIGINAL_TEXT_MARK);
      expect(everything).not.toContain('Acme Robotics');
      for (const person of [mei, sam, noor]) expect(everything).not.toContain(person.id);
      for (const company of [lumen, tidewrack]) expect(everything).not.toContain(company.id);
    });

    it('never shows an Only Volta blocker, not even to a founder who has been through its topic', async () => {
      const helper = await newViewer();
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.cashflow.id);
      const helperCtx = await personContext(ctx, helper.id);

      const board = await getHelpBoard(helperCtx);
      const shownIds = [...board.beenThere, ...board.rest].map((card) => card.blockerId);

      expect(shownIds).not.toContain(VOLTA_ONLY_CASHFLOW);
      expect(JSON.stringify(board)).not.toContain('Two months of runway left');
      expect(await countBeenThereBlockers(helperCtx)).toBe(0);
    });

    it('never shows a founder their own company’s blockers', async () => {
      const ownBoard = await getHelpBoard(await personContext(ctx, coFounder.id));
      const coFoundersBoard = await getHelpBoard(await personContext(ctx, viewer.id));
      const meisBoard = await getHelpBoard(await personContext(ctx, mei.id));

      expect(ownBoard.rest.map((card) => card.blockerId)).not.toContain(OWN_COMPANYS_HIRING);
      expect(coFoundersBoard.rest.map((card) => card.blockerId)).not.toContain(OWN_COMPANYS_HIRING);
      expect(meisBoard.rest.map((card) => card.blockerId)).toEqual([
        UNNAMED_GRANTS,
        OWN_COMPANYS_HIRING,
        OLDER_GRANTS,
      ]);
    });

    it('drops a blocker from the board once it is closed', async () => {
      const board = await getHelpBoard(await personContext(ctx, viewer.id));

      expect(board.rest.map((card) => card.blockerId)).not.toContain(CLOSED_FIRST_CUSTOMER);
    });

    it('puts blockers on a specific topic the founder has been through first, newest first', async () => {
      const helper = await newViewer();
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.grants.id, { source: 'tapped' });

      const board = await getHelpBoard(await personContext(ctx, helper.id));

      expect(board.beenThere.map((card) => card.blockerId)).toEqual([UNNAMED_GRANTS, OLDER_GRANTS]);
      expect(board.rest.map((card) => card.blockerId)).toEqual([
        NAMED_HIRING,
        OWN_COMPANYS_HIRING,
        UNNAMED_B2B,
      ]);
    });

    it('counts a topic the founder solved or replied on as been through, not only a tap', async () => {
      const solver = await newViewer();
      const solved = await postBlocker(ctx, solver, {
        topicId: TEST_TOPICS.hiring.id,
        sharingChoice: 'volta_only',
        at: daysAgo(ctx, 4),
      });
      await closeBlocker(ctx, solver, solved.blockerId, { status: 'solved', at: daysAgo(ctx, 3) });
      const replier = await newViewer();
      await sendReply(ctx, replier, UNNAMED_B2B);

      const solversBoard = await getHelpBoard(await personContext(ctx, solver.id));
      const repliersBoard = await getHelpBoard(await personContext(ctx, replier.id));

      expect(solversBoard.beenThere.map((card) => card.blockerId)).toEqual([
        NAMED_HIRING,
        OWN_COMPANYS_HIRING,
      ]);
      expect(repliersBoard.beenThere.map((card) => card.blockerId)).toEqual([UNNAMED_B2B]);
    });

    it('decides the top group on the specific topic, never the broad one', async () => {
      const helper = await newViewer();
      // "First paying customer" sits under Sales, as "B2B and enterprise sales" does.
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.firstCustomer.id);

      const board = await getHelpBoard(await personContext(ctx, helper.id));

      expect(board.beenThere).toEqual([]);
      expect(board.rest.map((card) => card.blockerId)).toContain(UNNAMED_B2B);
    });

    it('is empty for a founder the network is not switched on for', async () => {
      const board = await getHelpBoard(await personContext(ctx, founderOffThePilot.id));

      expect(board).toEqual({ beenThere: [], rest: [] });
    });

    it('is empty for staff and coaches: the board is a founder’s page', async () => {
      expect(await getHelpBoard(await personContext(ctx, staff.id))).toEqual({
        beenThere: [],
        rest: [],
      });
      expect(await getHelpBoard(await personContext(ctx, coach.id))).toEqual({
        beenThere: [],
        rest: [],
      });
    });
  });

  describe('countBeenThereBlockers', () => {
    it('is the size of the "You’ve been there" group', async () => {
      const helper = await newViewer();
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.grants.id);
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.hiring.id, { source: 'replied' });
      const helperCtx = await personContext(ctx, helper.id);

      const board = await getHelpBoard(helperCtx);

      expect(board.beenThere).toHaveLength(4);
      expect(await countBeenThereBlockers(helperCtx)).toBe(4);
    });

    it('counts a topic once however many ways the founder came to it', async () => {
      const helper = await newViewer();
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.grants.id, { source: 'solved' });
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.grants.id, { source: 'tapped' });
      const helperCtx = await personContext(ctx, helper.id);

      expect((await getHelpBoard(helperCtx)).beenThere).toHaveLength(2);
      expect(await countBeenThereBlockers(helperCtx)).toBe(2);
    });

    it('is 0 at launch, for staff, and for a founder without the network', async () => {
      expect(await countBeenThereBlockers(await personContext(ctx, viewer.id))).toBe(0);
      expect(await countBeenThereBlockers(await personContext(ctx, staff.id))).toBe(0);
      expect(await countBeenThereBlockers(await personContext(ctx, founderOffThePilot.id))).toBe(0);
    });
  });

  describe('tapBeenThere', () => {
    it('records the card’s own topic and blocker, at the clock’s time', async () => {
      const helper = await newViewer();

      const result = await tapBeenThere(await personContext(ctx, helper.id), {
        blockerId: UNNAMED_GRANTS,
      });

      expect(result).toEqual({
        ok: true,
        value: {
          topic: {
            id: 'grants',
            broadName: 'Funding and fundraising',
            specificName: 'Grants and non-dilutive funding',
          },
          wasNew: true,
        },
      });
      expect(await readStoredBeenThere(ctx, helper)).toEqual([
        {
          topicId: 'grants',
          source: 'tapped',
          sourceBlockerId: UNNAMED_GRANTS,
          happenedAt: ctx.clock.now(),
        },
      ]);
    });

    it('moves the card, and every card on its topic, to the top group and raises the count', async () => {
      const helper = await newViewer();
      const helperCtx = await personContext(ctx, helper.id);

      await tapBeenThere(helperCtx, { blockerId: OLDER_GRANTS });
      const board = await getHelpBoard(helperCtx);

      expect(board.beenThere.map((card) => card.blockerId)).toEqual([UNNAMED_GRANTS, OLDER_GRANTS]);
      expect(board.rest.map((card) => card.blockerId)).not.toContain(OLDER_GRANTS);
      expect(await countBeenThereBlockers(helperCtx)).toBe(2);
    });

    it('is safe to press twice: the first record is kept', async () => {
      const helper = await newViewer();
      const helperCtx = await personContext(ctx, helper.id);

      const firstTapAt = ctx.clock.now();

      const first = await tapBeenThere(helperCtx, { blockerId: NAMED_HIRING });
      ctx.clock.advance(1);
      const second = await tapBeenThere(helperCtx, { blockerId: NAMED_HIRING }).finally(() =>
        ctx.clock.set(firstTapAt),
      );

      expect(first).toMatchObject({ ok: true, value: { wasNew: true } });
      expect(second).toMatchObject({ ok: true, value: { wasNew: false } });
      const stored = await readStoredBeenThere(ctx, helper);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.happenedAt).toEqual(firstTapAt);
    });

    it('keeps the first record when a second card on the same topic is tapped', async () => {
      const helper = await newViewer();
      const helperCtx = await personContext(ctx, helper.id);

      await tapBeenThere(helperCtx, { blockerId: UNNAMED_GRANTS });
      const second = await tapBeenThere(helperCtx, { blockerId: OLDER_GRANTS });

      expect(second).toMatchObject({ ok: true, value: { wasNew: false } });
      expect(await readStoredBeenThere(ctx, helper)).toMatchObject([
        { topicId: 'grants', sourceBlockerId: UNNAMED_GRANTS },
      ]);
    });

    it('refuses a blocker of the founder’s own company', async () => {
      const result = await tapBeenThere(await personContext(ctx, viewer.id), {
        blockerId: OWN_COMPANYS_HIRING,
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
      expect(await readStoredBeenThere(ctx, viewer)).toEqual([]);
    });

    it('gives one and the same refusal for an Only Volta, a closed and an unknown blocker', async () => {
      const helper = await newViewer();
      const helperCtx = await personContext(ctx, helper.id);

      const refusals = [
        await tapBeenThere(helperCtx, { blockerId: VOLTA_ONLY_CASHFLOW }),
        await tapBeenThere(helperCtx, { blockerId: CLOSED_FIRST_CUSTOMER }),
        await tapBeenThere(helperCtx, { blockerId: UNKNOWN_BLOCKER }),
        await tapBeenThere(helperCtx, { blockerId: 'not-a-blocker-id' }),
      ];

      for (const refusal of refusals) {
        expect(refusal).toEqual({
          ok: false,
          error: {
            code: 'not_found',
            reason: 'blocker_not_found',
            message: 'This blocker is no longer on the board.',
          },
        });
      }
      expect(await readStoredBeenThere(ctx, helper)).toEqual([]);
    });

    it('refuses staff, a coach and a founder without the network', async () => {
      for (const person of [staff, coach, founderOffThePilot]) {
        const result = await tapBeenThere(await personContext(ctx, person.id), {
          blockerId: UNNAMED_GRANTS,
        });

        expect(result).toMatchObject({ ok: false, error: { reason: 'blocker_not_found' } });
        expect(await readStoredBeenThere(ctx, person)).toEqual([]);
      }
    });
  });
});
