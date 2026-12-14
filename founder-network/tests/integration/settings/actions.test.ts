/**
 * The settings feature's three Server Actions, end to end without Next.js: who is let through,
 * what a bad argument comes back as, and that the Settings page is rendered again after a save
 * and only after a save (CONTRACTS, section 0, rule 6).
 *
 * A Server Action is a public endpoint (spec 08 S11), so each of these has to hold for a direct
 * call with any argument, whatever the page showed. The real `action()` path runs here: only its
 * source of the context is swapped for the test context, and `revalidatePath` (which needs a
 * running Next.js) is recorded instead of run.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import {
  setDigestSwitchAction,
  setDirectoryListingAction,
  updateContactDetailsAction,
} from '@/features/settings/actions';

import { createTestContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  type TestPerson,
} from '../../support/factories';

import { defaultSettingsRow, readStoredSettings } from './settings-rows';

const harness = vi.hoisted(() => ({
  /** The context the actions run on. Set per test: the usual one, or one with the network off. */
  ctx: undefined as TestContext | undefined,
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: harness.revalidatePath }));

vi.mock('@/app-context/action', async (importOriginal) => {
  const original = await importOriginal<typeof ActionModule>();
  return {
    ...original,
    action: original.createActionBuilder(() => {
      if (harness.ctx === undefined) throw new Error('The test did not set a context.');
      return Promise.resolve(harness.ctx);
    }),
  };
});

vi.mock('@/features/board', () => ({
  listMyBeenThere: () => Promise.resolve([]),
  MyBeenThereList: () => null,
}));

