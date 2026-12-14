/**
 * STAND-IN. The stand-in Founder OS's Server Actions, called the way a browser calls them
 * (ASSUMPTIONS J1, J3; spec 08 S11, H7): picking a person works with nobody signed in and with
 * the off switch set; Save and the form's own Submit need a signed-in founder and keep nothing
 * of the blocker section (privacy rule 5).
 *
 * The app's composition is replaced by a test context, so each action runs its whole path
 * (who is asking, the access rule, the Zod schema, the service) without Next.js or a cookie.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AppContextModule from '@/app-context';
import { asService } from '@/app-context/database';
import {
  saveUpdateDraftAction,
  signInFromForm,
  signOutFromForm,
  submitOwnUpdateAction,
} from '@/shell/actions';
import { EMPTY_UPDATE_ANSWERS } from '@/shell/schemas';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  insertCompany,
  insertFounder,
  insertStaff,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

/**
 * What the mocked composition hands out, set per test (the app with the network on, or off), and
 * a record of which pages an action had rendered again.
 */
const harness = vi.hoisted(() => ({
  ctx: null as TestContext | null,
  revalidatePath: vi.fn<(path: string) => void>(),
}));

function currentContext(): TestContext {
  if (harness.ctx === null) throw new Error('The test has not chosen a context yet.');
  return harness.ctx;
}

vi.mock('@/app-context', async (importOriginal) => ({
  ...(await importOriginal<typeof AppContextModule>()),
  getAppContext: () => Promise.resolve(currentContext()),
  getPrototypeStandins: () =>
    Promise.resolve({
      session: {
        getSignedInPersonId: () => currentContext().connections.session.getSignedInPersonId(),
        signInAs: (personId: string) => {
          currentContext().connections.session.signIn(personId);
          return Promise.resolve();
        },
        signOut: () => {
          currentContext().connections.session.signOut();
          return Promise.resolve();
        },
      },
    }),
}));
// Outside a Next.js request there is no page to render again: the call is recorded instead.
vi.mock('next/cache', () => ({ revalidatePath: harness.revalidatePath }));
vi.mock('@/features/board', () => ({ getNetworkMenuItem: vi.fn() }));
// The rest of the matching feature is not loaded, but the month IS its real rule: a double that
// read the month in UTC could not tell the Atlantic month from the UTC one (CONTRACTS, position
// 10; E2).
vi.mock('@/features/matching', async () => {
  const { atlanticMonthOf } = await import('@/features/matching/calendar');
  return { atlanticMonthOf };
});
vi.mock('@/prototype/seed', () => ({ ensureSeeded: vi.fn() }));

function signInForm(personId: string, returnTo?: string): FormData {
  const formData = new FormData();
  formData.set('personId', personId);
  if (returnTo !== undefined) formData.set('returnTo', returnTo);
  return formData;
}

