/**
 * The help feature's six Server Actions, end to end without Next.js: who is let through, what a
 * wrong argument comes back as, and which pages are rendered again after a save (spec 08 S9,
 * S11, P11; ASSUMPTIONS G1, G9, G15, I3).
 *
 * A Server Action can be reached by a direct POST, so every check here has to hold whatever the
 * page showed. The app's `action()` is rebuilt over the test context, and `revalidatePath` is
 * recorded instead of run (there is no Next.js request to revalidate). The settings and matching
 * features are plain data (CONTRACTS section 0, rule 3).
 */

import { randomUUID } from 'node:crypto';

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import { answerAsk } from '@/features/matching';
import {
  answerDidYouTalkAction,
  markReplyHelpedAction,
  offerCallAction,
  recordBookingTapAction,
  sendReplyAction,
  tapTalkMoreAction,
} from '@/features/help/actions';
import type { OfferCallInput, SendReplyInput } from '@/features/help/types';
import { ok } from '@/lib/result';

import { createTestContext, type TestContext } from '../../support/context';
import {
  insertFounder,
  insertStartingTopics,
  offerCall,
  sendReply,
  type TestPerson,
} from '../../support/factories';

import { buildHelpScene, countHelpRows, storedReplyText, type HelpScene } from './help-fixtures';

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

