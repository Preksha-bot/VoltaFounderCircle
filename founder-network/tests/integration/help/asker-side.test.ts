/**
 * The asker's side of help, against the real database (F10; spec 04 M11 to M20, C8 to C25; spec
 * 07 A2; ASSUMPTIONS G9, G10, G13, G15, B13): what the founder who posted a blocker is shown, the
 * taps only they can make, the hand-off, and "Did you and … talk?".
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  answerDidYouTalk,
  getHelpPage,
  getRepliesAndOffers,
  listMyDidYouTalkQuestions,
  markReplyHelped,
  recordBookingTap,
  recordDidYouTalkAsked,
  tapTalkMore,
} from '@/features/help/service';
import type { RepliesAndOffersView } from '@/features/help/types';
import { firstName } from '@/lib/format';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import { closeBlocker, insertStartingTopics, offerCall, sendReply } from '../../support/factories';

import { as, buildHelpScene, setSlackMemberId, type HelpScene } from './help-fixtures';

vi.mock('@/features/settings', () => ({
  getMyContactDetails: vi.fn((personCtx: { person: { email: string } }) =>
    Promise.resolve({
      email: personCtx.person.email,
      slackMemberId: null,
      bookingUrl: null,
      videoUrl: null,
    }),
  ),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

const REPLY_TEXT = 'What moved it was asking our champion to book 15 minutes with procurement.';
const SLACK_TEAM_ID = 'T0VOLTA01';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ config: { slackTeamId: SLACK_TEAM_ID } });
  await insertStartingTopics(ctx);
});

afterAll(() => ctx.db.close());

type AskerView = Extract<RepliesAndOffersView, { viewer: 'asker' }>;

async function askerView(scene: HelpScene): Promise<AskerView> {
  const view = await getRepliesAndOffers(await as(ctx, scene.asker), {
    blockerId: scene.blockerId,
  });
  if (!view.ok || view.value.viewer !== 'asker') throw new Error('Expected the asker’s view.');
  return view.value;
}

describe('getRepliesAndOffers, for the founder who posted the blocker', () => {
  it("shows each reply with its text and the helper's name and company", async () => {
    const scene = await buildHelpScene(ctx, { headline: 'Enterprise buyer has gone quiet' });
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId, REPLY_TEXT);

    const view = await askerView(scene);

    expect(view.headline).toBe('Enterprise buyer has gone quiet');
    expect(view.replies).toEqual([
      {
        replyId,
        helper: {
          personId: scene.helper.id,
          fullName: scene.helper.fullName,
          companyName: scene.helperCompany.name,
        },
        sentAt: ctx.clock.now(),
        text: { kind: 'available', text: REPLY_TEXT },
        helpedAt: null,
        talkMore: { kind: 'not_tapped' },
      },
    ]);
    expect(view.callOffers).toEqual([]);
  });

  it('gives the two numbers of the deletion wording', async () => {
    const scene = await buildHelpScene(ctx);

    const view = await askerView(scene);

    expect(view.retention).toEqual({
      keptDaysAfterClose: 30,
      backupRetentionDays: ctx.config.backupRetentionDays,
    });
  });

  it('lists replies and call offers newest first', async () => {
    const scene = await buildHelpScene(ctx);
    const earlierReply = await sendReply(ctx, scene.helper, scene.blockerId);
    const earlierOffer = await offerCall(ctx, scene.helper, scene.blockerId);
    ctx.clock.advance(1);
    const laterReply = await sendReply(ctx, scene.bystander, scene.blockerId);
    const laterOffer = await offerCall(ctx, scene.bystander, scene.blockerId);
    ctx.clock.set(TEST_NOW);

    const view = await askerView(scene);

    expect(view.replies.map((reply) => reply.replyId)).toEqual([laterReply, earlierReply]);
    expect(view.callOffers.map((offer) => offer.offerId)).toEqual([laterOffer, earlierOffer]);
  });

  it('does not show how to reach a helper before "Talk more" is tapped on their reply', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);

    const view = await askerView(scene);

    expect(view.replies[0]?.talkMore).toEqual({ kind: 'not_tapped' });
    expect(JSON.stringify(view)).not.toContain(scene.helper.email);
  });

  it('shows a call offer with a booking link as "Book a time"', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId, {
      bookingUrl: 'https://book.example/mei',
      videoUrl: null,
      note: 'Happy to walk you through what we did.',
    });

    const view = await askerView(scene);

    expect(view.callOffers).toEqual([
      {
        offerId,
        helper: expect.objectContaining({ personId: scene.helper.id }),
        sentAt: ctx.clock.now(),
        content: {
          kind: 'available',
          booking: { bookingUrl: 'https://book.example/mei', times: null },
          videoUrl: null,
          note: { kind: 'available', text: 'Happy to walk you through what we did.' },
        },
        bookingTappedAt: null,
        didTalkAnswer: null,
      },
    ]);
  });

  it('gives each offered time its own ready-written message, exactly as the drafts word it', async () => {
    const scene = await buildHelpScene(ctx);
    await offerCall(ctx, scene.helper, scene.blockerId, {
      typedTimes: ['Tue 1 Dec, 10:00–11:00 am', 'Mondays, 2:00–3:30 pm'],
    });
    const helperFirst = firstName(scene.helper.fullName);
    const askerFirst = firstName(scene.asker.fullName);

    const view = await askerView(scene);
    const content = view.callOffers[0]?.content;

    if (content?.kind !== 'available' || content.booking.times?.kind !== 'reachable') {
      throw new Error('Expected offered times.');
    }
    const { options, noneOfTheseWork } = content.booking.times;
    expect(content.booking.bookingUrl).toBeNull();
    expect(options.map((time) => time.label)).toEqual([
      'Tue 1 Dec, 10:00–11:00 am',
      'Mondays, 2:00–3:30 pm',
    ]);
    expect(options[0]?.handOff.message).toBe(
      `Hi ${helperFirst}, Tue 1 Dec, 10:00–11:00 am works for me. ${askerFirst}, ${scene.askerCompany.name}.`,
    );
    expect(options[0]?.handOff.emailAddress).toBe(scene.helper.email);
    expect(noneOfTheseWork.message).not.toContain('Tue 1 Dec');
    expect(noneOfTheseWork.message).toContain(`Hi ${helperFirst},`);
  });

  it('shows an offer with a booking link and times as both "Book a time" and the time buttons', async () => {
    const scene = await buildHelpScene(ctx);
    await offerCall(ctx, scene.helper, scene.blockerId, {
      bookingUrl: 'https://book.example/mei',
      typedTimes: ['Mondays, 2:00–3:30 pm'],
    });

    const content = (await askerView(scene)).callOffers[0]?.content;

    if (content?.kind !== 'available' || content.booking.times?.kind !== 'reachable') {
      throw new Error('Expected the offer’s details, with times.');
    }
    expect(content.booking.bookingUrl).toBe('https://book.example/mei');
    expect(content.booking.times.options.map((time) => time.label)).toEqual([
      'Mondays, 2:00–3:30 pm',
    ]);
  });

  it("shows a Slack link only when the helper's member ID is held", async () => {
    const withSlack = await buildHelpScene(ctx);
    const withoutSlack = await buildHelpScene(ctx);
    await setSlackMemberId(ctx, withSlack.helper, 'U1H63D8SZ');
    await offerCall(ctx, withSlack.helper, withSlack.blockerId);
    await offerCall(ctx, withoutSlack.helper, withoutSlack.blockerId);

    const held = (await askerView(withSlack)).callOffers[0]?.content;
    const notHeld = (await askerView(withoutSlack)).callOffers[0]?.content;

    if (held?.kind !== 'available' || held.booking.times?.kind !== 'reachable') throw new Error();
    if (notHeld?.kind !== 'available' || notHeld.booking.times?.kind !== 'reachable') {
      throw new Error();
    }
    expect(held.booking.times.noneOfTheseWork.slackUrl).toBe(
      `slack://user?team=${SLACK_TEAM_ID}&id=U1H63D8SZ`,
    );
    expect(notHeld.booking.times.noneOfTheseWork.slackUrl).toBeNull();
  });

  it('shows no Slack link when no workspace ID is set, whatever member ID is held', async () => {
    const scene = await buildHelpScene(ctx);
    await setSlackMemberId(ctx, scene.helper, 'U1H63D8SZ');
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    const noWorkspace = { ...askerCtx, config: { ...ctx.config, slackTeamId: null } };

    const handOff = await tapTalkMore(noWorkspace, { replyId });

    expect(handOff.ok && handOff.value?.slackUrl).toBeNull();
  });

  it('answers "not found" for a blocker of another company and for an unknown one', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);

    const asHelper = await getRepliesAndOffers(await as(ctx, scene.helper), {
      blockerId: scene.blockerId,
    });
    const unknown = await getRepliesAndOffers(await as(ctx, scene.asker), {
      blockerId: randomUUID(),
    });

    expect(asHelper).toMatchObject({ ok: false, error: { reason: 'blocker_not_found' } });
    expect(unknown).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });

  it('shows no conversation on a blocker that has closed', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId, REPLY_TEXT);
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    const view = await getRepliesAndOffers(await as(ctx, scene.asker), {
      blockerId: scene.blockerId,
    });

    expect(view).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(JSON.stringify(view)).not.toContain(REPLY_TEXT);
  });
});

describe('"This helped"', () => {
  it('records the tap once: a second tap keeps the first time', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    const firstTap = ctx.clock.now();

    const first = await markReplyHelped(askerCtx, { replyId });
    ctx.clock.advance(1);
    const second = await markReplyHelped(askerCtx, { replyId });
    ctx.clock.advance(-1);

    expect(first).toEqual({ ok: true, value: { tappedAt: firstTap } });
    expect(second).toEqual({ ok: true, value: { tappedAt: firstTap } });
    expect((await askerView(scene)).replies[0]?.helpedAt).toEqual(firstTap);
  });

  it('thanks the helper on their page for the blocker', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);

    await markReplyHelped(await as(ctx, scene.asker), { replyId });

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });
    expect(page.ok && page.value.myReply?.helpedAt).toEqual(ctx.clock.now());
  });

  it('can be tapped by the asker only', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);

    for (const person of [scene.coFounder, scene.helper, scene.bystander]) {
      const tap = await markReplyHelped(await as(ctx, person), { replyId });
      expect(tap).toMatchObject({ ok: false, error: { reason: 'reply_not_found' } });
    }
    const asStaff = await markReplyHelped(await as(ctx, scene.staff), { replyId });
    expect(asStaff).toMatchObject({ ok: false, error: { code: 'not_allowed' } });
    expect((await askerView(scene)).replies[0]?.helpedAt).toBeNull();
  });
});

describe('"Talk more"', () => {
  it("records the tap and shows the helper's name, company and email", async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);

    const handOff = await tapTalkMore(await as(ctx, scene.asker), { replyId });

    expect(handOff.ok && handOff.value).toMatchObject({
      helper: {
        personId: scene.helper.id,
        fullName: scene.helper.fullName,
        companyName: scene.helperCompany.name,
      },
      helperFirstName: firstName(scene.helper.fullName),
      emailAddress: scene.helper.email,
      slackUrl: null,
    });
    expect((await askerView(scene)).replies[0]?.talkMore).toMatchObject({
      kind: 'tapped',
      tappedAt: ctx.clock.now(),
      handOff: { emailAddress: scene.helper.email },
    });
  });

  it('gives an email link with the subject and the opening line filled in', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);

    const handOff = await tapTalkMore(await as(ctx, scene.asker), { replyId });

    if (!handOff.ok || handOff.value === null || handOff.value.mailtoUrl === null) {
      throw new Error('Expected a hand-off with an email link.');
    }
    const link = new URL(handOff.value.mailtoUrl);
    expect(link.protocol).toBe('mailto:');
    expect(decodeURIComponent(link.pathname)).toBe(scene.helper.email);
    expect(link.searchParams.get('subject')).not.toBe('');
    expect(link.searchParams.get('body')).toBe(handOff.value.message);
    expect(handOff.value.mailtoUrl).not.toContain(' ');
    expect(handOff.value.mailtoUrl).not.toContain('+');
  });

  it('gives the same hand-off again on a second tap, with the first time kept', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    const firstTap = ctx.clock.now();

    const first = await tapTalkMore(askerCtx, { replyId });
    ctx.clock.advance(2);
    const second = await tapTalkMore(askerCtx, { replyId });
    ctx.clock.advance(-2);

    expect(second).toEqual(first);
    expect((await askerView(scene)).replies[0]?.talkMore).toMatchObject({ tappedAt: firstTap });
  });

  it('can be tapped by the asker only', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);

    for (const person of [scene.coFounder, scene.helper, scene.bystander]) {
      const tap = await tapTalkMore(await as(ctx, person), { replyId });
      expect(tap).toMatchObject({ ok: false, error: { reason: 'reply_not_found' } });
      expect(JSON.stringify(tap)).not.toContain(scene.helper.email);
    }
    expect((await askerView(scene)).replies[0]?.talkMore).toEqual({ kind: 'not_tapped' });
  });

  it('answers "not found" for a reply id that is not one', async () => {
    const scene = await buildHelpScene(ctx);

    const tap = await tapTalkMore(await as(ctx, scene.asker), { replyId: 'not-an-id' });

    expect(tap).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });
});

describe('the booking tap', () => {
  it('records the tap once, by the asker', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    const firstTap = ctx.clock.now();

    const first = await recordBookingTap(askerCtx, { offerId });
    ctx.clock.advance(1);
    const second = await recordBookingTap(askerCtx, { offerId });
    ctx.clock.advance(-1);

    expect(first).toEqual({ ok: true, value: { tappedAt: firstTap } });
    expect(second).toEqual({ ok: true, value: { tappedAt: firstTap } });
    expect((await askerView(scene)).callOffers[0]?.bookingTappedAt).toEqual(firstTap);
  });

  it('can be made by the asker only', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);

    for (const person of [scene.coFounder, scene.helper, scene.bystander]) {
      const tap = await recordBookingTap(await as(ctx, person), { offerId });
      expect(tap).toMatchObject({ ok: false, error: { reason: 'call_offer_not_found' } });
    }
    expect((await askerView(scene)).callOffers[0]?.bookingTappedAt).toBeNull();
  });
});

describe('"Did you and … talk?"', () => {
  it('is not asked before a booking tap', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);

    const questions = await listMyDidYouTalkQuestions(askerCtx);
    const answer = await answerDidYouTalk(askerCtx, { offerId, answer: 'yes' });

    expect(questions).toEqual([]);
    expect(answer).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'booking_tap_needed' },
    });
  });

  it('is asked of the founder who posted the blocker, after a booking tap', async () => {
    const scene = await buildHelpScene(ctx, { headline: 'Enterprise buyer has gone quiet' });
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    await recordBookingTap(await as(ctx, scene.asker), { offerId });

    const forAsker = await listMyDidYouTalkQuestions(await as(ctx, scene.asker));
    const forCoFounder = await listMyDidYouTalkQuestions(await as(ctx, scene.coFounder));
    const forHelper = await listMyDidYouTalkQuestions(await as(ctx, scene.helper));

    expect(forAsker).toEqual([
      {
        offerId,
        blockerId: scene.blockerId,
        headline: 'Enterprise buyer has gone quiet',
        helperFirstName: firstName(scene.helper.fullName),
        currentAnswer: null,
      },
    ]);
    expect(forCoFounder).toEqual([]);
    expect(forHelper).toEqual([]);
  });

  it('stops being asked after a final answer, and thanks the helper for "Yes, it helped"', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    await recordBookingTap(askerCtx, { offerId });

    const answer = await answerDidYouTalk(askerCtx, { offerId, answer: 'yes_it_helped' });

    expect(answer).toEqual({ ok: true, value: 'yes_it_helped' });
    expect(await listMyDidYouTalkQuestions(askerCtx)).toEqual([]);
    expect((await askerView(scene)).callOffers[0]?.didTalkAnswer).toBe('yes_it_helped');
    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });
    expect(page.ok && page.value.myCallOffer?.wasThanked).toBe(true);
  });

  it('stays after "Not yet" until two emails have carried it, then is dropped', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    await recordBookingTap(askerCtx, { offerId });
    await answerDidYouTalk(askerCtx, { offerId, answer: 'not_yet' });

    const afterNotYet = await listMyDidYouTalkQuestions(askerCtx);
    await recordDidYouTalkAsked(ctx, { offerIds: [offerId] });
    const afterOneEmail = await listMyDidYouTalkQuestions(askerCtx);
    await recordDidYouTalkAsked(ctx, { offerIds: [offerId] });
    const afterTwoEmails = await listMyDidYouTalkQuestions(askerCtx);

    expect(afterNotYet).toMatchObject([{ offerId, currentAnswer: 'not_yet' }]);
    expect(afterOneEmail).toHaveLength(1);
    expect(afterTwoEmails).toEqual([]);
  });

  it('lets the signed-in asker change an answer', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    await recordBookingTap(askerCtx, { offerId });
    await answerDidYouTalk(askerCtx, { offerId, answer: 'did_not_happen' });

    const changed = await answerDidYouTalk(askerCtx, { offerId, answer: 'yes' });

    expect(changed).toEqual({ ok: true, value: 'yes' });
    expect((await askerView(scene)).callOffers[0]?.didTalkAnswer).toBe('yes');
  });

  it('can be answered by the asker only', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    await recordBookingTap(await as(ctx, scene.asker), { offerId });

    for (const person of [scene.coFounder, scene.helper, scene.bystander]) {
      const answer = await answerDidYouTalk(await as(ctx, person), { offerId, answer: 'yes' });
      expect(answer).toMatchObject({ ok: false, error: { reason: 'call_offer_not_found' } });
    }
    expect((await askerView(scene)).callOffers[0]?.didTalkAnswer).toBeNull();
  });

  it('refuses an answer that is not one of the four', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    await recordBookingTap(askerCtx, { offerId });

    // The cast stands in for what a direct POST could send.
    const answer = await answerDidYouTalk(askerCtx, { offerId, answer: 'maybe' as 'yes' });

    expect(answer).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
  });

  it('is not asked about a blocker that has closed', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    await recordBookingTap(askerCtx, { offerId });
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    expect(await listMyDidYouTalkQuestions(askerCtx)).toEqual([]);
  });
});
