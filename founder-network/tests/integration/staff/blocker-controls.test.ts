/**
 * The two Server Actions behind the staff controls on a blocker's own page, end to end without
 * Next.js: "Close blocker" and "Take down" (F14; ASSUMPTIONS I5, B18; Preksha, 11 Dec; spec 08
 * S11).
 *
 * A Server Action can be reached by a direct POST, so every check here has to hold whatever the
 * page showed: staff are let through, a coach, a founder and a signed-out caller are refused,
 * and nothing is changed for them. The app's `action()` is rebuilt over the test context, and
 * `revalidatePath` is recorded instead of run. Nothing else is replaced: the close and the
 * take-down run through the blockers feature and the database's own functions.
 */

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import { runAs } from '@/db/actor';
import { closeStaffBlockerAction, takeDownStaffBlockerAction } from '@/features/staff/actions';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  sendReply,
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
const SECOND_SEEDED_BLOCKER_ID = '33333333-3333-3333-3333-333333333333';

interface BlockerEnd {
  readonly status: string;
  readonly closed_by_role: string | null;
  readonly closed_by_person_id: string | null;
  readonly what_helped: string | null;
  readonly helped_by_person_id: string | null;
}

describe('the staff controls on a blocker’s own page', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;

  /** A founder of a new company with one open blocker. */
  async function founderWithBlocker(
    sharingChoice: TestSharingChoice = 'without_name',
  ): Promise<{ readonly founder: TestPerson; readonly blockerId: string }> {
    const founder = await insertFounder(ctx, await insertCompany(ctx));
    const { blockerId } = await postBlocker(ctx, founder, { sharingChoice });
    return { founder, blockerId };
  }

  /** How one blocker stands, read as the service. Undefined once the blocker is gone. */
  async function endOf(blockerId: string): Promise<BlockerEnd | undefined> {
    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<BlockerEnd>(
        `select b.status, o.closed_by_role, o.closed_by_person_id, o.what_helped,
                o.helped_by_person_id
         from network.blockers b
         left join network.outcomes o on o.blocker_id = b.id
         where b.id = $1`,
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

  describe('closeStaffBlockerAction', () => {
    it('lets Volta staff close an open blocker, and renders its page and the dashboard again', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);

      const result = await closeStaffBlockerAction({ blockerId, status: 'no_longer_priority' });

      expect(result).toEqual({
        ok: true,
        value: { blockerId, changed: true, status: 'no_longer_priority' },
      });
      expect(await endOf(blockerId)).toEqual({
        status: 'no_longer_priority',
        closed_by_role: 'staff',
        closed_by_person_id: staff.id,
        what_helped: null,
        helped_by_person_id: null,
      });
      expect(vi.mocked(revalidatePath).mock.calls).toEqual([
        [`/staff/blockers/${blockerId}`],
        ['/staff/dashboard'],
      ]);
    });

    it('closes an Only Volta blocker too: staff read and end every blocker of the programme', async () => {
      const { blockerId } = await founderWithBlocker('volta_only');
      ctx.connections.session.signIn(staff.id);

      const result = await closeStaffBlockerAction({ blockerId, status: 'solved' });

      expect(result).toMatchObject({ ok: true, value: { changed: true } });
      expect(await endOf(blockerId)).toMatchObject({ status: 'solved', closed_by_role: 'staff' });
    });

    it('is safe to press twice: the same status again changes nothing', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);

      const first = await closeStaffBlockerAction({ blockerId, status: 'solved' });
      const second = await closeStaffBlockerAction({ blockerId, status: 'solved' });

      expect(first).toMatchObject({ ok: true, value: { changed: true } });
      expect(second).toMatchObject({ ok: true, value: { changed: false, status: 'solved' } });
    });

    it('refuses a blocker that already has another final status, and leaves it as it ended', async () => {
      const { founder, blockerId } = await founderWithBlocker();
      await closeBlocker(ctx, founder, blockerId, { status: 'solved' });
      ctx.connections.session.signIn(staff.id);

      const result = await closeStaffBlockerAction({ blockerId, status: 'no_longer_priority' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_already_closed' },
      });
      expect(await endOf(blockerId)).toMatchObject({ status: 'solved', closed_by_role: 'founder' });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a coach, and the blocker stays open', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(coach.id);

      const result = await closeStaffBlockerAction({ blockerId, status: 'solved' });

      expect(result).toMatchObject({
        ok: false,
        error: {
          code: 'not_allowed',
          reason: 'staff_only',
          message: 'Only Volta staff can close a blocker or take it down.',
        },
      });
      expect(await endOf(blockerId)).toMatchObject({ status: 'open', closed_by_role: null });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses the founder who posted it: a founder closes a blocker from their own page', async () => {
      const { founder, blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(founder.id);

      const result = await closeStaffBlockerAction({ blockerId, status: 'solved' });

      expect(result).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(await endOf(blockerId)).toMatchObject({ status: 'open' });
    });

    it('refuses a call from nobody signed in, and everyone while the off switch is set', async () => {
      const { blockerId } = await founderWithBlocker();

      const signedOut = await closeStaffBlockerAction({ blockerId, status: 'solved' });
      offCtx.connections.session.signIn(staff.id);
      contexts.current = offCtx;
      const switchedOff = await closeStaffBlockerAction({ blockerId, status: 'solved' });

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(switchedOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await endOf(blockerId)).toMatchObject({ status: 'open' });
    });

    it('refuses a status that is not one of the three, an id that is not one, and no status at all', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);

      const stillStuck = await closeStaffBlockerAction({ blockerId, status: 'still_stuck' });
      const open = await closeStaffBlockerAction({ blockerId, status: 'open' });
      const notAnId = await closeStaffBlockerAction({ blockerId: 'a-blocker', status: 'solved' });
      const noStatus = await closeStaffBlockerAction({ blockerId });

      for (const result of [stillStuck, open, notAnId, noStatus]) {
        expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      }
      expect(await endOf(blockerId)).toMatchObject({ status: 'open' });
    });

    it('answers "not found" for a blocker that does not exist', async () => {
      ctx.connections.session.signIn(staff.id);

      const result = await closeStaffBlockerAction({
        blockerId: '8f2d1c5e-3a47-4b0d-9e61-7c4a2b9d0f13',
        status: 'solved',
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
    });
  });

  describe('a blocker whose id is not a version 4 uuid (a seeded or imported row)', () => {
    it('is closed by Volta staff like any other', async () => {
      const founder = await insertFounder(ctx, await insertCompany(ctx));
      await postBlocker(ctx, founder, { id: SEEDED_BLOCKER_ID });
      ctx.connections.session.signIn(staff.id);

      const result = await closeStaffBlockerAction({
        blockerId: SEEDED_BLOCKER_ID,
        status: 'solved',
      });

      expect(result).toEqual({
        ok: true,
        value: { blockerId: SEEDED_BLOCKER_ID, changed: true, status: 'solved' },
      });
      expect(await endOf(SEEDED_BLOCKER_ID)).toMatchObject({
        status: 'solved',
        closed_by_role: 'staff',
      });
    });

    it('is taken down by Volta staff like any other', async () => {
      const founder = await insertFounder(ctx, await insertCompany(ctx));
      await postBlocker(ctx, founder, { id: SECOND_SEEDED_BLOCKER_ID });
      ctx.connections.session.signIn(staff.id);

      const target = await redirectTargetOf(
        takeDownStaffBlockerAction({ blockerId: SECOND_SEEDED_BLOCKER_ID }),
      );

      expect(target).toBe('/staff/dashboard');
      expect(await endOf(SECOND_SEEDED_BLOCKER_ID)).toBeUndefined();
    });
  });

  describe('takeDownStaffBlockerAction', () => {
    it('lets Volta staff take an open blocker down, with its reply, and moves on to the dashboard', async () => {
      const { blockerId } = await founderWithBlocker('with_name');
      const helper = await insertFounder(ctx, await insertCompany(ctx));
      await sendReply(ctx, helper, blockerId);
      ctx.connections.session.signIn(staff.id);

      const target = await redirectTargetOf(takeDownStaffBlockerAction({ blockerId }));

      expect(target).toBe('/staff/dashboard');
      expect(await endOf(blockerId)).toBeUndefined();
      const left = await runAs(ctx.db, { kind: 'service' }, (sql) =>
        sql.query<{ replies: number; removals: number }>(
          `select (select count(*)::int from network.replies r where r.blocker_id = $1) as replies,
                  (select count(*)::int from network.blocker_removals m
                   where m.blocker_id = $1 and m.removed_by_role = 'staff'
                     and m.removed_by_person_id = $2) as removals`,
          [blockerId, staff.id],
        ),
      );
      expect(left).toEqual([{ replies: 0, removals: 1 }]);
      expect(vi.mocked(revalidatePath).mock.calls).toEqual([
        ['/staff/dashboard'],
        [`/staff/blockers/${blockerId}`],
      ]);
    });

    it('lets Volta staff take a closed blocker down too (I5: any blocker, at any time)', async () => {
      const { founder, blockerId } = await founderWithBlocker();
      await closeBlocker(ctx, founder, blockerId, { status: 'solved' });
      ctx.connections.session.signIn(staff.id);

      const target = await redirectTargetOf(takeDownStaffBlockerAction({ blockerId }));

      expect(target).toBe('/staff/dashboard');
      expect(await endOf(blockerId)).toBeUndefined();
    });

    it('is safe to press twice: the second press finds nothing and ends on the dashboard too', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(staff.id);

      await redirectTargetOf(takeDownStaffBlockerAction({ blockerId }));
      const second = await redirectTargetOf(takeDownStaffBlockerAction({ blockerId }));

      expect(second).toBe('/staff/dashboard');
    });

    it('refuses a coach, and the blocker stays', async () => {
      const { blockerId } = await founderWithBlocker();
      ctx.connections.session.signIn(coach.id);

      const result = await takeDownStaffBlockerAction({ blockerId });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
      expect(await endOf(blockerId)).toMatchObject({ status: 'open' });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses the founder who posted it and a founder of another company alike', async () => {
      const { founder, blockerId } = await founderWithBlocker();
      const other = await insertFounder(ctx, await insertCompany(ctx));

      ctx.connections.session.signIn(founder.id);
      const own = await takeDownStaffBlockerAction({ blockerId });
      ctx.connections.session.signIn(other.id);
      const someoneElses = await takeDownStaffBlockerAction({ blockerId });

      expect(own).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(someoneElses).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(await endOf(blockerId)).toMatchObject({ status: 'open' });
    });

    it('refuses a call from nobody signed in, everyone while the off switch is set, and an id that is not one', async () => {
      const { blockerId } = await founderWithBlocker();

      const signedOut = await takeDownStaffBlockerAction({ blockerId });
      ctx.connections.session.signIn(staff.id);
      const notAnId = await takeDownStaffBlockerAction({ blockerId: 'a-blocker' });
      offCtx.connections.session.signIn(staff.id);
      contexts.current = offCtx;
      const switchedOff = await takeDownStaffBlockerAction({ blockerId });

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(notAnId).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(switchedOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await endOf(blockerId)).toMatchObject({ status: 'open' });
    });
  });
});
