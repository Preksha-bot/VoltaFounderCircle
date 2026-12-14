/**
 * A topic or subtopic a founder types on a preview card (Preksha, 30 Nov; CONTRACTS section 13;
 * migration 0015): it is the blocker's heading at once, it waits off Laura's main list, it names
 * nobody, and a typed subtopic under a main topic is filed under that topic.
 *
 * The real tidy feature checks the names (`tidy.checkTypedTopicNames`), against the names the
 * stand-in OS holds for the founder. The help and board features are replaced: nothing here is
 * about them.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { postBlocker } from '@/features/blockers/service';
import { findTopicsByIds, listActiveTopics } from '@/features/topics';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  insertCompany,
  insertFounder,
  insertStartingTopics,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { cardInput, countRows, readStoredBlockers } from './blockers-fixtures';

vi.mock('@/features/help', () => ({
  summariseHelpOnBlockers: vi.fn(() => Promise.resolve([])),
  listMyDidYouTalkQuestions: vi.fn(() => Promise.resolve([])),
}));
vi.mock('@/features/board', () => ({
  listBestAnswersForTopics: vi.fn(() => Promise.resolve([])),
  countBeenThereBlockers: vi.fn(() => Promise.resolve(0)),
}));

describe('a topic or subtopic the founder typed', () => {
  let ctx: TestContext;

  async function newFounder(companyName?: string): Promise<TestPerson> {
    const company = await insertCompany(
      ctx,
      companyName === undefined ? {} : { name: companyName },
    );
    return insertFounder(ctx, company);
  }

  async function newFounderWithCompany(): Promise<{ founder: TestPerson; company: TestCompany }> {
    const company = await insertCompany(ctx);
    return { founder: await insertFounder(ctx, company), company };
  }

  async function postTyped(
    founder: TestPerson,
    topicName: string,
    subtopicName: string | null,
  ): ReturnType<typeof postBlocker> {
    return postBlocker(await personContext(ctx, founder.id), {
      blockers: [cardInput({ topic: { kind: 'typed', topicName, subtopicName } })],
    });
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('saves a topic of its own as the heading at once, off the main list, set by the founder', async () => {
    const { founder, company } = await newFounderWithCompany();
    const person = await personContext(ctx, founder.id);

    const result = await postTyped(founder, '  Hospital   procurement ', null);

    expect(result).toMatchObject({
      ok: true,
      value: [
        {
          wasNew: true,
          topicWasAdded: true,
          topic: { broadName: 'Hospital procurement', specificName: 'Hospital procurement' },
        },
      ],
    });
    const topicId = result.ok ? (result.value[0]?.topic.id ?? '') : '';
    expect(await findTopicsByIds(person, [topicId])).toMatchObject([
      { isListed: false, isActive: true, origin: 'added' },
    ]);
    expect((await listActiveTopics(person)).map((topic) => topic.id)).not.toContain(topicId);
    expect(await readStoredBlockers(ctx, company.id)).toMatchObject([
      { topicId, topicSetBy: 'founder' },
    ]);
  });

  it('files a typed subtopic under the main topic it names, spelt the way the list spells it', async () => {
    const founder = await newFounder();

    const result = await postTyped(founder, '  sales ', 'Hospital tenders');

    expect(result).toMatchObject({
      ok: true,
      value: [{ topic: { broadName: 'Sales', specificName: 'Hospital tenders' } }],
    });
  });

  it('puts a second founder who types the same subtopic into the same waiting subtopic (D3)', async () => {
    const first = await postTyped(await newFounder(), 'Sales', 'Port authority tenders');
    const second = await postTyped(await newFounder(), 'SALES', '  port   authority TENDERS');

    const firstTopic = first.ok ? first.value[0]?.topic.id : undefined;
    expect(second).toMatchObject({
      ok: true,
      value: [{ topicWasAdded: false, topic: { id: firstTopic } }],
    });
  });

  it.each([
    ['the founder’s company', 'Selling for Quayside Labs'],
    ['an email address', 'Write to ops@example.com'],
    ['a link', 'See https://example.com'],
  ])('refuses a typed name that holds %s, and saves nothing', async (_what, name) => {
    const founder = await newFounder('Quayside Labs');
    const before = await countRows(ctx);

    const result = await postTyped(founder, 'Sales', name);

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'typed_topic_identifies' },
    });
    expect(await countRows(ctx)).toEqual(before);
  });

  it('asks for a subtopic when the typed topic is one of the main list’s', async () => {
    const result = await postTyped(await newFounder(), 'Sales', null);

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'typed_subtopic_missing' },
    });
  });

  it('does not take "Something else" as a typed topic: no topic was named', async () => {
    const result = await postTyped(await newFounder(), 'something else', 'Anything');

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'typed_topic_missing' },
    });
  });

  it('refuses a typed name with a control character in it', async () => {
    const result = await postTyped(await newFounder(), 'Sales\u0007', 'Tenders');

    expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
  });
});
