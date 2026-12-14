/**
 * The blockers feature's five Server Actions, end to end without Next.js: who is let through,
 * what a wrong argument comes back as, where a save redirects, and that a refused save keeps the
 * founder on the open page with nothing saved (spec 08 S4, S6, S8, S9, S11, S12; spec 03 R30,
 * R31).
 *
 * A Server Action can be reached by a direct POST, so every check here has to hold whatever the
 * page showed. The app's `action()` is rebuilt over the test context, and `revalidatePath` is
 * recorded instead of run (there is no Next.js request to revalidate). The tidy step is plain
 * data of its contract's types.
 */

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import {
  postBlockerAction,
  previewBlockersAction,
  setBlockerStatusAction,
  submitUpdateWithBlockersAction,
  takeDownBlockerAction,
} from '@/features/blockers/actions';
import { tidyBlockers } from '@/features/tidy';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import {
  cardInput,
  cardWithoutChoice,
  countRows,
  oneBlocker,
  readStoredBlockers,
  solved,
  stillStuck,
  THIS_MONTH,
} from './blockers-fixtures';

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

vi.mock('@/features/tidy', () => ({ tidyBlockers: vi.fn(), readNewTopicOffer: vi.fn() }));
vi.mock('@/features/help', () => ({
  summariseHelpOnBlockers: vi.fn(() => Promise.resolve([])),
  listMyDidYouTalkQuestions: vi.fn(() => Promise.resolve([])),
}));
vi.mock('@/features/board', () => ({
  listBestAnswersForTopics: vi.fn(() => Promise.resolve([])),
  countBeenThereBlockers: vi.fn(() => Promise.resolve(0)),
}));

const ANSWERS = { went_well: 'Two pilots signed.', working_on_next: 'Pricing.' };
const PREVIEW = {
  boxes: [{ boxId: 'box-1', text: 'Our buyer went quiet.' }],
  closingBlockerIds: [],
};

