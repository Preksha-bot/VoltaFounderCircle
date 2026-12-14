/**
 * The board's two Server Actions, end to end without Next.js: who is let through, what a wrong
 * argument comes back as, and which page is rendered again after a save (spec 08 S11; F3).
 *
 * A Server Action can be reached by a direct POST, so every check here has to hold whatever the
 * page showed. The app's `action()` is rebuilt over the test context, and `revalidatePath` is
 * recorded instead of run (there is no Next.js request to revalidate).
 */

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import { removeBeenThereAction, tapBeenThereAction } from '@/features/board/actions';

import { createTestContext, type TestContext } from '../../support/context';
import {
  insertBeenThereHistory,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { blockerIdEnding, readStoredBeenThere } from './board-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as TestContext | null,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('@/app-context/action', async (importOriginal) => {
  const original = await importOriginal<typeof ActionModule>();
  return {
    ...original,
    action: original.createActionBuilder(() => {
      if (contexts.current === null) throw new Error('The test has not set its context yet.');
      return Promise.resolve(contexts.current);
    }),
  };
});

const GRANTS_CARD = blockerIdEnding(1);

describe('the board’s Server Actions', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;

  /** A founder of a new company, signed in for the calls that follow. */
  async function signInNewFounder(): Promise<TestPerson> {
    const founder = await insertFounder(ctx, await insertCompany(ctx));
    ctx.connections.session.signIn(founder.id);
    return founder;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
    const asker = await insertFounder(ctx, await insertCompany(ctx));
    await postBlocker(ctx, asker, { id: GRANTS_CARD, topicId: TEST_TOPICS.grants.id });
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
    staff = await insertStaff(ctx);
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(revalidatePath).mockClear();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('tapBeenThereAction', () => {
    it('records the tap for a founder with the network and renders the network page again', async () => {
      const founder = await signInNewFounder();

      const result = await tapBeenThereAction({ blockerId: GRANTS_CARD });

      expect(result).toMatchObject({ ok: true, value: { topic: { id: 'grants' }, wasNew: true } });
      expect(await readStoredBeenThere(ctx, founder)).toHaveLength(1);
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/network');
    });

    it('refuses a call from nobody signed in', async () => {
      const result = await tapBeenThereAction({ blockerId: GRANTS_CARD });

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses staff and a founder who is not on the pilot list', async () => {
      ctx.connections.session.signIn(staff.id);
      const asStaff = await tapBeenThereAction({ blockerId: GRANTS_CARD });
      ctx.connections.session.signIn(founderOffThePilot.id);
      const offThePilot = await tapBeenThereAction({ blockerId: GRANTS_CARD });

      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(offThePilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
      expect(await readStoredBeenThere(ctx, staff)).toEqual([]);
      expect(await readStoredBeenThere(ctx, founderOffThePilot)).toEqual([]);
    });

    it('refuses everyone while the off switch is set', async () => {
      const founder = await signInNewFounder();
      offCtx.connections.session.signIn(founder.id);
      contexts.current = offCtx;

      const result = await tapBeenThereAction({ blockerId: GRANTS_CARD });

      expect(result).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readStoredBeenThere(ctx, founder)).toEqual([]);
    });

    it('refuses an argument that is not a blocker id, and one with the wrong shape', async () => {
      await signInNewFounder();

      const notAnId = await tapBeenThereAction({ blockerId: 'grants' });
      const wrongShape = await tapBeenThereAction('grants');

      expect(notAnId).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(wrongShape).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    });

    it('does not render the page again when the board shows the founder no such card', async () => {
      await signInNewFounder();

      const result = await tapBeenThereAction({ blockerId: blockerIdEnding(99) });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe('removeBeenThereAction', () => {
    it('takes the topic off the founder’s list and renders Settings again', async () => {
      const founder = await signInNewFounder();
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.hiring.id);

      const result = await removeBeenThereAction({ topicId: TEST_TOPICS.hiring.id });

      expect(result).toEqual({ ok: true, value: { removedCount: 1 } });
      expect(await readStoredBeenThere(ctx, founder)).toEqual([]);
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/settings');
    });

    it('refuses a call from nobody signed in, and leaves every list as it was', async () => {
      const founder = await insertFounder(ctx, await insertCompany(ctx));
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.hiring.id);

      const result = await removeBeenThereAction({ topicId: TEST_TOPICS.hiring.id });

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(await readStoredBeenThere(ctx, founder)).toHaveLength(1);
    });

    it('refuses staff and a founder who is not on the pilot list, and removes nothing', async () => {
      const offThePilot = await insertFounder(ctx, await insertCompany(ctx), {
        onPilotList: false,
      });
      await insertBeenThereHistory(ctx, offThePilot, TEST_TOPICS.hiring.id);

      ctx.connections.session.signIn(staff.id);
      const asStaff = await removeBeenThereAction({ topicId: TEST_TOPICS.hiring.id });
      ctx.connections.session.signIn(offThePilot.id);
      const asOffThePilot = await removeBeenThereAction({ topicId: TEST_TOPICS.hiring.id });

      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(asOffThePilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
      expect(await readStoredBeenThere(ctx, offThePilot)).toHaveLength(1);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses everyone while the off switch is set, and removes nothing', async () => {
      const founder = await signInNewFounder();
      await insertBeenThereHistory(ctx, founder, TEST_TOPICS.hiring.id);
      offCtx.connections.session.signIn(founder.id);
      contexts.current = offCtx;

      const result = await removeBeenThereAction({ topicId: TEST_TOPICS.hiring.id });

      expect(result).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readStoredBeenThere(ctx, founder)).toHaveLength(1);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses an argument that is not a topic id', async () => {
      await signInNewFounder();

      const result = await removeBeenThereAction({ topicId: 'Hiring; drop table' });

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });
});
