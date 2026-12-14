/**
 * A founder's own been-there list against a real (in-memory) database: what Settings lists, and
 * taking a topic off it (spec 03 R2, R4; ASSUMPTIONS E5, F3; CONTRACTS section 7, position 26).
 *
 * Each test works as a founder made for that test, so no test depends on another.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  countBeenThereBlockers,
  getHelpBoard,
  listMyBeenThere,
  removeBeenThere,
  tapBeenThere,
} from '@/features/board';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  insertBeenThereHistory,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { blockerIdEnding, daysAgo, readStoredBeenThere } from './board-fixtures';

const HIRING_CARD = blockerIdEnding(1);
const GRANTS_CARD = blockerIdEnding(2);

describe('a founder’s been-there list', () => {
  let ctx: TestContext;
  let staff: TestPerson;
  let founderOffThePilot: TestPerson;

  /** A founder of a new company, who has been through nothing yet. */
  async function newFounder(): Promise<TestPerson> {
    return insertFounder(ctx, await insertCompany(ctx));
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    const asker = await newFounder();
    await postBlocker(ctx, asker, { id: HIRING_CARD, topicId: TEST_TOPICS.hiring.id });
    await postBlocker(ctx, asker, { id: GRANTS_CARD, topicId: TEST_TOPICS.grants.id });
    staff = await insertStaff(ctx);
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('listMyBeenThere', () => {
    it('is empty until the founder does something: there is no form to fill in', async () => {
      const founder = await newFounder();

      expect(await listMyBeenThere(await personContext(ctx, founder.id))).toEqual([]);
    });

    it('lists a topic once, with every way the founder came to it, strongest first', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      const solvedAt = daysAgo(ctx, 60);
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.hiring.id, {
        source: 'solved',
        at: solvedAt,
      });
      await sendReply(ctx, founder, HIRING_CARD);
      await tapBeenThere(founderCtx, { blockerId: HIRING_CARD });

      const topics = await listMyBeenThere(founderCtx);

      expect(topics).toEqual([
        {
          topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
          sources: ['solved', 'replied', 'tapped'],
          since: solvedAt,
        },
      ]);
    });

    it('lists the topics in the order of the topic list, not the order they were added in', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      await tapBeenThere(founderCtx, { blockerId: GRANTS_CARD });
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.cashflow.id, { at: daysAgo(ctx, 9) });
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.firstCustomer.id, {
        at: daysAgo(ctx, 3),
      });

      const topics = await listMyBeenThere(founderCtx);

      expect(topics.map((entry) => entry.topic.id)).toEqual([
        'first-customer',
        'grants',
        'cashflow',
      ]);
      expect(topics[1]).toEqual({
        topic: {
          id: 'grants',
          broadName: 'Funding and fundraising',
          specificName: 'Grants and non-dilutive funding',
        },
        sources: ['tapped'],
        since: ctx.clock.now(),
      });
    });

    it('lists only the founder’s own topics', async () => {
      const founder = await newFounder();
      const someoneElse = await newFounder();
      await insertBeenThereHistory(ctx, someoneElse, TEST_TOPICS.hiring.id);

      expect(await listMyBeenThere(await personContext(ctx, founder.id))).toEqual([]);
    });

    it('is empty for staff and for a founder without the network', async () => {
      await insertBeenThereHistory(ctx, founderOffThePilot, TEST_TOPICS.hiring.id);

      expect(await listMyBeenThere(await personContext(ctx, staff.id))).toEqual([]);
      expect(await listMyBeenThere(await personContext(ctx, founderOffThePilot.id))).toEqual([]);
    });
  });

  describe('removeBeenThere', () => {
    it('removes every record for the topic, whatever its source', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.hiring.id, { source: 'solved' });
      await sendReply(ctx, founder, HIRING_CARD);
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.grants.id, { source: 'solved' });

      const result = await removeBeenThere(founderCtx, { topicId: TEST_TOPICS.hiring.id });

      expect(result).toEqual({ ok: true, value: { removedCount: 2 } });
      expect((await listMyBeenThere(founderCtx)).map((entry) => entry.topic.id)).toEqual([
        'grants',
      ]);
      expect(await readStoredBeenThere(ctx, founder)).toMatchObject([{ topicId: 'grants' }]);
    });

    it('undoes an "I’ve been through this" tap: the card goes back under "Newest first"', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      await tapBeenThere(founderCtx, { blockerId: GRANTS_CARD });
      expect(await countBeenThereBlockers(founderCtx)).toBe(1);

      await removeBeenThere(founderCtx, { topicId: TEST_TOPICS.grants.id });
      const board = await getHelpBoard(founderCtx);

      expect(board.beenThere).toEqual([]);
      expect(board.rest.map((card) => card.blockerId)).toContain(GRANTS_CARD);
      expect(await countBeenThereBlockers(founderCtx)).toBe(0);
    });

    it('is safe to press twice, and for a topic that was never on the list', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.hiring.id);

      await removeBeenThere(founderCtx, { topicId: TEST_TOPICS.hiring.id });
      const repeat = await removeBeenThere(founderCtx, { topicId: TEST_TOPICS.hiring.id });
      const neverListed = await removeBeenThere(founderCtx, { topicId: TEST_TOPICS.cashflow.id });
      const notATopic = await removeBeenThere(founderCtx, { topicId: 'Not a topic id' });

      expect(repeat).toEqual({ ok: true, value: { removedCount: 0 } });
      expect(neverListed).toEqual({ ok: true, value: { removedCount: 0 } });
      expect(notATopic).toEqual({ ok: true, value: { removedCount: 0 } });
    });

    it('never removes another founder’s record', async () => {
      const founder = await newFounder();
      const someoneElse = await newFounder();
      await insertBeenThereHistory(ctx, someoneElse, TEST_TOPICS.hiring.id);

      const result = await removeBeenThere(await personContext(ctx, founder.id), {
        topicId: TEST_TOPICS.hiring.id,
      });

      expect(result).toEqual({ ok: true, value: { removedCount: 0 } });
      expect(await readStoredBeenThere(ctx, someoneElse)).toHaveLength(1);
    });

    it('lets a later tap put the topic back on the list', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      await tapBeenThere(founderCtx, { blockerId: GRANTS_CARD });
      await removeBeenThere(founderCtx, { topicId: TEST_TOPICS.grants.id });

      const again = await tapBeenThere(founderCtx, { blockerId: GRANTS_CARD });

      expect(again).toMatchObject({ ok: true, value: { wasNew: true } });
      expect((await listMyBeenThere(founderCtx)).map((entry) => entry.topic.id)).toEqual([
        'grants',
      ]);
    });
  });
});