describe("the settings feature's Server Actions", () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let founderOffThePilot: TestPerson;
  let coach: TestPerson;

  /** A founder nobody has used yet, signed in. */
  async function signInNewFounder(): Promise<TestPerson> {
    const { founder } = await insertCompanyWithFounder(ctx);
    ctx.connections.session.signIn(founder.id);
    return founder;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    const company = await insertCompany(ctx);
    founderOffThePilot = await insertFounder(ctx, company, { onPilotList: false });
    coach = await insertCoach(ctx);
  });

  beforeEach(() => {
    harness.ctx = ctx;
    harness.revalidatePath.mockReset();
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('who may call them', () => {
    const calls = [
      ['the switch action', () => setDigestSwitchAction({ name: 'digest', isOn: false })],
      ['the contact details action', () => updateContactDetailsAction({ bookingUrl: '' })],
      ['the directory action', () => setDirectoryListingAction({ isListed: true })],
    ] as const;

    it.each(calls)('%s refuses a caller who is not signed in', async (_name, call) => {
      const result = await call();

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(harness.revalidatePath).not.toHaveBeenCalled();
    });

    it.each(calls)('%s refuses a founder who is not on the pilot list', async (_name, call) => {
      ctx.connections.session.signIn(founderOffThePilot.id);

      const result = await call();

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_not_enabled' },
      });
      expect(await readStoredSettings(ctx, founderOffThePilot.id)).toBeNull();
    });

    it.each(calls)('%s refuses a coach', async (_name, call) => {
      ctx.connections.session.signIn(coach.id);

      const result = await call();

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'founders_only' },
      });
      expect(await readStoredSettings(ctx, coach.id)).toBeNull();
    });

    it.each(calls)('%s refuses everyone while the off switch is set (I3)', async (_name, call) => {
      const { founder } = await insertCompanyWithFounder(ctx);
      harness.ctx = offCtx;
      offCtx.connections.session.signIn(founder.id);

      const result = await call();

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_off' },
      });
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();
    });
  });

  describe('the switch action', () => {
    it('saves one switch in one call and has the Settings page rendered again', async () => {
      const founder = await signInNewFounder();

      const result = await setDigestSwitchAction({ name: 'asks_part', isOn: false });

      expect(result).toEqual({
        ok: true,
        value: {
          isDigestOn: true,
          isRepliesPartOn: true,
          isAsksPartOn: false,
          isThanksPartOn: true,
          isStatusPartOn: true,
        },
      });
      expect((await readStoredSettings(ctx, founder.id))?.is_asks_part_on).toBe(false);
      expect(harness.revalidatePath).toHaveBeenCalledExactlyOnceWith('/settings');
    });

    it.each([
      ['a switch that does not exist', { name: 'everything', isOn: false }],
      ['a column name instead of a switch name', { name: 'is_digest_on', isOn: false }],
      ['a position that is not on or off', { name: 'digest', isOn: 'off' }],
      ['no argument at all', undefined],
    ])('refuses %s and saves nothing', async (_case, argument) => {
      const founder = await signInNewFounder();

      const result = await setDigestSwitchAction(argument);

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();
      expect(harness.revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe('the contact details action', () => {
    it('saves the form as the browser sends it: four strings, an empty one for "none"', async () => {
      const founder = await signInNewFounder();

      const result = await updateContactDetailsAction({
        email: founder.email,
        slackMemberId: 'U1H63D8SZ',
        bookingUrl: '',
        videoUrl: 'https://video.example/mei',
      });

      expect(result).toEqual({
        ok: true,
        value: {
          email: founder.email,
          slackMemberId: 'U1H63D8SZ',
          bookingUrl: null,
          videoUrl: 'https://video.example/mei',
        },
      });
      expect(harness.revalidatePath).toHaveBeenCalledExactlyOnceWith('/settings');
    });

    it('answers a bad link with the reason and the message for that field, and saves nothing', async () => {
      const founder = await signInNewFounder();

      const result = await updateContactDetailsAction({
        email: founder.email,
        slackMemberId: 'U1H63D8SZ',
        bookingUrl: 'cal.example/mei',
        videoUrl: '',
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'booking_url_invalid' },
      });
      expect(result.ok ? '' : result.error.message).toMatch(/booking link/i);
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();
      expect(harness.revalidatePath).not.toHaveBeenCalled();
    });

    it('answers a link that is only too long with the message for that field', async () => {
      await signInNewFounder();

      const result = await updateContactDetailsAction({
        videoUrl: `https://video.example/${'m'.repeat(600)}`,
      });

      expect(result).toMatchObject({ ok: false, error: { reason: 'video_url_invalid' } });
    });

    it.each([
      ['a field that is not text', { bookingUrl: 42 }],
      ['an endless string', { videoUrl: `https://video.example/${'m'.repeat(5000)}` }],
      ['no argument at all', undefined],
    ])('refuses %s at the door and saves nothing', async (_case, argument) => {
      const founder = await signInNewFounder();

      const result = await updateContactDetailsAction(argument);

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();
      expect(harness.revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe('the directory action', () => {
    it('lists the founder in one call and has the Settings page rendered again', async () => {
      const founder = await signInNewFounder();

      const result = await setDirectoryListingAction({ isListed: true });

      expect(result).toEqual({ ok: true, value: true });
      expect(await readStoredSettings(ctx, founder.id)).toEqual({
        ...defaultSettingsRow(founder.email),
        directory_choice: 'listed',
      });
      expect(harness.revalidatePath).toHaveBeenCalledExactlyOnceWith('/settings');
    });

    it('takes a founder on the consent list off the directory in one call (F6; L4)', async () => {
      const { founder } = await insertCompanyWithFounder(ctx, { saidYesToDirectory: true });
      ctx.connections.session.signIn(founder.id);

      const result = await setDirectoryListingAction({ isListed: false });

      expect(result).toEqual({ ok: true, value: false });
      expect((await readStoredSettings(ctx, founder.id))?.directory_choice).toBe('hidden');
      expect(harness.revalidatePath).toHaveBeenCalledExactlyOnceWith('/settings');
    });

    it.each([
      ['the word the database keeps for "no choice yet"', { choice: 'none' }],
      ['a choice by its database word', { isListed: 'hidden' }],
    ])('cannot be made to save %s', async (_case, argument) => {
      const founder = await signInNewFounder();

      const result = await setDirectoryListingAction(argument);

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();
    });

    it('refuses an argument that is not on or off and saves nothing', async () => {
      const founder = await signInNewFounder();

      const result = await setDirectoryListingAction({ isListed: 'yes' });

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();
      expect(harness.revalidatePath).not.toHaveBeenCalled();
    });
  });

  it("acts on the signed-in person's row only: an id in the argument is not looked at", async () => {
    const { founder: someoneElse } = await insertCompanyWithFounder(ctx);
    const founder = await signInNewFounder();

    await setDigestSwitchAction({ name: 'digest', isOn: false, personId: someoneElse.id });
    await setDirectoryListingAction({ isListed: true, personId: someoneElse.id });
    await updateContactDetailsAction({ slackMemberId: 'U1H63D8SZ', personId: someoneElse.id });

    expect(await readStoredSettings(ctx, someoneElse.id)).toBeNull();
    expect(await readStoredSettings(ctx, founder.id)).toEqual({
      ...defaultSettingsRow(founder.email),
      is_digest_on: false,
      slack_member_id: 'U1H63D8SZ',
      directory_choice: 'listed',
    });
  });
});
