/**
 * PROTOTYPE ONLY. The help one made-up founder has given, so "Help you've given" has something on
 * it (Preksha, 30 Nov; ASSUMPTIONS G19; `src/prototype/seed/help-given-samples.ts`): what a fresh
 * seed leaves, and the top-up of a database seeded before the list existed.
 *
 * The list is read through the help feature's real service, as Desmond Achebe (F04) would see it.
 * Each test gets a seeded database of its own, so the tests pass in any order.
 */

import { describe, expect, it, vi } from 'vitest';

import { listHelpGiven } from '@/features/help';
import { seedId } from '@/prototype/seed/ids';
import { countPrototypeData, ensureSeeded } from '@/prototype/seed/service';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';

vi.mock('@/features/matching', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isoWeekOf: () => '2026-W46',
}));

const personId = (datasetId: string): string => seedId('person', datasetId);
const blockerId = (datasetId: string): string => seedId('blocker', datasetId);

/** The ids of the three samples, by the blocker each is on. */
const SAMPLE_IDS = {
  B09: seedId('reply', 'help-given/B09'),
  B12: seedId('reply', 'help-given/B12'),
  B01: seedId('call_offer', 'help-given/B01'),
} as const;

/** A freshly seeded database of a test's own. The test closes it. */
async function createSeededContext(): Promise<TestContext> {
  const ctx = await createTestContext();
  await ensureSeeded(ctx);
  return ctx;
}

/** What Desmond Achebe's list shows: kind, blocker, who asked, where it stands. */
async function desmondsList(ctx: TestContext): Promise<unknown[]> {
  const view = await listHelpGiven(await personContext(ctx, personId('F04')));
  return view.entries.map((entry) => ({
    kind: entry.kind,
    blockerId: entry.blocker.blockerId,
    author: entry.blocker.author,
    outcome: entry.outcome,
  }));
}

/** Takes the three samples out, as in a database seeded before they existed. */
function removeSamples(ctx: TestContext): Promise<unknown> {
  return asServiceInTest(ctx.db, async (sql) => {
    await sql.query(`delete from network.replies where id = any($1::uuid[])`, [
      [SAMPLE_IDS.B09, SAMPLE_IDS.B12],
    ]);
    await sql.query(`delete from network.call_offers where id = $1`, [SAMPLE_IDS.B01]);
  });
}

describe('the help Desmond Achebe has given, after a seed', () => {
  it('shows a reply that helped, a reply still open and a call offer, newest first', async () => {
    const ctx = await createSeededContext();
    try {
      expect(await desmondsList(ctx)).toEqual([
        {
          kind: 'reply',
          blockerId: blockerId('B09'),
          author: { kind: 'named', fullName: 'Grace Oduya', companyName: 'Pebblepath Learning' },
          outcome: 'helped',
        },
        {
          kind: 'reply',
          blockerId: blockerId('B12'),
          author: { kind: 'unnamed' },
          outcome: 'still_open',
        },
        {
          kind: 'call_offer',
          blockerId: blockerId('B01'),
          author: { kind: 'named', fullName: 'Ana Lund', companyName: 'Plinthly' },
          outcome: 'still_open',
        },
      ]);
    } finally {
      await ctx.db.close();
    }
  });

  it('lets the founder who asked read the reply, and nobody of Desmond’s company (privacy rule 4)', async () => {
    const ctx = await createSeededContext();
    try {
      const readAs = (datasetId: string): Promise<{ reply_id: string }[]> =>
        asPersonInTest(ctx.db, personId(datasetId), (sql) =>
          sql.query<{ reply_id: string }>(
            `select t.reply_id from network.reply_texts t where t.reply_id = $1`,
            [SAMPLE_IDS.B12],
          ),
        );

      // F16 asked (B12, shared without a name); F03 is Desmond's co-founder at Brinewater.
      expect(await readAs('F16')).toHaveLength(1);
      expect(await readAs('F04')).toHaveLength(1);
      expect(await readAs('F03')).toEqual([]);
      expect(await readAs('F11')).toEqual([]);
    } finally {
      await ctx.db.close();
    }
  });
});

describe('the top-up of a database seeded before "Help you’ve given"', () => {
  it('writes the samples back and changes nothing else', async () => {
    const ctx = await createSeededContext();
    try {
      const before = await countPrototypeData(ctx);
      await removeSamples(ctx);

      await ensureSeeded(ctx);

      expect(await countPrototypeData(ctx)).toEqual(before);
      expect(await desmondsList(ctx)).toHaveLength(3);
    } finally {
      await ctx.db.close();
    }
  });

  it('leaves out a sample whose blocker has closed since, without failing', async () => {
    const ctx = await createSeededContext();
    try {
      await removeSamples(ctx);
      // F16 closes B12 in the running prototype before the top-up runs.
      await asPersonInTest(ctx.db, personId('F16'), (sql) =>
        sql.query(`select network.set_blocker_status($1::jsonb, $2::timestamptz)`, [
          JSON.stringify({
            blocker_id: blockerId('B12'),
            status: 'no_longer_priority',
            outcome: { helped_by_person_id: null, what_helped: null, share_what_helped: false },
          }),
          ctx.clock.now().toISOString(),
        ]),
      );

      await ensureSeeded(ctx);

      const list = await desmondsList(ctx);
      expect(list.map((entry) => (entry as { blockerId: string }).blockerId)).toEqual([
        blockerId('B09'),
        blockerId('B01'),
      ]);
    } finally {
      await ctx.db.close();
    }
  });

  it('does nothing on a second run', async () => {
    const ctx = await createSeededContext();
    try {
      const before = await countPrototypeData(ctx);

      await ensureSeeded(ctx);
      await ensureSeeded(ctx);

      expect(await countPrototypeData(ctx)).toEqual(before);
    } finally {
      await ctx.db.close();
    }
  });
});
