/**
 * The pilot list's Server Action, end to end without Next.js: who is let through to the
 * pilot list, what a wrong argument comes back as, and which page is rendered again after a
 * change (F14; spec 08 S11, H5, H6; ASSUMPTIONS I3).
 *
 * A Server Action can be reached by a direct POST, so every check here has to hold whatever the
 * page showed. The app's `action()` is rebuilt over the test context, and `revalidatePath` is
 * recorded instead of run (there is no Next.js request to revalidate). The features the staff
 * service imports for the flag check and for a blocker's page are replaced (CONTRACTS section 0,
 * rule 3). The two topic actions are in `topic-actions.test.ts`.
 */

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import { setPilotMembershipAction } from '@/features/staff/actions';

import { createTestContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  type TestPerson,
} from '../../support/factories';

import { readPilotListIds } from './staff-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as TestContext | null,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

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

describe('setPilotMembershipAction', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;
  let founderOnThePilot: TestPerson;

  /** A founder of a new company who is not on the pilot list. */
  async function founderOffThePilot(): Promise<TestPerson> {
    return insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
    founderOnThePilot = await insertFounder(ctx, await insertCompany(ctx));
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

  it('lets Volta staff put a founder on the list and renders the dashboard again', async () => {
    const founder = await founderOffThePilot();
    ctx.connections.session.signIn(staff.id);

    const result = await setPilotMembershipAction({ personId: founder.id, isOnPilot: true });

    expect(result).toEqual({
      ok: true,
      value: { personId: founder.id, isOnPilot: true, changed: true },
    });
    expect(await readPilotListIds(ctx)).toContain(founder.id);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/staff/dashboard');
  });

  it('lets Volta staff remove a founder, and a second press changes nothing', async () => {
    const founder = await insertFounder(ctx, await insertCompany(ctx));
    ctx.connections.session.signIn(staff.id);

    const first = await setPilotMembershipAction({ personId: founder.id, isOnPilot: false });
    const second = await setPilotMembershipAction({ personId: founder.id, isOnPilot: false });

    expect(first).toMatchObject({ ok: true, value: { changed: true } });
    expect(second).toMatchObject({ ok: true, value: { changed: false } });
    expect(await readPilotListIds(ctx)).not.toContain(founder.id);
  });

  it('refuses a call from nobody signed in', async () => {
    const founder = await founderOffThePilot();

    const result = await setPilotMembershipAction({ personId: founder.id, isOnPilot: true });

    expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
    expect(await readPilotListIds(ctx)).not.toContain(founder.id);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses a coach: a coach cannot manage the pilot list', async () => {
    const founder = await founderOffThePilot();
    ctx.connections.session.signIn(coach.id);

    const adding = await setPilotMembershipAction({ personId: founder.id, isOnPilot: true });
    const removing = await setPilotMembershipAction({
      personId: founderOnThePilot.id,
      isOnPilot: false,
    });

    expect(adding).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(removing).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
    expect(await readPilotListIds(ctx)).not.toContain(founder.id);
    expect(await readPilotListIds(ctx)).toContain(founderOnThePilot.id);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses a founder, who can neither add themselves nor remove another founder', async () => {
    const founder = await founderOffThePilot();
    ctx.connections.session.signIn(founder.id);
    const addingThemselves = await setPilotMembershipAction({
      personId: founder.id,
      isOnPilot: true,
    });
    ctx.connections.session.signIn(founderOnThePilot.id);
    const removingThemselves = await setPilotMembershipAction({
      personId: founderOnThePilot.id,
      isOnPilot: false,
    });

    expect(addingThemselves).toMatchObject({
      ok: false,
      error: { reason: 'staff_or_coach_only' },
    });
    expect(removingThemselves).toMatchObject({
      ok: false,
      error: { reason: 'staff_or_coach_only' },
    });
    expect(await readPilotListIds(ctx)).not.toContain(founder.id);
    expect(await readPilotListIds(ctx)).toContain(founderOnThePilot.id);
  });

  it('refuses everyone while the off switch is set', async () => {
    const founder = await founderOffThePilot();
    offCtx.connections.session.signIn(staff.id);
    contexts.current = offCtx;

    const result = await setPilotMembershipAction({ personId: founder.id, isOnPilot: true });

    expect(result).toMatchObject({ ok: false, error: { reason: 'network_off' } });
    expect(await readPilotListIds(ctx)).not.toContain(founder.id);
  });

  it('refuses an argument with the wrong shape, and an id that is not an id', async () => {
    ctx.connections.session.signIn(staff.id);

    const wrongShape = await setPilotMembershipAction(founderOnThePilot.id);
    const notAnId = await setPilotMembershipAction({ personId: 'mei', isOnPilot: true });
    const noChoice = await setPilotMembershipAction({ personId: founderOnThePilot.id });

    expect(wrongShape).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    expect(notAnId).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    expect(noChoice).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('answers "not found" for a person who is not a founder, and does not render the page again', async () => {
    ctx.connections.session.signIn(staff.id);

    const result = await setPilotMembershipAction({ personId: coach.id, isOnPilot: true });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'founder_not_found' },
    });
    expect(await readPilotListIds(ctx)).not.toContain(coach.id);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
