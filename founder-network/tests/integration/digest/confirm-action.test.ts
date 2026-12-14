/**
 * The "Confirm" button of a no-login Confirm page, end to end without Next.js: the plain form's
 * Server Action, with nobody signed in (F8; spec 01 E-8, E-9; spec 07 A1.3, A1.6, A1.9;
 * ASSUMPTIONS H3, I4; CONTRACTS, positions 14 and 16).
 *
 * A Server Action is a public endpoint (spec 08 S11), so each of these has to hold for a direct
 * post with any two fields. The real `action()` path runs here: only its source of the context
 * is swapped for the test context, and `redirect` (which needs a running Next.js) is recorded
 * instead of run. The features that own the answers are the stand-ins of `./digest-fixtures`
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3).
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import { getEmailConfirmPage, type EmailLinkInput, type EmailLinkPayload } from '@/features/digest';
import { confirmEmailLinkFromForm } from '@/features/digest/actions';
import { CONFIRM_FORM_FIELDS } from '@/features/digest/confirm-form';
import { addDays } from '@/lib/clock';
import type * as NavigationModule from 'next/navigation';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';

import {
  addAsk,
  addDidYouTalkDue,
  addOwnBlocker,
  addSharedBlocker,
  fakeNetwork,
  resetFakeNetwork,
  writesAskedOfOtherFeatures,
} from './digest-fixtures';

const harness = vi.hoisted(() => ({
  /** The context the actions run on. Set per test: the usual one, or one with the network off. */
  ctx: undefined as TestContext | undefined,
  /** Every address the action sent the browser to, oldest first. */
  redirects: [] as string[],
}));

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof NavigationModule>()),
  redirect: (url: string): void => void harness.redirects.push(url),
}));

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

vi.mock('@/features/matching', async () => (await import('./digest-fixtures')).matchingModule());
vi.mock('@/features/help', async () => (await import('./digest-fixtures')).helpModule());
vi.mock('@/features/blockers', async () => (await import('./digest-fixtures')).blockersModule());
vi.mock('@/features/board', async () => (await import('./digest-fixtures')).boardModule());
vi.mock('@/features/settings', async () => (await import('./digest-fixtures')).settingsModule());

const SENT_AT = new Date(TEST_NOW);
const NOT_SAVED = '?notSaved=1';

