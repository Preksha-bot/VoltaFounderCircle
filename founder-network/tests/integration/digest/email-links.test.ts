/**
 * The three no-login links of the weekly email, at the service: what a Confirm page shows, that
 * opening one changes nothing, what "Confirm" records, and what a code that was changed, left
 * too long or made for something else is taken for (F8; spec 01 E-8, E-9; spec 07 A1.3, A1.7,
 * A1.9, A1.10, D1; ASSUMPTIONS H2 to H4).
 *
 * The features that own the answers are replaced by the stand-ins of `./digest-fixtures`
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3), which record every call that would
 * change something.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  confirmEmailLink,
  getEmailConfirmPage,
  type EmailLinkInput,
  type EmailLinkPayload,
} from '@/features/digest';
import { addDays } from '@/lib/clock';
import { appError } from '@/lib/errors';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';

import {
  addAsk,
  addDidYouTalkDue,
  addOwnBlocker,
  addSharedBlocker,
  ALL_SWITCHES_ON,
  fakeNetwork,
  resetFakeNetwork,
  writesAskedOfOtherFeatures,
} from './digest-fixtures';

vi.mock('@/features/matching', async () => (await import('./digest-fixtures')).matchingModule());
vi.mock('@/features/help', async () => (await import('./digest-fixtures')).helpModule());
vi.mock('@/features/blockers', async () => (await import('./digest-fixtures')).blockersModule());
vi.mock('@/features/board', async () => (await import('./digest-fixtures')).boardModule());
vi.mock('@/features/settings', async () => (await import('./digest-fixtures')).settingsModule());

const SENT_AT = new Date(TEST_NOW);
const HEADLINE = 'Enterprise buyer has gone quiet after a pilot';

describe('the no-login links of the weekly email', () => {
  let ctx: TestContext;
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

  function notThisTimeLink(askId: string): EmailLinkInput {
    return linkFor({ purpose: 'email_link', action: 'not_this_time', personId, askId });
  }

  /** An unanswered ask of this person about a blocker shared without a name. */
  function unansweredAsk(): string {
    return addAsk(personId, addSharedBlocker({ headline: HEADLINE }));
  }

  /** A due "Did you and Mei talk?" question of this person. */
  function dueQuestion(
    options: { currentAnswer?: 'not_yet' | 'yes'; canStillAnswer?: boolean } = {},
  ): string {
    return addDidYouTalkDue({
      blockerId: addOwnBlocker(personId),
      askerId: personId,
      helperId: randomUUID(),
      helperFirstName: 'Mei',
      bookingTappedAt: SENT_AT,
      ...options,
    });
  }

  function didYouTalkLink(offerId: string, answer: 'yes_it_helped' | 'not_yet'): EmailLinkInput {
    return linkFor({ purpose: 'email_link', action: 'did_you_talk', personId, offerId, answer });
  }

  /** Changes one character in the middle of the token's signed body. */
  function tampered(link: EmailLinkInput): EmailLinkInput {
    const position = Math.floor(link.token.length / 2);
    const swapped = link.token[position] === 'A' ? 'B' : 'A';
    return {
      ...link,
      token: `${link.token.slice(0, position)}${swapped}${link.token.slice(position + 1)}`,
    };
  }

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(() => {
    resetFakeNetwork();
    ctx.clock.set(SENT_AT);
    personId = randomUUID();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('opening a link', () => {
    it('changes nothing, for any of the three links, however often it is opened', async () => {
      const links = [
        stopLink(),
        notThisTimeLink(unansweredAsk()),
        didYouTalkLink(dueQuestion(), 'yes_it_helped'),
      ];

      for (const link of [...links, ...links]) {
        expect(await getEmailConfirmPage(ctx, link)).toMatchObject({ kind: 'ready' });
      }

      expect(writesAskedOfOtherFeatures()).toBe(0);
      expect(fakeNetwork.switches.size).toBe(0);
    });

    it('shows "Stop these emails" with nothing about the person', async () => {
      const view = await getEmailConfirmPage(ctx, stopLink());

      expect(view).toEqual({ kind: 'ready', prompt: { action: 'stop' } });
    });

    it('shows "Not this time" with the headline the email already showed, and never who asked', async () => {
      const askId = addAsk(
        personId,
        addSharedBlocker({
          headline: HEADLINE,
          namedAuthor: { fullName: 'Sam Oduya', companyName: 'Brightwater AI' },
        }),
      );

      const view = await getEmailConfirmPage(ctx, notThisTimeLink(askId));

      expect(view).toEqual({
        kind: 'ready',
        prompt: { action: 'not_this_time', headline: HEADLINE },
      });
      expect(JSON.stringify(view)).not.toContain('Sam');
      expect(JSON.stringify(view)).not.toContain('Brightwater');
    });

    it('shows "Did you and … talk?" with the choice this link stands for and the answer on record', async () => {
      const offerId = dueQuestion({ currentAnswer: 'not_yet' });

      const view = await getEmailConfirmPage(ctx, didYouTalkLink(offerId, 'yes_it_helped'));

      expect(view).toEqual({
        kind: 'ready',
        prompt: {
          action: 'did_you_talk',
          helperFirstName: 'Mei',
          answer: 'yes_it_helped',
          currentAnswer: 'not_yet',
        },
      });
    });
  });

  describe('pressing Confirm', () => {
    it('stops the weekly email of the founder the link was made for, and the page then says so', async () => {
      const link = stopLink();

      const result = await confirmEmailLink(ctx, link);

      expect(result).toEqual({ ok: true, value: { action: 'stop' } });
      expect(fakeNetwork.calls.stopDigest).toEqual([personId]);
      expect(await getEmailConfirmPage(ctx, link)).toEqual({
        kind: 'done',
        prompt: { action: 'stop' },
      });
    });

    it('records "Not this time" for that helper and that ask, and the page then says so', async () => {
      const askId = unansweredAsk();
      const link = notThisTimeLink(askId);

      const result = await confirmEmailLink(ctx, link);

      expect(result).toEqual({ ok: true, value: { action: 'not_this_time' } });
      expect(fakeNetwork.calls.answerAskFromLink).toEqual([{ askId, helperId: personId }]);
      expect(await getEmailConfirmPage(ctx, link)).toEqual({
        kind: 'done',
        prompt: { action: 'not_this_time', headline: HEADLINE },
      });
    });

    it('records the one answer a "Did you and … talk?" link stands for', async () => {
      const offerId = dueQuestion();
      const link = didYouTalkLink(offerId, 'yes_it_helped');

      const result = await confirmEmailLink(ctx, link);

      expect(result).toEqual({ ok: true, value: { action: 'did_you_talk' } });
      expect(fakeNetwork.calls.answerDidYouTalkFromLink).toEqual([
        { offerId, askerId: personId, answer: 'yes_it_helped' },
      ]);
      expect(await getEmailConfirmPage(ctx, link)).toMatchObject({
        kind: 'done',
        prompt: { answer: 'yes_it_helped', currentAnswer: 'yes_it_helped' },
      });
    });

    it('lets a later link replace an earlier answer', async () => {
      const offerId = dueQuestion();
      await confirmEmailLink(ctx, didYouTalkLink(offerId, 'not_yet'));

      const laterLink = didYouTalkLink(offerId, 'yes_it_helped');
      expect(await getEmailConfirmPage(ctx, laterLink)).toMatchObject({
        kind: 'ready',
        prompt: { answer: 'yes_it_helped', currentAnswer: 'not_yet' },
      });
      await confirmEmailLink(ctx, laterLink);

      expect(fakeNetwork.didYouTalkLinks.get(offerId)?.currentAnswer).toBe('yes_it_helped');
    });

    it('is harmless when pressed twice', async () => {
      const link = stopLink();

      const first = await confirmEmailLink(ctx, link);
      const second = await confirmEmailLink(ctx, link);

      expect(second).toEqual(first);
      expect(fakeNetwork.switches.get(personId)).toEqual({ ...ALL_SWITCHES_ON, isDigestOn: false });
    });

    it("passes on the owning feature's refusal unchanged", async () => {
      const closed = appError('conflict', 'ask_closed', 'This blocker has closed.');
      fakeNetwork.answerAskRefusal = closed;

      const result = await confirmEmailLink(ctx, notThisTimeLink(unansweredAsk()));

      expect(result).toEqual({ ok: false, error: closed });
    });
  });

  describe('a link that can no longer be used', () => {
    it('says "already helping" for "Not this time" after "I can help", which is never taken back', async () => {
      const askId = addAsk(personId, addSharedBlocker(), { answer: 'can_help' });

      const view = await getEmailConfirmPage(ctx, notThisTimeLink(askId));

      expect(view).toEqual({ kind: 'not_usable', problem: 'already_helping' });
    });

    it('says "closed" for an unanswered ask whose blocker has closed', async () => {
      const askId = unansweredAsk();
      const ask = fakeNetwork.askLinks.get(askId);
      if (ask === undefined) throw new Error('The fixture did not keep the ask.');
      fakeNetwork.askLinks.set(askId, { ...ask, canStillAnswer: false });

      const view = await getEmailConfirmPage(ctx, notThisTimeLink(askId));

      expect(view).toEqual({ kind: 'not_usable', problem: 'closed' });
    });

    it('says "closed" for a "Did you and … talk?" question whose blocker has closed', async () => {
      const offerId = dueQuestion({ canStillAnswer: false });

      const view = await getEmailConfirmPage(ctx, didYouTalkLink(offerId, 'not_yet'));

      expect(view).toEqual({ kind: 'not_usable', problem: 'closed' });
    });

    it('takes a link about an ask of another helper, or about nothing we hold, as invalid', async () => {
      const someoneElsesAsk = addAsk(randomUUID(), addSharedBlocker());

      for (const askId of [someoneElsesAsk, randomUUID()]) {
        expect(await getEmailConfirmPage(ctx, notThisTimeLink(askId))).toEqual({
          kind: 'not_usable',
          problem: 'invalid',
        });
      }
      expect(await getEmailConfirmPage(ctx, didYouTalkLink(randomUUID(), 'not_yet'))).toEqual({
        kind: 'not_usable',
        problem: 'invalid',
      });
    });

    it('expires an answer link 14 days after sending, and then changes nothing', async () => {
      const link = notThisTimeLink(unansweredAsk());
      ctx.clock.set(addDays(SENT_AT, 14));

      const view = await getEmailConfirmPage(ctx, link);
      const result = await confirmEmailLink(ctx, link);

      expect(view).toEqual({ kind: 'not_usable', problem: 'expired' });
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'email_link_expired' },
      });
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('keeps the stop link working for 90 days, and no longer', async () => {
      const link = stopLink();

      ctx.clock.set(addDays(SENT_AT, 89));
      expect(await getEmailConfirmPage(ctx, link)).toMatchObject({ kind: 'ready' });

      ctx.clock.set(addDays(SENT_AT, 90));
      expect(await getEmailConfirmPage(ctx, link)).toEqual({
        kind: 'not_usable',
        problem: 'expired',
      });
      expect(await confirmEmailLink(ctx, link)).toMatchObject({ ok: false });
      expect(fakeNetwork.calls.stopDigest).toEqual([]);
    });

    it('changes nothing for a code that was tampered with', async () => {
      for (const link of [stopLink(), notThisTimeLink(unansweredAsk())]) {
        const changed = tampered(link);

        expect(await getEmailConfirmPage(ctx, changed)).toEqual({
          kind: 'not_usable',
          problem: 'invalid',
        });
        expect(await confirmEmailLink(ctx, changed)).toMatchObject({
          ok: false,
          error: { code: 'invalid_input', reason: 'email_link_invalid' },
        });
      }
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('changes nothing for a genuine code used at the address of another action', async () => {
      const askLink = notThisTimeLink(unansweredAsk());
      const atTheStopAddress = { action: 'stop', token: askLink.token };

      expect(await getEmailConfirmPage(ctx, atTheStopAddress)).toEqual({
        kind: 'not_usable',
        problem: 'invalid',
      });
      expect(await confirmEmailLink(ctx, atTheStopAddress)).toMatchObject({ ok: false });
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });

    it('never takes a code signed for another purpose as an email link', async () => {
      const newTopicOffer = ctx.linkSigner.sign(
        { purpose: 'new_topic_offer', action: 'stop', personId },
        addDays(SENT_AT, 7),
      );

      const result = await confirmEmailLink(ctx, { action: 'stop', token: newTopicOffer });

      expect(result).toMatchObject({ ok: false, error: { reason: 'email_link_invalid' } });
      expect(fakeNetwork.calls.stopDigest).toEqual([]);
    });

    it('takes an address that is not one of the three actions, or has no code, as invalid', async () => {
      const { token } = stopLink();

      for (const link of [
        { action: 'close_blocker', token },
        { action: 'stop', token: '' },
        { action: 'stop', token: 'not-a-code' },
        { action: 'stop', token: 'x'.repeat(5000) },
      ]) {
        expect(await getEmailConfirmPage(ctx, link)).toEqual({
          kind: 'not_usable',
          problem: 'invalid',
        });
        expect(await confirmEmailLink(ctx, link)).toMatchObject({ ok: false });
      }
      expect(writesAskedOfOtherFeatures()).toBe(0);
    });
  });
});