describe('the blockers feature’s Server Actions', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let founderOffThePilot: TestPerson;

  /** A founder of a new company, signed in for the calls that follow. */
  async function signInNewFounder(): Promise<{ company: TestCompany; founder: TestPerson }> {
    const company = await insertCompany(ctx);
    const founder = await insertFounder(ctx, company);
    ctx.connections.session.signIn(founder.id);
    return { company, founder };
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(revalidatePath).mockClear();
    vi.mocked(tidyBlockers).mockReset().mockResolvedValue([oneBlocker()]);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('previewBlockersAction', () => {
    it('returns the cards to the open page and saves, redirects and re-renders nothing', async () => {
      await signInNewFounder();
      const before = await countRows(ctx);

      const result = await previewBlockersAction(PREVIEW);

      expect(result).toMatchObject({ ok: true, value: { cards: [{ boxId: 'box-1' }] } });
      expect(await countRows(ctx)).toEqual(before);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('sends nothing to the tidy step for nobody, staff, a founder off the pilot list or the off switch', async () => {
      const signedOut = await previewBlockersAction(PREVIEW);
      ctx.connections.session.signIn(staff.id);
      const asStaff = await previewBlockersAction(PREVIEW);
      ctx.connections.session.signIn(founderOffThePilot.id);
      const offThePilot = await previewBlockersAction(PREVIEW);
      const { founder } = await signInNewFounder();
      offCtx.connections.session.signIn(founder.id);
      contexts.current = offCtx;
      const switchedOff = await previewBlockersAction(PREVIEW);

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(offThePilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
      expect(switchedOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(tidyBlockers).not.toHaveBeenCalled();
    });

    it('refuses an argument that is not shaped as the form sends it', async () => {
      await signInNewFounder();

      const empty = await previewBlockersAction({ boxes: [], closingBlockerIds: [] });
      const nothing = await previewBlockersAction(undefined);

      expect(empty).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(nothing).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(tidyBlockers).not.toHaveBeenCalled();
    });
  });

  describe('submitUpdateWithBlockersAction', () => {
    it('saves the update and its blockers, then redirects once to "How can I help?"', async () => {
      const { company } = await signInNewFounder();
      const card = cardInput();

      const target = await redirectTargetOf(
        submitUpdateWithBlockersAction({
          updateMonth: THIS_MONTH,
          updateAnswers: ANSWERS,
          statusTaps: [],
          newBlockers: [card],
        }),
      );

      expect(target).toBe('/network?tab=help');
      expect(await readStoredBlockers(ctx, company.id)).toMatchObject([
        { id: card.id, updateMonth: THIS_MONTH },
      ]);
    });

    it('marks the form and the dashboard as changed before it redirects, so "Back" shows neither as it was', async () => {
      await signInNewFounder();

      await redirectTargetOf(
        submitUpdateWithBlockersAction({
          updateMonth: THIS_MONTH,
          updateAnswers: ANSWERS,
          statusTaps: [],
          newBlockers: [],
        }),
      );

      expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/monthly-update'], ['/dashboard']]);
    });

    it('lands a founder with no new blocker the same way', async () => {
      await signInNewFounder();

      const target = await redirectTargetOf(
        submitUpdateWithBlockersAction({
          updateMonth: THIS_MONTH,
          updateAnswers: ANSWERS,
          statusTaps: [],
          newBlockers: [],
        }),
      );

      expect(target).toBe('/network?tab=help');
    });

    it('makes no copy when the last Submit is pressed a second time', async () => {
      const { company } = await signInNewFounder();
      const save = {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardInput()],
      };

      await redirectTargetOf(submitUpdateWithBlockersAction(save));
      const again = await redirectTargetOf(submitUpdateWithBlockersAction(save));

      expect(again).toBe('/network?tab=help');
      expect(await readStoredBlockers(ctx, company.id)).toHaveLength(1);
    });

    it('returns a refusal to the open page, with nothing saved and no redirect', async () => {
      const { founder } = await signInNewFounder();
      const open = await postBlocker(ctx, founder, { at: new Date('2026-10-05T12:00:00.000Z') });
      const before = await countRows(ctx);

      // The open blocker needs a status for this month and gets none (spec 01 B-8).
      const result = await submitUpdateWithBlockersAction({
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardInput()],
      });

      expect(open.blockerId).toBeDefined();
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'status_tap_missing' },
      });
      expect(await countRows(ctx)).toEqual(before);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('renders the form again when a blocker on it was closed by a co-founder meanwhile, so the founder is not held by a status they cannot take back', async () => {
      const { company, founder } = await signInNewFounder();
      const coFounder = await insertFounder(ctx, company);
      const { blockerId } = await postBlocker(ctx, founder, {
        at: new Date('2026-10-05T12:00:00.000Z'),
      });
      // The founder's form is open with "Still stuck" picked; the co-founder closes the blocker.
      const save = {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [stillStuck(blockerId)],
        newBlockers: [cardInput()],
      };
      await closeBlocker(ctx, coFounder, blockerId);
      const before = await countRows(ctx);

      const refused = await submitUpdateWithBlockersAction(save);

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_already_closed' },
      });
      expect(await countRows(ctx)).toEqual(before);
      expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/monthly-update']]);

      // The form rendered again no longer lists the blocker, so the next press sends no tap for
      // it (`draftsOfOpenBlockers`) and the same cards go through.
      const target = await redirectTargetOf(
        submitUpdateWithBlockersAction({ ...save, statusTaps: [] }),
      );

      expect(target).toBe('/network?tab=help');
    });

    it('renders the form again when a blocker on it was taken down by a co-founder meanwhile', async () => {
      const { company, founder } = await signInNewFounder();
      const coFounder = await insertFounder(ctx, company);
      const { blockerId } = await postBlocker(ctx, founder, {
        at: new Date('2026-10-05T12:00:00.000Z'),
      });
      ctx.connections.session.signIn(coFounder.id);
      await redirectTargetOf(takeDownBlockerAction({ blockerId }));
      ctx.connections.session.signIn(founder.id);
      vi.mocked(revalidatePath).mockClear();

      const refused = await submitUpdateWithBlockersAction({
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [stillStuck(blockerId)],
        newBlockers: [],
      });

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
      expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/monthly-update']]);
    });

    it('does not redirect when a co-founder’s update was already in, so the page can say so', async () => {
      const { company, founder } = await signInNewFounder();
      const coFounder = await insertFounder(ctx, company);
      await redirectTargetOf(
        submitUpdateWithBlockersAction({
          updateMonth: THIS_MONTH,
          updateAnswers: ANSWERS,
          statusTaps: [],
          newBlockers: [],
        }),
      );
      ctx.connections.session.signIn(coFounder.id);
      vi.mocked(revalidatePath).mockClear();
      const card = cardInput();

      const result = await submitUpdateWithBlockersAction({
        updateMonth: THIS_MONTH,
        updateAnswers: { went_well: 'A different answer.' },
        statusTaps: [],
        newBlockers: [card],
      });

      expect(founder.id).not.toBe(coFounder.id);
      expect(result).toMatchObject({
        ok: true,
        value: { updateWasRecorded: false, savedBlockers: [{ blockerId: card.id, wasNew: true }] },
      });
      // Marking any page as changed makes Next.js render the open page again, and the form's
      // page would then show the co-founder's update in place of the message.
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses nobody signed in, staff and the off switch, and saves nothing', async () => {
      const save = {
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardInput()],
      };
      const before = await countRows(ctx);

      const signedOut = await submitUpdateWithBlockersAction(save);
      ctx.connections.session.signIn(staff.id);
      const asStaff = await submitUpdateWithBlockersAction(save);
      const { founder } = await signInNewFounder();
      offCtx.connections.session.signIn(founder.id);
      contexts.current = offCtx;
      const switchedOff = await submitUpdateWithBlockersAction(save);

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(switchedOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('refuses a card without a who-sees-it choice before the service is reached', async () => {
      await signInNewFounder();
      const before = await countRows(ctx);

      const result = await submitUpdateWithBlockersAction({
        updateMonth: THIS_MONTH,
        updateAnswers: ANSWERS,
        statusTaps: [],
        newBlockers: [cardWithoutChoice()],
      });

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await countRows(ctx)).toEqual(before);
    });
  });

  describe('postBlockerAction', () => {
    it('posts every finished card, then redirects once to the network page', async () => {
      const { company } = await signInNewFounder();
      const cards = [cardInput(), cardInput({ sharingChoice: 'volta_only' })];

      const target = await redirectTargetOf(postBlockerAction({ blockers: cards }));

      expect(target).toBe('/network');
      expect(await readStoredBlockers(ctx, company.id)).toHaveLength(2);
      // The pages that list the company's open blockers are marked as changed, so none of them
      // is shown as it was: the network page, the dashboard and the monthly form.
      expect(vi.mocked(revalidatePath).mock.calls).toEqual([
        ['/network'],
        ['/dashboard'],
        ['/monthly-update'],
      ]);
    });

    it('returns a refusal to the open page, with no card saved and no redirect', async () => {
      const { founder } = await signInNewFounder();
      for (let posted = 0; posted < 4; posted += 1) await postBlocker(ctx, founder);
      const before = await countRows(ctx);

      const result = await postBlockerAction({ blockers: [cardInput()] });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_cap_reached' },
      });
      expect(await countRows(ctx)).toEqual(before);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses nobody signed in and a founder off the pilot list', async () => {
      const signedOut = await postBlockerAction({ blockers: [cardInput()] });
      ctx.connections.session.signIn(founderOffThePilot.id);
      const offThePilot = await postBlockerAction({ blockers: [cardInput()] });

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(offThePilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
    });
  });

  describe('setBlockerStatusAction', () => {
    it('saves the tap and renders the blocker’s own page again', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);

      const stuck = await setBlockerStatusAction(stillStuck(blockerId));
      const closed = await setBlockerStatusAction(solved(blockerId));

      expect(stuck).toEqual({ ok: true, value: { changed: true, status: 'open' } });
      expect(closed).toEqual({ ok: true, value: { changed: true, status: 'solved' } });
      expect(revalidatePath).toHaveBeenCalledWith(`/network/blockers/${blockerId}`);
    });

    it('marks every page that lists the company’s open blockers as changed after "Still stuck", and not the Past blockers list', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);

      await setBlockerStatusAction(stillStuck(blockerId));

      expect(vi.mocked(revalidatePath).mock.calls.map(([path]) => path)).toEqual([
        `/network/blockers/${blockerId}`,
        '/network',
        '/dashboard',
        '/monthly-update',
      ]);
    });

    it('marks the Past blockers list as changed too after a final status, which puts the blocker on it', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);

      await setBlockerStatusAction(solved(blockerId));

      expect(vi.mocked(revalidatePath).mock.calls.map(([path]) => path)).toEqual([
        `/network/blockers/${blockerId}`,
        '/network',
        '/dashboard',
        '/monthly-update',
        '/network/past',
      ]);
    });

    it('gives another company’s founder "not found" and changes nothing', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder, { sharingChoice: 'with_name' });
      await signInNewFounder();
      const before = await countRows(ctx);

      const result = await setBlockerStatusAction(solved(blockerId));

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
      expect(await countRows(ctx)).toEqual(before);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses nobody signed in, staff and the off switch', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);
      ctx.connections.session.signOut();

      const signedOut = await setBlockerStatusAction(solved(blockerId));
      ctx.connections.session.signIn(staff.id);
      const asStaff = await setBlockerStatusAction(solved(blockerId));
      offCtx.connections.session.signIn(founder.id);
      contexts.current = offCtx;
      const switchedOff = await setBlockerStatusAction(solved(blockerId));

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(switchedOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
    });
  });

  describe('takeDownBlockerAction (B18)', () => {
    it('removes the blocker, marks the pages that showed it as changed, and moves to the network page', async () => {
      const { company, founder } = await signInNewFounder();
      const kept = await postBlocker(ctx, founder);
      const { blockerId } = await postBlocker(ctx, founder);

      const target = await redirectTargetOf(takeDownBlockerAction({ blockerId }));

      expect(target).toBe('/network');
      expect((await readStoredBlockers(ctx, company.id)).map((blocker) => blocker.id)).toEqual([
        kept.blockerId,
      ]);
      expect(vi.mocked(revalidatePath).mock.calls.map(([path]) => path)).toEqual([
        '/network',
        '/dashboard',
        '/monthly-update',
        `/network/blockers/${blockerId}`,
      ]);
    });

    it('is safe to press twice: the second press finds nothing and ends on the same page', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);
      await redirectTargetOf(takeDownBlockerAction({ blockerId }));
      const before = await countRows(ctx);

      const target = await redirectTargetOf(takeDownBlockerAction({ blockerId }));

      expect(target).toBe('/network');
      expect(await countRows(ctx)).toEqual(before);
    });

    it('keeps the founder on the page, with nothing removed, when the blocker is already closed', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);
      await setBlockerStatusAction(solved(blockerId));
      vi.mocked(revalidatePath).mockClear();
      const before = await countRows(ctx);

      const result = await takeDownBlockerAction({ blockerId });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_already_closed' },
      });
      expect(await countRows(ctx)).toEqual(before);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses an argument that is not a blocker’s id, and anything sent beside it changes nothing', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);
      const before = await countRows(ctx);

      for (const wrong of [{}, { blockerId: 'not-an-id' }, { blockerId: null }, 'a string']) {
        expect(await takeDownBlockerAction(wrong)).toMatchObject({
          ok: false,
          error: { code: 'invalid_input' },
        });
      }
      expect(await countRows(ctx)).toEqual(before);
      expect((await readStoredBlockers(ctx, founder.companyId ?? '')).map((b) => b.id)).toEqual([
        blockerId,
      ]);
    });

    it('refuses nobody signed in, staff, a founder off the pilot list and the off switch', async () => {
      const { founder } = await signInNewFounder();
      const { blockerId } = await postBlocker(ctx, founder);
      const before = await countRows(ctx);
      ctx.connections.session.signOut();

      const signedOut = await takeDownBlockerAction({ blockerId });
      ctx.connections.session.signIn(staff.id);
      const asStaff = await takeDownBlockerAction({ blockerId });
      ctx.connections.session.signIn(founderOffThePilot.id);
      const offThePilot = await takeDownBlockerAction({ blockerId });
      offCtx.connections.session.signIn(founder.id);
      contexts.current = offCtx;
      const switchedOff = await takeDownBlockerAction({ blockerId });

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      // Staff take a blocker down from their own screens, never through the founder's action.
      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(offThePilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
      expect(switchedOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await countRows(ctx)).toEqual(before);
    });
  });
});