describe('the Confirm button of a no-login link', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let personId: string;

  /** A link as the weekly job makes it: signed at `SENT_AT`, for the given number of days. */
  function linkFor(payload: EmailLinkPayload, validDays = 14): EmailLinkInput {
    return {
      action: payload.action,
      token: ctx.linkSigner.sign(payload, addDays(SENT_AT, validDays)),
    };
  }

  function stopLink(): EmailLinkInput {
    return linkFor({ purpose: 'email_link', action: 'stop', personId }, 90);
  }

  /** A "Not this time" link on an unanswered ask of this person. Returns the ask's id too. */
  function notThisTimeLink(): EmailLinkInput & { askId: string } {
    const askId = addAsk(personId, addSharedBlocker());
    return {
      askId,
      ...linkFor({ purpose: 'email_link', action: 'not_this_time', personId, askId }),
    };
  }

  /** A "Yes, it helped" link on a due question of this person. Returns the offer's id too. */
  function didYouTalkLink(): EmailLinkInput & { offerId: string } {
    const offerId = addDidYouTalkDue({
      blockerId: addOwnBlocker(personId),
      askerId: personId,
      helperId: randomUUID(),
      helperFirstName: 'Mei',
      bookingTappedAt: SENT_AT,
    });
    return {
      offerId,
      ...linkFor({
        purpose: 'email_link',
        action: 'did_you_talk',
        personId,
        offerId,
        answer: 'yes_it_helped',
      }),
    };
  }

  /** Presses "Confirm": posts the form's two hidden fields, as a browser with no script does. */
  async function pressConfirm(link: EmailLinkInput): Promise<string> {
    const formData = new FormData();
    formData.set(CONFIRM_FORM_FIELDS.action, link.action);
    formData.set(CONFIRM_FORM_FIELDS.token, link.token);
    await confirmEmailLinkFromForm(formData);
    const [redirectedTo, ...more] = harness.redirects.splice(0);
    if (redirectedTo === undefined || more.length > 0) {
      throw new Error('Expected the action to send the browser to exactly one address.');
    }
    return redirectedTo;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
  });

  beforeEach(() => {
    resetFakeNetwork();
    harness.ctx = ctx;
    harness.redirects.length = 0;
    ctx.clock.set(SENT_AT);
    offCtx.clock.set(SENT_AT);
    // Nobody is signed in on a Confirm page: the signed code is the only proof of who is asking.
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    personId = randomUUID();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('"Stop these emails"', () => {
    it('works without a session, and only through Confirm', async () => {
      const link = stopLink();

      // Tap one: the link is opened, as a mail scanner would. Nothing is recorded.
      const opened = await getEmailConfirmPage(ctx, link);
      expect(opened).toEqual({ kind: 'ready', prompt: { action: 'stop' } });
      expect(writesAskedOfOtherFeatures()).toBe(0);

      // Tap two: Confirm. The email is stopped for the founder the code names.
      const redirectedTo = await pressConfirm(link);

      expect(fakeNetwork.calls.stopDigest).toEqual([personId]);
      expect(redirectedTo).toBe(`/email/stop/${link.token}`);
      expect(await getEmailConfirmPage(ctx, link)).toMatchObject({ kind: 'done' });
    });

    it('keeps working while the off switch is set', async () => {
      harness.ctx = offCtx;
      const link = stopLink();

      const redirectedTo = await pressConfirm(link);

      expect(fakeNetwork.calls.stopDigest).toEqual([personId]);
      expect(redirectedTo).toBe(`/email/stop/${link.token}`);
    });

    it('is harmless when pressed twice', async () => {
      const link = stopLink();

      const first = await pressConfirm(link);
      const second = await pressConfirm(link);

      expect(second).toBe(first);
      expect(fakeNetwork.switches.get(personId)?.isDigestOn).toBe(false);
    });

    it('stops nothing 90 days after the email was sent', async () => {
      const link = stopLink();
      ctx.clock.set(addDays(SENT_AT, 90));

      const redirectedTo = await pressConfirm(link);

      expect(redirectedTo).toBe(`/email/stop/${link.token}${NOT_SAVED}`);
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });
  });

  describe('the two answers', () => {
    it('records "Not this time" for the helper and the ask the code names', async () => {
      const link = notThisTimeLink();

      const redirectedTo = await pressConfirm(link);

      expect(fakeNetwork.calls.answerAskFromLink).toEqual([
        { askId: link.askId, helperId: personId },
      ]);
      expect(redirectedTo).toBe(`/email/not_this_time/${link.token}`);
    });

    it('records the one answer a "Did you and … talk?" link stands for', async () => {
      const link = didYouTalkLink();

      const redirectedTo = await pressConfirm(link);

      expect(fakeNetwork.calls.answerDidYouTalkFromLink).toEqual([
        { offerId: link.offerId, askerId: personId, answer: 'yes_it_helped' },
      ]);
      expect(redirectedTo).toBe(`/email/did_you_talk/${link.token}`);
    });

    it('are refused while the off switch is set, and record nothing', async () => {
      harness.ctx = offCtx;

      for (const link of [notThisTimeLink(), didYouTalkLink()]) {
        const redirectedTo = await pressConfirm(link);

        expect(redirectedTo).toBe(`/email/${link.action}/${link.token}${NOT_SAVED}`);
      }
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('record nothing 14 days after the email was sent', async () => {
      const link = notThisTimeLink();
      ctx.clock.set(addDays(SENT_AT, 14));

      const redirectedTo = await pressConfirm(link);

      expect(redirectedTo).toBe(`/email/not_this_time/${link.token}${NOT_SAVED}`);
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });
  });

  describe('a post that is not what the page sent', () => {
    it('records nothing for a code that was tampered with', async () => {
      for (const link of [stopLink(), notThisTimeLink()]) {
        const position = Math.floor(link.token.length / 2);
        const swapped = link.token[position] === 'A' ? 'B' : 'A';
        const token = `${link.token.slice(0, position)}${swapped}${link.token.slice(position + 1)}`;

        const redirectedTo = await pressConfirm({ action: link.action, token });

        expect(redirectedTo.endsWith(NOT_SAVED)).toBe(true);
      }
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('lets no answer in by the door the off switch does not guard', async () => {
      harness.ctx = offCtx;
      const answerLink = notThisTimeLink();

      // The answer's genuine code, posted under the word "stop" to reach the unguarded action.
      const redirectedTo = await pressConfirm({ action: 'stop', token: answerLink.token });

      expect(redirectedTo.endsWith(NOT_SAVED)).toBe(true);
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('does not stop the email for a stop code posted under the word of an answer', async () => {
      const link = stopLink();

      const redirectedTo = await pressConfirm({ action: 'not_this_time', token: link.token });

      expect(redirectedTo.endsWith(NOT_SAVED)).toBe(true);
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('records nothing for a form with no fields, and still returns to a page of ours', async () => {
      await confirmEmailLinkFromForm(new FormData());

      expect(harness.redirects).toEqual([`/email/-/-${NOT_SAVED}`]);
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('never sends the browser to another site, whatever the two fields hold', async () => {
      const redirectedTo = await pressConfirm({
        action: '//elsewhere.example',
        token: 'https://elsewhere.example/..',
      });

      const resolved = new URL(redirectedTo, ctx.config.appBaseUrl);
      expect(resolved.origin).toBe(new URL(ctx.config.appBaseUrl).origin);
      expect(resolved.pathname.startsWith('/email/')).toBe(true);
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });
  });
});