describe("the stand-in Founder OS's Server Actions", () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let company: TestCompany;
  let founder: TestPerson;
  let staff: TestPerson;

  async function storedDraftAnswers(): Promise<unknown[]> {
    const rows = await asService(ctx, (sql) =>
      sql.query<{ answers: unknown }>(
        `select d.answers from os.monthly_update_drafts d where d.company_id = $1`,
        [company.id],
      ),
    );
    return rows.map((row) => row.answers);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    company = await insertCompany(ctx);
    founder = await insertFounder(ctx, company);
    staff = await insertStaff(ctx);
  });

  beforeEach(async () => {
    harness.ctx = ctx;
    harness.revalidatePath.mockReset();
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    await asService(ctx, (sql) => sql.query(`delete from os.monthly_update_drafts`));
    await asService(ctx, (sql) => sql.query(`delete from os.monthly_updates`));
  });

  async function storedUpdateAnswers(): Promise<unknown[]> {
    const rows = await asService(ctx, (sql) =>
      sql.query<{ answers: unknown }>(
        `select u.answers from os.monthly_updates u where u.company_id = $1`,
        [company.id],
      ),
    );
    return rows.map((row) => row.answers);
  }

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('signInFromForm', () => {
    it('signs in the person picked and goes to the page the link named', async () => {
      const target = await redirectTargetOf(
        signInFromForm(signInForm(founder.id, '/network?tab=find')),
      );

      expect(target).toBe('/network?tab=find');
      expect(await ctx.connections.session.getSignedInPersonId()).toBe(founder.id);
    });

    it('goes to the dashboard when no page was named', async () => {
      const target = await redirectTargetOf(signInFromForm(signInForm(staff.id)));

      expect(target).toBe('/dashboard');
      expect(await ctx.connections.session.getSignedInPersonId()).toBe(staff.id);
    });

    it('never sends the person to another site', async () => {
      const target = await redirectTargetOf(
        signInFromForm(signInForm(founder.id, 'https://elsewhere.example/steal')),
      );

      expect(target).toBe('/dashboard');
    });

    it('works while the off switch is set', async () => {
      harness.ctx = offCtx;

      const target = await redirectTargetOf(signInFromForm(signInForm(founder.id, '/settings')));

      expect(target).toBe('/settings');
      expect(await offCtx.connections.session.getSignedInPersonId()).toBe(founder.id);
    });

    it('goes back to the list with a message when the person is not known', async () => {
      const target = await redirectTargetOf(
        signInFromForm(signInForm(randomUUID(), '/network/past')),
      );

      expect(target).toBe('/sign-in?failed=1&returnTo=%2Fnetwork%2Fpast');
      expect(await ctx.connections.session.getSignedInPersonId()).toBeNull();
    });

    it('goes back to the list when the form carries no usable id', async () => {
      const target = await redirectTargetOf(signInFromForm(new FormData()));

      expect(target).toBe('/sign-in?failed=1');
      expect(await ctx.connections.session.getSignedInPersonId()).toBeNull();
    });
  });

  describe('signOutFromForm', () => {
    it('ends the session and goes to the sign-in page', async () => {
      ctx.connections.session.signIn(founder.id);

      const target = await redirectTargetOf(signOutFromForm());

      expect(target).toBe('/sign-in');
      expect(await ctx.connections.session.getSignedInPersonId()).toBeNull();
    });

    it('sends somebody whose session had already ended to the sign-in page too', async () => {
      expect(await redirectTargetOf(signOutFromForm())).toBe('/sign-in');
    });
  });

  describe('saveUpdateDraftAction', () => {
    it('refuses somebody who is not signed in, and keeps nothing', async () => {
      const result = await saveUpdateDraftAction({
        answers: { traction: 'x', volta_help: '' },
      });

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(await storedDraftAnswers()).toEqual([]);
    });

    it("keeps a signed-in founder's answers", async () => {
      ctx.connections.session.signIn(founder.id);

      const result = await saveUpdateDraftAction({
        answers: { traction: 'We signed a pilot.', volta_help: 'A second one.' },
      });

      expect(result).toMatchObject({ ok: true, value: { month: '2026-11' } });
      expect(await storedDraftAnswers()).toEqual([
        { ...EMPTY_UPDATE_ANSWERS, traction: 'We signed a pilot.', volta_help: 'A second one.' },
      ]);
    });

    it('saves under the Atlantic month: late on 30 November in Halifax is still November', async () => {
      // 02:00 UTC on 1 December is 10 pm on 30 November in Halifax (E2; CONTRACTS, position 10).
      const lastEveningCtx = await createTestContext({
        db: ctx.db,
        now: '2026-12-01T02:00:00.000Z',
      });
      harness.ctx = lastEveningCtx;
      lastEveningCtx.connections.session.signIn(founder.id);

      const result = await saveUpdateDraftAction({
        answers: { traction: 'Closed the month', volta_help: '' },
      });

      expect(result).toMatchObject({ ok: true, value: { month: '2026-11' } });
    });

    it('has the form’s page rendered again after a save, so Back never shows the answers as they were', async () => {
      ctx.connections.session.signIn(founder.id);

      await saveUpdateDraftAction({ answers: { traction: 'Saved', volta_help: '' } });

      expect(harness.revalidatePath.mock.calls).toEqual([['/monthly-update']]);
    });

    it('renders nothing again when the save was refused', async () => {
      await saveUpdateDraftAction({ answers: { traction: 'x', volta_help: '' } });
      ctx.connections.session.signIn(staff.id);
      await saveUpdateDraftAction({ answers: { traction: 'x', volta_help: '' } });
      ctx.connections.session.signIn(founder.id);
      await saveUpdateDraftAction({ answers: { traction: { nested: true } } });

      expect(harness.revalidatePath).not.toHaveBeenCalled();
    });

    it('drops every field of the blocker section before anything is kept', async () => {
      ctx.connections.session.signIn(founder.id);

      const result = await saveUpdateDraftAction({
        answers: {
          traction: 'Fine',
          'network-new-blocker-1': 'An unfinished blocker',
          'network-status-1': 'still_stuck',
        },
      });

      expect(result.ok).toBe(true);
      expect(await storedDraftAnswers()).toEqual([{ ...EMPTY_UPDATE_ANSWERS, traction: 'Fine' }]);
    });

    it('works while the off switch is set: the form is the OS’s own', async () => {
      harness.ctx = offCtx;
      offCtx.connections.session.signIn(founder.id);

      const result = await saveUpdateDraftAction({
        answers: { traction: 'Still saved', volta_help: '' },
      });

      expect(result.ok).toBe(true);
      expect(await storedDraftAnswers()).toHaveLength(1);
    });

    it('refuses a signed-in member of staff', async () => {
      ctx.connections.session.signIn(staff.id);

      const result = await saveUpdateDraftAction({
        answers: { traction: 'x', volta_help: '' },
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'founders_only' },
      });
    });

    it.each([
      ['nothing at all', undefined],
      ['an answer that is not text', { answers: { traction: { nested: true } } }],
      ['an answer over the limit', { answers: { traction: 'a'.repeat(2001) } }],
    ])('refuses %s as invalid input, and keeps nothing', async (_what, input) => {
      ctx.connections.session.signIn(founder.id);

      const result = await saveUpdateDraftAction(input);

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await storedDraftAnswers()).toEqual([]);
    });
  });

  describe('submitOwnUpdateAction', () => {
    it('refuses somebody who is not signed in, and records nothing', async () => {
      const result = await submitOwnUpdateAction({ answers: { traction: 'x' } });

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(await storedUpdateAnswers()).toEqual([]);
    });

    it("records a founder's update, renders the form and the dashboard again, and goes back to the form", async () => {
      harness.ctx = offCtx;
      offCtx.connections.session.signIn(founder.id);

      const target = await redirectTargetOf(
        submitOwnUpdateAction({ answers: { traction: 'Two pilots signed.', mrr_cad: '5000' } }),
      );

      expect(target).toBe('/monthly-update');
      expect(harness.revalidatePath.mock.calls).toEqual([['/monthly-update'], ['/dashboard']]);
      expect(await storedUpdateAnswers()).toEqual([
        { ...EMPTY_UPDATE_ANSWERS, traction: 'Two pilots signed.', mrr_cad: '5000' },
      ]);
    });

    it('drops every field of the blocker section before anything is recorded', async () => {
      ctx.connections.session.signIn(founder.id);

      await redirectTargetOf(
        submitOwnUpdateAction({
          answers: { traction: 'Fine', 'network-new-blocker-1': 'An unfinished blocker' },
        }),
      );

      expect(await storedUpdateAnswers()).toEqual([{ ...EMPTY_UPDATE_ANSWERS, traction: 'Fine' }]);
    });

    it('refuses a coaching switch that is not on or off, and records nothing', async () => {
      ctx.connections.session.signIn(founder.id);

      const result = await submitOwnUpdateAction({ answers: { coaching_interest: 'maybe' } });

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(harness.revalidatePath).not.toHaveBeenCalled();
      expect(await storedUpdateAnswers()).toEqual([]);
    });
  });
});
