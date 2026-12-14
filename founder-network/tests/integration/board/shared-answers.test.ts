/**
 * Find help and the best two answers against a real (in-memory) database: which "What helped?"
 * lines a founder finds, in which order, and what an answer can and cannot carry (F13; spec 01
 * P-9, K-1; spec 03 R36 to R45; ASSUMPTIONS F4, G16; CONTRACTS section 7, position 25).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { listBestAnswersForTopics, searchSharedAnswers } from '@/features/board';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  insertTopic,
  postBlocker,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { daysAgo } from './board-fixtures';

const OWN_ANSWER = 'We gave the pilot customer a discount for paying up front.';
const SECURITY_ANSWER = 'Sent a one-page security summary before the review.';
const CHAMPION_ANSWER = 'Asked our champion to book 15 minutes with procurement and us together.';
const TRIAL_ANSWER = 'Paid a contractor for a two-week trial before making an offer.';
const SMALLER_ORDER_ANSWER = 'Offered a smaller first order to get past the procurement freeze.';
const RETIRED_TOPIC_ANSWER = 'Stopped cold calling and asked two customers for introductions.';
const PRIVATE_LINE = 'A line the founder kept for Volta only.';

const RETIRED_TOPIC = 'retired-topic';

/** Posts a blocker and closes it as solved with a "What helped?" line, shared or not. */
async function solveWithAnswer(
  ctx: TestContext,
  founder: TestPerson,
  answer: {
    readonly topicId: string;
    readonly whatHelped: string;
    readonly sharedDaysAgo: number;
    readonly isShared?: boolean;
  },
): Promise<void> {
  const posted = await postBlocker(ctx, founder, {
    topicId: answer.topicId,
    sharingChoice: 'without_name',
    at: daysAgo(ctx, answer.sharedDaysAgo + 20),
  });
  await closeBlocker(ctx, founder, posted.blockerId, {
    status: 'solved',
    whatHelped: answer.whatHelped,
    shareWhatHelped: answer.isShared ?? true,
    at: daysAgo(ctx, answer.sharedDaysAgo),
  });
}

