/**
 * The two Server Actions of "Who to ask next" on a blocker's own page, end to end without
 * Next.js: "Ask in the next weekly email" and "Clear" (F14; ASSUMPTIONS E14; Preksha, 11 Dec;
 * spec 08 S11).
 *
 * A Server Action can be reached by a direct POST, so every check here has to hold whatever the
 * page showed: staff are let through; a coach, a founder and a signed-out caller are refused,
 * and nothing is saved for them. The app's `action()` is rebuilt over the test context, and
 * `revalidatePath` is recorded instead of run. Nothing else is replaced: the name is saved
 * through the matching feature and checked by the database's own rules.
 */

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import { runAs } from '@/db/actor';
import {
  clearNamedFounderForBlockerAction,
  nameFounderForBlockerAction,
} from '@/features/staff/actions';

import { createTestContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  type TestPerson,
  type TestSharingChoice,
} from '../../support/factories';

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

/**
 * An id Postgres reads as a uuid that is not an RFC version 4, as a seeded or imported blocker
 * may have (and not time-ordered, which the database refuses for a blocker).
 */
const SEEDED_BLOCKER_ID = '22222222-2222-2222-2222-222222222222';

interface StoredName {
  readonly helper_id: string;
  readonly requested_by_person_id: string;
  readonly state: string;
}

