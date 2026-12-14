/**
 * Migration 0023, the four corrections from the code review of 12 Dec 2026, against a real
 * (in-memory) database: a name is tidied fully whatever white space surrounds it; the "We took
 * out" list has a size; `network.asker_has_network` answers for an open blocker only; and an
 * outcome's id is not the caller's to choose.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runAs } from '@/db/actor';
import { normaliseTopicName } from '@/features/topics';
import { databaseRuleBroken, sqlStateOf } from '@/lib/errors';

import { createTestContext, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCompanyWithFounder,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

let ctx: TestContext;
let asker: TestPerson;
let otherFounder: TestPerson;

/** Runs `work` and returns the error it threw, or fails the test when it did not throw. */
async function errorOf(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the statement to be refused.');
}

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
  ({ founder: asker } = await insertCompanyWithFounder(ctx));
  ({ founder: otherFounder } = await insertCompanyWithFounder(ctx));
});

afterAll(async () => {
  await ctx.db.close();
});

describe('tidying a name (collapse, then trim)', () => {
  it.each([
    ['a leading tab', '\tSales'],
    ['a trailing line break', 'Sales\n'],
    ['tabs and spaces on both sides', ' \t Sales \t '],
  ])('compares a name with %s as the plain name', async (_case, name) => {
    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ normalised: string; tidied: string }>(
        `select network.normalise_topic_name($1) as normalised,
                network.collapse_spaces($1) as tidied`,
        [name],
      ),
    );

    expect(rows[0]).toEqual({ normalised: 'sales', tidied: 'Sales' });
  });

  it('gives the same answer in the app as in the database', async () => {
    const names = ['\tFirst  paying\nCUSTOMER ', ' x ', '\t', 'Plain'];
    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ normalised: string }>(
        `select network.normalise_topic_name(name) as normalised
         from unnest($1::text[]) with ordinality as given (name, position)
         order by position`,
        [names],
      ),
    );

    expect(rows.map((row) => row.normalised)).toEqual(names.map(normaliseTopicName));
  });
});

describe('the size of the "We took out" list', () => {
  it('accepts 20 entries of 100 characters, the most the app sends', async () => {
    const removedItems = Array.from({ length: 20 }, () => 'a'.repeat(100));

    const posted = await postBlocker(ctx, asker, { removedItems });

    expect(posted.blockerId).toEqual(expect.any(String));
  });

  it('refuses a twenty-first entry, by the name of the rule', async () => {
    const removedItems = Array.from({ length: 21 }, () => 'a');

    const refusal = await errorOf(postBlocker(ctx, otherFounder, { removedItems }));

    expect(databaseRuleBroken(refusal)).toBe('blockers_removed_items_length');
  });

  it('refuses entries that are too long in all', async () => {
    const refusal = await errorOf(
      postBlocker(ctx, otherFounder, { removedItems: ['a'.repeat(2001)] }),
    );

    expect(databaseRuleBroken(refusal)).toBe('blockers_removed_items_length');
  });
});

describe('network.asker_has_network after the blocker closes', () => {
  /** Asks the function about a blocker as `caller`. */
  async function askAs(caller: TestPerson, blockerId: string): Promise<boolean> {
    const rows = await runAs(ctx.db, { kind: 'person', personId: caller.id }, (sql) =>
      sql.query<{ answer: boolean }>(`select network.asker_has_network($1) as answer`, [blockerId]),
    );
    return rows[0]?.answer ?? false;
  }

  it('says yes while a shared blocker is open and no once it has closed', async () => {
    const { blockerId } = await postBlocker(ctx, asker, {
      sharingChoice: 'without_name',
      topicId: TEST_TOPICS.firstCustomer.id,
    });
    const whileOpen = await askAs(otherFounder, blockerId);

    await closeBlocker(ctx, asker, blockerId);
    const onceClosed = await askAs(otherFounder, blockerId);

    expect({ whileOpen, onceClosed }).toEqual({ whileOpen: true, onceClosed: false });
  });
});

describe('an outcome’s id', () => {
  it('cannot be chosen by the founder who closes the blocker', async () => {
    const { blockerId } = await postBlocker(ctx, asker);

    const refusal = await errorOf(
      runAs(ctx.db, { kind: 'person', personId: asker.id }, (sql) =>
        sql.query(
          `insert into network.outcomes (id, blocker_id, final_status, closed_by_person_id, closed_at)
           values ($1, $2, 'solved', $3, $4)`,
          [randomUUID(), blockerId, asker.id, ctx.clock.now().toISOString()],
        ),
      ),
    );

    expect(sqlStateOf(refusal)).toBe('42501');
  });
});
