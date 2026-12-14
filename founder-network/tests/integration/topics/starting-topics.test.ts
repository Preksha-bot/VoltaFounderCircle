/**
 * Loading the starting topic list against a real (in-memory) database (D1, D7; Preksha, 12 Dec
 * 2026): the list that ships with the code goes onto Laura's main list in its order, a second
 * load changes nothing, and a list founders have already added to is never overwritten.
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runAs } from '@/db/actor';
import {
  listActiveTopics,
  listAllTopicsForJob,
  loadStartingTopics,
  planStartingTopics,
  type StartingTopic,
} from '@/features/topics';
import { parseCsv } from '@/lib/csv';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { SUPABASE_DIRECTORY } from '../../support/database';
import { insertCompanyWithFounder, postBlocker } from '../../support/factories';

/** The list as `npm run launch-topics` reads it by default. */
async function shippedList(): Promise<StartingTopic[]> {
  const text = await readFile(join(SUPABASE_DIRECTORY, 'starting-topics.csv'), 'utf8');
  const planned = planStartingTopics(parseCsv(text));
  if (!planned.ok) throw new Error(`The shipped list is refused: ${planned.error.reason}`);
  return planned.value;
}

const TWO_TOPICS: readonly StartingTopic[] = [
  {
    id: 'first-customer',
    broadName: 'Sales',
    specificName: 'First paying customer',
    example: 'Getting someone to pay for the first time',
    isCatchAll: false,
    sortOrder: 10,
  },
  {
    id: 'other',
    broadName: 'Something else',
    specificName: 'Something else',
    example: 'Fits none of the topics above',
    isCatchAll: true,
    sortOrder: 20,
  },
];

describe('loading the starting topic list', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('loads the list that ships with the code: every row usable, one "Something else", in order', async () => {
    const list = await shippedList();

    const loaded = await loadStartingTopics(ctx, list);

    expect(loaded).toEqual({ added: list.map((topic) => topic.id), alreadyThere: [] });
    const stored = await listAllTopicsForJob(ctx);
    expect(stored.map((topic) => topic.id)).toEqual(list.map((topic) => topic.id));
    expect(stored.filter((topic) => topic.isCatchAll).map((topic) => topic.id)).toEqual(['other']);
    expect(stored.at(-1)?.isCatchAll).toBe(true);
  });

  it('puts every topic on the main list, as part of the starting list, dated the Atlantic day', async () => {
    // 01:30 UTC on 21 November is still the evening of the 20th in Halifax.
    ctx.clock.set(new Date('2026-11-21T01:30:00.000Z'));

    await loadStartingTopics(ctx, TWO_TOPICS);

    const stored = await listAllTopicsForJob(ctx);
    expect(stored).toHaveLength(2);
    for (const topic of stored) {
      expect(topic).toMatchObject({
        isListed: true,
        isActive: true,
        origin: 'starting_list',
        addedOn: '2026-11-20',
      });
    }
  });

  it('gives a founder who has the network the list to pick from', async () => {
    await loadStartingTopics(ctx, TWO_TOPICS);
    const { founder } = await insertCompanyWithFounder(ctx);

    const offered = await listActiveTopics(await personContext(ctx, founder.id));

    expect(offered.map((topic) => topic.id)).toEqual(['first-customer', 'other']);
  });

  it('changes nothing when it is run again', async () => {
    await loadStartingTopics(ctx, TWO_TOPICS);
    const before = await listAllTopicsForJob(ctx);

    const again = await loadStartingTopics(ctx, TWO_TOPICS);

    expect(again).toEqual({ added: [], alreadyThere: ['first-customer', 'other'] });
    expect(await listAllTopicsForJob(ctx)).toEqual(before);
  });

  it('adds only what is new when the file has grown since the first load', async () => {
    await loadStartingTopics(ctx, TWO_TOPICS);
    const grown: StartingTopic[] = [
      ...TWO_TOPICS,
      {
        id: 'pricing',
        broadName: 'Pricing and packaging',
        specificName: 'Pricing',
        example: 'What to charge',
        isCatchAll: false,
        sortOrder: 15,
      },
    ];

    const loaded = await loadStartingTopics(ctx, grown);

    expect(loaded).toEqual({ added: ['pricing'], alreadyThere: ['first-customer', 'other'] });
    expect((await listAllTopicsForJob(ctx)).map((topic) => topic.id)).toEqual([
      'first-customer',
      'pricing',
      'other',
    ]);
  });

  it('never overwrites a topic the list already holds under the same name', async () => {
    // A founder added "Pricing" with a blocker before the list was loaded: it waits for staff.
    await loadStartingTopics(ctx, TWO_TOPICS);
    const { founder } = await insertCompanyWithFounder(ctx);
    const posted = await postBlocker(ctx, founder, {
      newTopic: { broadName: 'Pricing and packaging', specificName: 'pricing' },
    });

    const loaded = await loadStartingTopics(ctx, [
      {
        id: 'pricing-from-the-file',
        broadName: 'Pricing and packaging',
        specificName: 'Pricing',
        example: 'What to charge',
        isCatchAll: false,
        sortOrder: 15,
      },
    ]);

    expect(loaded).toEqual({ added: [], alreadyThere: ['pricing-from-the-file'] });
    const kept = (await listAllTopicsForJob(ctx)).find((topic) => topic.id === posted.topicId);
    expect(kept).toMatchObject({ specificName: 'pricing', origin: 'added', isListed: false });
  });

  it('adds the whole list or none of it', async () => {
    const withABrokenRow: StartingTopic[] = [
      ...TWO_TOPICS,
      // Longer than the table allows: the database refuses it, and the two good rows with it.
      { ...TWO_TOPICS[0], id: 'too-long', specificName: 'a'.repeat(81), sortOrder: 15 },
    ] as StartingTopic[];

    await expect(loadStartingTopics(ctx, withABrokenRow)).rejects.toMatchObject({
      constraint: 'topics_specific_name_length',
    });

    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ topics: number }>(`select count(*)::int as topics from network.topics`),
    );
    expect(rows[0]?.topics).toBe(0);
  });

  it('adds nothing for an empty list', async () => {
    expect(await loadStartingTopics(ctx, [])).toEqual({ added: [], alreadyThere: [] });
  });
});
