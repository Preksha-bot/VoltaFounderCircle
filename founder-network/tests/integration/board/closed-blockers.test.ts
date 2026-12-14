/**
 * A blocker that has closed, as the founder who helped on it sees the board (F1, F2; B13; spec
 * 03 R19, R23, R26; privacy rule 1).
 *
 * For everyone else the row rule hides a closed shared row, so the board could not show it
 * whatever its statement said. A founder who replied or offered a call on the blocker is the
 * exception: the row rule lets them keep reading the shared row after it closes
 * (`docs/database.md`, section 6, note 2), and their reply or offer put its topic on their
 * been-there list. For that founder it is the board's own "open" condition, and nothing else,
 * that keeps the card off the board, out of the count and out of reach of a tap. These tests are
 * the ones that fail if that condition is ever dropped.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  countBeenThereBlockers,
  getHelpBoard,
  getNetworkMenuItem,
  tapBeenThere,
} from '@/features/board';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest } from '../../support/database';
import {
  closeBlocker,
  insertCompany,
  insertFounder,
  insertStartingTopics,
  offerCall,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { blockerIdEnding, daysAgo, readStoredBeenThere } from './board-fixtures';

const CLOSED_GRANTS = blockerIdEnding(1);
const OPEN_GRANTS = blockerIdEnding(2);
const CLOSED_HIRING = blockerIdEnding(3);

const CLOSED_GRANTS_HEADLINE = 'Grant decision is three months late';
const CLOSED_HIRING_HEADLINE = 'First engineering hire keeps falling through';

describe('a closed blocker, for a founder who helped on it', () => {
  let ctx: TestContext;
  let replier: TestPerson;
  let caller: TestPerson;
  let bystander: TestPerson;

  /** The ids of the shared rows `person` can read among the two closed blockers. */
  async function readableClosedRows(person: TestPerson): Promise<string[]> {
    const rows = await asPersonInTest(ctx.db, person.id, (sql) =>
      sql.query<{ blocker_id: string }>(
        `select s.blocker_id from network.shared_blockers s
         where s.blocker_id = any($1::uuid[]) order by s.blocker_id`,
        [[CLOSED_GRANTS, CLOSED_HIRING]],
      ),
    );
    return rows.map((row) => row.blocker_id);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    const asker = await insertFounder(ctx, await insertCompany(ctx));
    replier = await insertFounder(ctx, await insertCompany(ctx));
    caller = await insertFounder(ctx, await insertCompany(ctx));
    bystander = await insertFounder(ctx, await insertCompany(ctx));

    await postBlocker(ctx, asker, {
      id: CLOSED_GRANTS,
      topicId: TEST_TOPICS.grants.id,
      headline: CLOSED_GRANTS_HEADLINE,
      at: daysAgo(ctx, 6),
    });
    await postBlocker(ctx, asker, {
      id: OPEN_GRANTS,
      topicId: TEST_TOPICS.grants.id,
      headline: 'Which grant to apply for first',
      at: daysAgo(ctx, 2),
    });
    await postBlocker(ctx, asker, {
      id: CLOSED_HIRING,
      topicId: TEST_TOPICS.hiring.id,
      sharingChoice: 'with_name',
      headline: CLOSED_HIRING_HEADLINE,
      at: daysAgo(ctx, 4),
    });

    await sendReply(ctx, replier, CLOSED_GRANTS);
    await offerCall(ctx, caller, CLOSED_HIRING);
    await closeBlocker(ctx, asker, CLOSED_GRANTS);
    await closeBlocker(ctx, asker, CLOSED_HIRING, { status: 'no_longer_priority' });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('starts from a row the helper can still read, and nobody else can', async () => {
    expect(await readableClosedRows(replier)).toEqual([CLOSED_GRANTS]);
    expect(await readableClosedRows(caller)).toEqual([CLOSED_HIRING]);
    expect(await readableClosedRows(bystander)).toEqual([]);
  });

  it('is off the board of the founder who replied on it, though its topic is one they have been through', async () => {
    const board = await getHelpBoard(await personContext(ctx, replier.id));

    expect(board.beenThere.map((card) => card.blockerId)).toEqual([OPEN_GRANTS]);
    expect(board.rest).toEqual([]);
    expect(JSON.stringify(board)).not.toContain(CLOSED_GRANTS_HEADLINE);
  });

  it('is off the board of the founder who offered a call on it', async () => {
    const board = await getHelpBoard(await personContext(ctx, caller.id));

    expect(board.beenThere).toEqual([]);
    expect(board.rest.map((card) => card.blockerId)).toEqual([OPEN_GRANTS]);
    expect(JSON.stringify(board)).not.toContain(CLOSED_HIRING_HEADLINE);
  });

  it('is not counted on the tab or on the menu item', async () => {
    const replierCtx = await personContext(ctx, replier.id);
    const callerCtx = await personContext(ctx, caller.id);

    expect(await countBeenThereBlockers(replierCtx)).toBe(1);
    expect(await countBeenThereBlockers(callerCtx)).toBe(0);
    expect(await getNetworkMenuItem(replierCtx)).toEqual({ href: '/network', beenThereCount: 1 });
    expect(await getNetworkMenuItem(callerCtx)).toEqual({ href: '/network', beenThereCount: 0 });
  });

  it('refuses "I’ve been through this" on it, with the refusal an unknown blocker gets', async () => {
    const asReplier = await tapBeenThere(await personContext(ctx, replier.id), {
      blockerId: CLOSED_GRANTS,
    });
    const asCaller = await tapBeenThere(await personContext(ctx, caller.id), {
      blockerId: CLOSED_HIRING,
    });
    const unknown = await tapBeenThere(await personContext(ctx, replier.id), {
      blockerId: blockerIdEnding(99),
    });

    expect(asReplier).toMatchObject({ ok: false, error: { reason: 'blocker_not_found' } });
    expect(asCaller).toEqual(asReplier);
    expect(unknown).toEqual(asReplier);
    // Each still has the one record their reply or call offer wrote, and no tap beside it.
    expect((await readStoredBeenThere(ctx, replier)).map((record) => record.source)).toEqual([
      'replied',
    ]);
    expect((await readStoredBeenThere(ctx, caller)).map((record) => record.source)).toEqual([
      'replied',
    ]);
  });
});