vi.mock('@/features/settings', () => ({
  getMyContactDetails: vi.fn(),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

const SECRET_REPLY = 'Zebrafinch-reply: we got procurement moving with a one-page summary.';
const OWN_BLOCKER_PAGE = '/(os)/network/blockers/[blockerId]';

describe('the help feature’s Server Actions', () => {
  let ctx: TestContext;
  let offCtx: TestContext;

  function signIn(person: TestPerson): void {
    ctx.connections.session.signIn(person.id);
  }

  function replyInput(scene: HelpScene): SendReplyInput {
    return {
      replyId: randomUUID(),
      blockerId: scene.blockerId,
      text: SECRET_REPLY,
      contact: null,
      share: { email: true, slackMemberId: true },
    };
  }

  function offerInput(scene: HelpScene): OfferCallInput {
    return {
      offerId: randomUUID(),
      blockerId: scene.blockerId,
      bookingUrl: 'https://book.example/mei',
      times: [],
      contact: null,
      share: { email: true, slackMemberId: true },
    };
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(revalidatePath).mockClear();
    vi.mocked(answerAsk)
      .mockReset()
      .mockResolvedValue(ok({ hadAsk: false, answer: 'none' }));
  });

  afterAll(() => ctx.db.close());

  describe('sendReplyAction and offerCallAction', () => {
    it("saves the reply for a founder of another company and renders the helper's page again", async () => {
      const scene = await buildHelpScene(ctx);
      const input = replyInput(scene);
      signIn(scene.helper);

      const result = await sendReplyAction(input);

      expect(result).toEqual({ ok: true, value: { id: input.replyId, wasNew: true } });
      expect(await storedReplyText(ctx, input.replyId)).toBe(SECRET_REPLY);
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(`/network/board/${scene.blockerId}`);
    });

    it('saves one reply when the same press arrives twice', async () => {
      const scene = await buildHelpScene(ctx);
      const input = replyInput(scene);
      signIn(scene.helper);

      await sendReplyAction(input);
      const second = await sendReplyAction(input);

      expect(second).toEqual({ ok: true, value: { id: input.replyId, wasNew: false } });
      expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(1);
    });

    it("saves the call offer and renders the helper's page again", async () => {
      const scene = await buildHelpScene(ctx);
      const input = offerInput(scene);
      signIn(scene.helper);

      const result = await offerCallAction(input);

      expect(result).toEqual({ ok: true, value: { id: input.offerId, wasNew: true } });
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith(`/network/board/${scene.blockerId}`);
    });

    it('refuses a picked time that has passed with its own reason and sentence, and saves nothing', async () => {
      const scene = await buildHelpScene(ctx);
      signIn(scene.helper);

      const result = await offerCallAction({
        ...offerInput(scene),
        times: [{ kind: 'date', date: '2026-11-19', from: '10:00', to: '11:00' }],
      });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'invalid_input',
          reason: 'call_time_date_past',
          message: 'One of the dates has passed. Pick today or a later date.',
        },
      });
      expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(0);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a call from nobody signed in, from staff, from a founder off the pilot list, and while the off switch is set', async () => {
      const scene = await buildHelpScene(ctx);
      const offPilot = await insertFounder(ctx, scene.helperCompany, { onPilotList: false });

      const signedOut = await sendReplyAction(replyInput(scene));
      signIn(scene.staff);
      const asStaff = await offerCallAction(offerInput(scene));
      signIn(offPilot);
      const asOffPilot = await sendReplyAction(replyInput(scene));
      contexts.current = offCtx;
      offCtx.connections.session.signIn(scene.helper.id);
      const whileOff = await sendReplyAction(replyInput(scene));

      expect(signedOut).toMatchObject({ ok: false, error: { reason: 'not_signed_in' } });
      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(asOffPilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
      expect(whileOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(0);
      expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(0);
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses an argument of the wrong shape without saving, and without repeating the words', async () => {
      const scene = await buildHelpScene(ctx);
      signIn(scene.helper);

      const result = await sendReplyAction({ ...replyInput(scene), replyId: 'not-an-id' });

      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(JSON.stringify(result)).not.toContain('Zebrafinch');
      expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(0);
    });

    it("refuses help on the founder's own company's blocker, with a sentence that carries no word of the reply", async () => {
      const scene = await buildHelpScene(ctx);
      signIn(scene.coFounder);

      const result = await sendReplyAction(replyInput(scene));

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'cannot_help_own_company' },
      });
      expect(JSON.stringify(result)).not.toContain('Zebrafinch');
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("the asker's taps", () => {
    it('records "This helped" and "Talk more" for the founder who posted the blocker, and renders their blocker page again', async () => {
      const scene = await buildHelpScene(ctx);
      const replyId = await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
      signIn(scene.asker);

      const helped = await markReplyHelpedAction({ replyId });
      const talkMore = await tapTalkMoreAction({ replyId });

      expect(helped).toEqual({ ok: true, value: { tappedAt: ctx.clock.now() } });
      expect(talkMore).toMatchObject({
        ok: true,
        value: { emailAddress: scene.helper.email, slackUrl: null },
      });
      expect(revalidatePath).toHaveBeenCalledTimes(2);
      expect(revalidatePath).toHaveBeenCalledWith(OWN_BLOCKER_PAGE, 'page');
    });

    it.each(['coFounder', 'helper', 'bystander'] as const)(
      'refuses the taps on a reply from %s, and hands back no contact details',
      async (who) => {
        const scene = await buildHelpScene(ctx);
        const replyId = await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
        signIn(scene[who]);

        const helped = await markReplyHelpedAction({ replyId });
        const talkMore = await tapTalkMoreAction({ replyId });

        for (const result of [helped, talkMore]) {
          expect(result).toMatchObject({
            ok: false,
            error: { code: 'not_found', reason: 'reply_not_found' },
          });
        }
        expect(JSON.stringify(talkMore)).not.toContain(scene.helper.email);
        expect(revalidatePath).not.toHaveBeenCalled();
      },
    );

    it('records a booking tap, then an answer to "Did you and … talk?", and renders the blocker page and the dashboard again', async () => {
      const scene = await buildHelpScene(ctx);
      const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
      signIn(scene.asker);

      const tapped = await recordBookingTapAction({ offerId });
      const answered = await answerDidYouTalkAction({ offerId, answer: 'yes_it_helped' });

      expect(tapped).toEqual({ ok: true, value: { tappedAt: ctx.clock.now() } });
      expect(answered).toEqual({ ok: true, value: 'yes_it_helped' });
      expect(revalidatePath).toHaveBeenCalledWith(OWN_BLOCKER_PAGE, 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/dashboard');
    });

    it('refuses an answer before any booking tap, and an answer that is not one of the four', async () => {
      const scene = await buildHelpScene(ctx);
      const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
      signIn(scene.asker);

      const tooEarly = await answerDidYouTalkAction({ offerId, answer: 'yes' });
      const unknown = await answerDidYouTalkAction({
        offerId,
        // A direct POST can carry anything: the cast stands in for it.
        answer: 'maybe' as 'yes',
      });

      expect(tooEarly).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'booking_tap_needed' },
      });
      expect(unknown).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a booking tap from a co-founder of the asker', async () => {
      const scene = await buildHelpScene(ctx);
      const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
      signIn(scene.coFounder);

      const tapped = await recordBookingTapAction({ offerId });

      expect(tapped).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'call_offer_not_found' },
      });
    });
  });
});