describe('shared answers', () => {
  let ctx: TestContext;
  let viewerCompany: TestCompany;
  let viewer: TestPerson;
  let lumen: TestCompany;
  let mei: TestPerson;
  let sam: TestPerson;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    await insertTopic(ctx, {
      id: RETIRED_TOPIC,
      broadName: 'Sales',
      specificName: 'Cold outreach',
      origin: 'starting_list',
      isActive: false,
    });

    viewerCompany = await insertCompany(ctx, { name: 'Brightwater AI' });
    viewer = await insertFounder(ctx, viewerCompany, { fullName: 'Priya Raman' });
    lumen = await insertCompany(ctx, { name: 'Lumen Health' });
    mei = await insertFounder(ctx, lumen, { fullName: 'Mei Tanaka' });
    sam = await insertFounder(ctx, await insertCompany(ctx, { name: 'Tidewrack Labs' }), {
      fullName: 'Sam Oduya',
    });
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
    staff = await insertStaff(ctx);

    const firstCustomer = TEST_TOPICS.firstCustomer.id;
    await solveWithAnswer(ctx, viewer, {
      topicId: firstCustomer,
      whatHelped: OWN_ANSWER,
      sharedDaysAgo: 1,
    });
    await solveWithAnswer(ctx, mei, {
      topicId: firstCustomer,
      whatHelped: SECURITY_ANSWER,
      sharedDaysAgo: 2,
    });
    await solveWithAnswer(ctx, sam, {
      topicId: firstCustomer,
      whatHelped: CHAMPION_ANSWER,
      sharedDaysAgo: 5,
    });
    await solveWithAnswer(ctx, sam, {
      topicId: TEST_TOPICS.hiring.id,
      whatHelped: TRIAL_ANSWER,
      sharedDaysAgo: 8,
    });
    await solveWithAnswer(ctx, mei, {
      topicId: firstCustomer,
      whatHelped: SMALLER_ORDER_ANSWER,
      sharedDaysAgo: 10,
    });
    await solveWithAnswer(ctx, sam, {
      topicId: RETIRED_TOPIC,
      whatHelped: RETIRED_TOPIC_ANSWER,
      sharedDaysAgo: 15,
    });
    await solveWithAnswer(ctx, mei, {
      topicId: TEST_TOPICS.grants.id,
      whatHelped: PRIVATE_LINE,
      sharedDaysAgo: 3,
      isShared: false,
    });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('searchSharedAnswers (Find help)', () => {
    it('lists every shared answer, newest day first, when there are no words and no topic', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
        query: null,
        topicId: null,
      });

      expect(search.topic).toBeNull();
      expect(search.answers.map((answer) => answer.whatHelped)).toEqual([
        OWN_ANSWER,
        SECURITY_ANSWER,
        CHAMPION_ANSWER,
        TRIAL_ANSWER,
        SMALLER_ORDER_ANSWER,
        RETIRED_TOPIC_ANSWER,
      ]);
    });

    it('gives an answer its line, its topic and the day it was shared, and nothing else', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
        query: null,
        topicId: TEST_TOPICS.hiring.id,
      });
      const [answer] = search.answers;

      expect(answer).toEqual({
        answerId: expect.any(String) as string,
        whatHelped: TRIAL_ANSWER,
        topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
        sharedOn: '2026-11-12',
      });
      expect(Object.keys(answer ?? {}).sort()).toEqual([
        'answerId',
        'sharedOn',
        'topic',
        'whatHelped',
      ]);
    });

    it('never says who wrote an answer', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
        query: null,
        topicId: null,
      });
      const everything = JSON.stringify(search);

      for (const person of [mei, sam]) {
        expect(everything).not.toContain(person.id);
        expect(everything).not.toContain(person.fullName);
      }
      expect(everything).not.toContain(lumen.id);
      expect(everything).not.toContain('Lumen Health');
      expect(everything).not.toContain('Tidewrack Labs');
    });

    it('never finds a "What helped?" line the founder did not share', async () => {
      const founderCtx = await personContext(ctx, viewer.id);

      const everything = await searchSharedAnswers(founderCtx, { query: null, topicId: null });
      const byWords = await searchSharedAnswers(founderCtx, { query: 'Volta', topicId: null });
      const byTopic = await searchSharedAnswers(founderCtx, {
        query: null,
        topicId: TEST_TOPICS.grants.id,
      });

      expect(everything.answers.map((answer) => answer.whatHelped)).not.toContain(PRIVATE_LINE);
      expect(byWords.answers).toEqual([]);
      expect(byTopic.answers).toEqual([]);
      expect(byTopic.topic?.id).toBe('grants');
    });

    it('searches the lines by words, in any form of the word', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
        query: '  Procurement ',
        topicId: null,
      });

      expect(search.answers.map((answer) => answer.whatHelped)).toEqual([
        CHAMPION_ANSWER,
        SMALLER_ORDER_ANSWER,
      ]);
    });

    it('filters by one specific topic and says which', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
        query: null,
        topicId: TEST_TOPICS.firstCustomer.id,
      });

      expect(search.topic).toMatchObject({
        id: 'first-customer',
        broadName: 'Sales',
        specificName: 'First paying customer',
      });
      expect(search.answers.map((answer) => answer.whatHelped)).toEqual([
        OWN_ANSWER,
        SECURITY_ANSWER,
        CHAMPION_ANSWER,
        SMALLER_ORDER_ANSWER,
      ]);
    });

    it('applies words and topic together', async () => {
      const founderCtx = await personContext(ctx, viewer.id);

      const inTopic = await searchSharedAnswers(founderCtx, {
        query: 'procurement',
        topicId: TEST_TOPICS.firstCustomer.id,
      });
      const inAnotherTopic = await searchSharedAnswers(founderCtx, {
        query: 'procurement',
        topicId: TEST_TOPICS.hiring.id,
      });

      expect(inTopic.answers.map((answer) => answer.whatHelped)).toEqual([
        CHAMPION_ANSWER,
        SMALLER_ORDER_ANSWER,
      ]);
      expect(inAnotherTopic.answers).toEqual([]);
    });

    it('includes the founder’s own company’s answers', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
        query: 'discount',
        topicId: null,
      });

      expect(search.answers.map((answer) => answer.whatHelped)).toEqual([OWN_ANSWER]);
    });

    it('keeps the answers of a topic that was later hidden from the pick list', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
        query: null,
        topicId: RETIRED_TOPIC,
      });

      expect(search.topic).toMatchObject({ id: RETIRED_TOPIC, isActive: false });
      expect(search.answers.map((answer) => answer.whatHelped)).toEqual([RETIRED_TOPIC_ANSWER]);
    });

    it('ignores a topic id that is not on the list, and free text given as one', async () => {
      const founderCtx = await personContext(ctx, viewer.id);

      const unknown = await searchSharedAnswers(founderCtx, {
        query: null,
        topicId: 'no-such-topic',
      });
      const freeText = await searchSharedAnswers(founderCtx, {
        query: null,
        topicId: "Sales' or 1=1 --",
      });

      expect(unknown.topic).toBeNull();
      expect(unknown.answers).toHaveLength(6);
      expect(freeText.topic).toBeNull();
      expect(freeText.answers).toHaveLength(6);
    });

    it('finds nothing, and does not fail, for words a search cannot use', async () => {
      const founderCtx = await personContext(ctx, viewer.id);

      const stopWordsOnly = await searchSharedAnswers(founderCtx, { query: 'the', topicId: null });
      const punctuation = await searchSharedAnswers(founderCtx, {
        query: '"unbalanced (quote & | ! :* \\',
        topicId: null,
      });
      const noMatch = await searchSharedAnswers(founderCtx, { query: 'zebra', topicId: null });

      expect(stopWordsOnly.answers).toEqual([]);
      expect(punctuation.answers).toEqual([]);
      expect(noMatch.answers).toEqual([]);
    });

    it('finds nothing for a founder the network is not switched on for', async () => {
      const search = await searchSharedAnswers(await personContext(ctx, founderOffThePilot.id), {
        query: null,
        topicId: TEST_TOPICS.firstCustomer.id,
      });

      expect(search).toEqual({ answers: [], topic: null });
    });
  });

  describe('listBestAnswersForTopics (a founder’s own blocker card)', () => {
    it('gives the newest two answers on each specific topic, the founder’s own company’s left out', async () => {
      const best = await listBestAnswersForTopics(await personContext(ctx, viewer.id), {
        topicIds: [TEST_TOPICS.firstCustomer.id],
      });

      expect(best).toHaveLength(1);
      expect(best[0]?.topicId).toBe('first-customer');
      expect(best[0]?.answers.map((answer) => answer.whatHelped)).toEqual([
        SECURITY_ANSWER,
        CHAMPION_ANSWER,
      ]);
    });

    it('leaves out a different company’s answers for a founder of that company', async () => {
      const best = await listBestAnswersForTopics(await personContext(ctx, mei.id), {
        topicIds: [TEST_TOPICS.firstCustomer.id],
      });

      expect(best[0]?.answers.map((answer) => answer.whatHelped)).toEqual([
        OWN_ANSWER,
        CHAMPION_ANSWER,
      ]);
    });

    it('follows the order of the topics asked for, each once, and leaves out a topic with no answer', async () => {
      const best = await listBestAnswersForTopics(await personContext(ctx, viewer.id), {
        topicIds: [
          TEST_TOPICS.hiring.id,
          TEST_TOPICS.grants.id,
          TEST_TOPICS.firstCustomer.id,
          TEST_TOPICS.hiring.id,
          'Not a topic id',
        ],
      });

      expect(best.map((entry) => entry.topicId)).toEqual(['hiring', 'first-customer']);
      expect(best[0]?.answers.map((answer) => answer.whatHelped)).toEqual([TRIAL_ANSWER]);
    });

    it('uses the same specific topic only, never the broad topic', async () => {
      // "B2B and enterprise sales" sits under Sales, where "First paying customer" has answers.
      const best = await listBestAnswersForTopics(await personContext(ctx, viewer.id), {
        topicIds: [TEST_TOPICS.b2bEnterprise.id],
      });

      expect(best).toEqual([]);
    });

    it('gives nothing for no topics, and for a founder without the network', async () => {
      const none = await listBestAnswersForTopics(await personContext(ctx, viewer.id), {
        topicIds: [],
      });
      const offThePilot = await listBestAnswersForTopics(
        await personContext(ctx, founderOffThePilot.id),
        { topicIds: [TEST_TOPICS.firstCustomer.id] },
      );

      expect(none).toEqual([]);
      expect(offThePilot).toEqual([]);
    });

    it('gives staff nothing: it is a founder’s own card that shows these', async () => {
      const best = await listBestAnswersForTopics(await personContext(ctx, staff.id), {
        topicIds: [TEST_TOPICS.hiring.id],
      });

      // A member of staff can read every outcome, so the "not ours" test hides every answer.
      expect(best).toEqual([]);
    });
  });
});

describe('Find help with many answers', () => {
  let ctx: TestContext;
  let viewer: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    viewer = await insertFounder(ctx, await insertCompany(ctx));
    const writer = await insertFounder(ctx, await insertCompany(ctx));
    for (let serial = 1; serial <= 52; serial += 1) {
      await solveWithAnswer(ctx, writer, {
        topicId: TEST_TOPICS.cashflow.id,
        whatHelped: `Made-up answer number ${serial} about invoices.`,
        sharedDaysAgo: serial,
      });
    }
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('returns at most 50 answers, the newest ones', async () => {
    const search = await searchSharedAnswers(await personContext(ctx, viewer.id), {
      query: 'invoices',
      topicId: null,
    });

    expect(search.answers).toHaveLength(50);
    expect(search.answers[0]?.whatHelped).toBe('Made-up answer number 1 about invoices.');
    expect(search.answers.at(-1)?.whatHelped).toBe('Made-up answer number 50 about invoices.');
  });
});
