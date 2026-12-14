/**
 * The made-up dataset as tests and the seed read it (spec 09 Part C; `Phase2/README.md`): the
 * four files parse to the row counts their README gives, awkward fields come through whole, and
 * the starting topic list goes into a database in file order with "Something else" last.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asService } from '@/app-context/database';
import { listActiveTopics } from '@/features/topics';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { insertDatasetStartingTopics, readTestDataset } from '../../support/dataset';
import { insertCompanyWithFounder } from '../../support/factories';

describe('the made-up dataset', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('reads each file to the number of rows its README gives', async () => {
    expect(await readTestDataset(ctx, 'founders')).toHaveLength(25);
    expect(await readTestDataset(ctx, 'topics')).toHaveLength(39);
    expect(await readTestDataset(ctx, 'beenThere')).toHaveLength(40);
    expect(await readTestDataset(ctx, 'blockers')).toHaveLength(57);
  });

  it('keeps the first column name despite the byte-order mark, and a quoted comma whole', async () => {
    const blockers = await readTestDataset(ctx, 'blockers');
    expect(blockers[0]?.blocker_id).toBe('B01');
    expect(blockers.at(-1)?.blocker_id).toBe('B57');

    const topics = await readTestDataset(ctx, 'topics');
    const growth = topics.find((topic) => topic.topic === 'growth-experiments');
    expect(growth?.example).toBe('Small tests: one channel, one message, one result');
  });

  it('inserts the starting list in file order, with "Something else" last as the catch-all', async () => {
    const topics = await insertDatasetStartingTopics(ctx);
    expect(topics).toHaveLength(27);
    expect(topics[0]?.id).toBe('finding-interviews');
    expect(topics.at(-1)).toMatchObject({ id: 'other', isCatchAll: true });
    expect(topics.filter((topic) => topic.isCatchAll)).toHaveLength(1);

    const stored = await asService(ctx, (sql) =>
      sql.query<{ id: string; is_catch_all: boolean; origin: string }>(
        `select t.id, t.is_catch_all, t.origin from network.topics t order by t.sort_order`,
      ),
    );
    expect(stored.map((row) => row.id)).toEqual(topics.map((topic) => topic.id));
    expect(stored.every((row) => row.origin === 'starting_list')).toBe(true);
    expect(stored.at(-1)?.is_catch_all).toBe(true);
  });

  it('gives a founder the same list through the topics feature', async () => {
    const { founder } = await insertCompanyWithFounder(ctx);
    const founderCtx = await personContext(ctx, founder.id);
    const listed = await listActiveTopics(founderCtx);
    expect(listed).toHaveLength(27);
    expect(listed.at(-1)?.isCatchAll).toBe(true);
  });
});