describe('the actions of "Who to ask next" (E14)', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;
  let helper: TestPerson;

  /** A founder of a new company with one open blocker. */
  async function founderWithBlocker(
    sharingChoice: TestSharingChoice = 'without_name',
  ): Promise<{ readonly founder: TestPerson; readonly blockerId: string }> {
    const founder = await insertFounder(ctx, await insertCompany(ctx));
    const { blockerId } = await postBlocker(ctx, founder, { sharingChoice });
    return { founder, blockerId };
  }

  /** The name stored on one blocker, read as the service. Undefined when there is none. */
  async function storedName(blockerId: string): Promise<StoredName | undefined> {
    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<StoredName>(
        `select q.helper_id, q.requested_by_person_id, q.state
         from network.staff_ask_requests q
         where q.blocker_id = $1`,
        [blockerId],
      ),
    );
    return rows[0];
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
    helper = (await insertCompanyWithFounder(ctx)).founder;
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

  describe('nameFounderForBlockerAction', () => {
    it('lets Volta staff name a founder, and renders the blocker’s page again', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);

      const result = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });

      expect(result).toEqual({
        ok: true,
        value: { blockerId, helperId: helper.id, changed: true },
      });
      expect(await storedName(blockerId)).toEqual({
        helper_id: helper.id,
        requested_by_person_id: staff.id,
        state: 'waiting',
      });
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(`/staff/blockers/${blockerId}`);
    });

    it('is safe to press twice: the same founder again changes nothing', async () => {
      const { blockerId } = await founderWithBlocker('with_name');
      ctx.connections.session.signIn(staff.id);

      const first = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });
      const second = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });

      expect(first).toMatchObject({ ok: true, value: { changed: true } });
      expect(second).toMatchObject({ ok: true, value: { changed: false } });
    });

    it('refuses a coach: a coach names nobody', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(coach.id);

      const result = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });

      expect(result).toMatchObject({
        ok: false,
        error: {
          code: 'not_allowed',
          reason: 'staff_only',
          message: 'Only Volta staff can name a founder to ask.',
        },
      });
      expect(await storedName(blockerId)).toBeUndefined();
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a founder, who can neither name themselves nor anyone else', async () => {
      const { founder, blockerId } = await founderWithBlocker();

      ctx.connections.session.signIn(helper.id);
      const themselves = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });
      ctx.connections.session.signIn(founder.id);
      const forTheirOwn = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });

      expect(themselves).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(forTheirOwn).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(await storedName(blockerId)).toBeUndefined();
    });

    it('refuses a call from nobody signed in, and everyone while the off switch is set', async () => {
      const { blockerId } = await founderWithBlocker();

      const signedOut = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });
      offCtx.connections.session.signIn(staff.id);
      contexts.current = offCtx;
      const switchedOff = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(switchedOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await storedName(blockerId)).toBeUndefined();
    });

    it('refuses an argument with the wrong shape, and an id that is not one', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);

      const noFounder = await nameFounderForBlockerAction({ blockerId });
      const notAnId = await nameFounderForBlockerAction({ blockerId, helperId: 'sam' });
      const wrongShape = await nameFounderForBlockerAction(blockerId);

      for (const result of [noFounder, notAnId, wrongShape]) {
        expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      }
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('comes back with the database’s reason, in plain words, for a founder who cannot be named', async () => {
      const { founder, blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);

      const result = await nameFounderForBlockerAction({ blockerId, helperId: founder.id });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'conflict',
          reason: 'staff_ask_helper_is_own_company',
          message: "A founder of the blocker's own company cannot be asked about it.",
        },
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a name for an Only Volta blocker (E9)', async () => {
      const { blockerId } = await founderWithBlocker('volta_only');
      ctx.connections.session.signIn(staff.id);

      const result = await nameFounderForBlockerAction({ blockerId, helperId: helper.id });

      expect(result).toMatchObject({
        ok: false,
        error: { reason: 'staff_ask_needs_an_open_shared_blocker' },
      });
      expect(await storedName(blockerId)).toBeUndefined();
    });
  });

  describe('a blocker whose id is not a version 4 uuid (a seeded or imported row)', () => {
    it('can have a founder named for it, and the name cleared again', async () => {
      const founder = await insertFounder(ctx, await insertCompany(ctx));
      await postBlocker(ctx, founder, { id: SEEDED_BLOCKER_ID });
      ctx.connections.session.signIn(staff.id);

      const named = await nameFounderForBlockerAction({
        blockerId: SEEDED_BLOCKER_ID,
        helperId: helper.id,
      });
      const nameWhileWaiting = await storedName(SEEDED_BLOCKER_ID);
      const cleared = await clearNamedFounderForBlockerAction({ blockerId: SEEDED_BLOCKER_ID });

      expect(named).toEqual({
        ok: true,
        value: { blockerId: SEEDED_BLOCKER_ID, helperId: helper.id, changed: true },
      });
      expect(nameWhileWaiting).toMatchObject({ helper_id: helper.id, state: 'waiting' });
      expect(cleared).toEqual({ ok: true, value: { blockerId: SEEDED_BLOCKER_ID, cleared: true } });
      expect(await storedName(SEEDED_BLOCKER_ID)).toBeUndefined();
    });
  });

  describe('clearNamedFounderForBlockerAction', () => {
    it('lets Volta staff clear the waiting name, and a second press finds nothing', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);
      await nameFounderForBlockerAction({ blockerId, helperId: helper.id });
      vi.mocked(revalidatePath).mockClear();

      const first = await clearNamedFounderForBlockerAction({ blockerId });
      const second = await clearNamedFounderForBlockerAction({ blockerId });

      expect(first).toEqual({ ok: true, value: { blockerId, cleared: true } });
      expect(second).toEqual({ ok: true, value: { blockerId, cleared: false } });
      expect(await storedName(blockerId)).toBeUndefined();
      expect(revalidatePath).toHaveBeenCalledWith(`/staff/blockers/${blockerId}`);
    });

    it('refuses a coach, a founder and a signed-out caller, and the name stays', async () => {
      const { founder, blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);
      await nameFounderForBlockerAction({ blockerId, helperId: helper.id });

      ctx.connections.session.signIn(coach.id);
      const byACoach = await clearNamedFounderForBlockerAction({ blockerId });
      ctx.connections.session.signIn(founder.id);
      const byTheAsker = await clearNamedFounderForBlockerAction({ blockerId });
      ctx.connections.session.signOut();
      const signedOut = await clearNamedFounderForBlockerAction({ blockerId });

      expect(byACoach).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
      expect(byTheAsker).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(await storedName(blockerId)).toMatchObject({ state: 'waiting' });
    });

    it('refuses an id that is not one', async () => {
      ctx.connections.session.signIn(staff.id);

      const result = await clearNamedFounderForBlockerAction({ blockerId: 'a-blocker' });

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    });
  });
});
