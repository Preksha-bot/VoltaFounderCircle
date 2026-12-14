/**
 * The journey, steps 3 and 4: the helper comes from the email, replies; a second helper offers a
 * call; then every kind of person looks at the same blocker (F9, F10, F14; spec 04 M1 to M10, C1
 * to C7a; spec 07 A1.5, A1.7; ASSUMPTIONS B13, B14, G2, G13, G15, I1; Laura 20 Nov, L2; privacy
 * rules 2 and 4).
 *
 * Nothing is replaced: the real digest, matching, help, blockers, board, settings and staff
 * features on a real (in-memory) database. Who may read the words of a reply is tried from each
 * side through the read of that person's own screen.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPageGuards } from '@/app-context/page';
import { getMyBlocker, getNetworkDashboardCard } from '@/features/blockers';
import { getHelpBoard } from '@/features/board';
import { getEmailConfirmPage } from '@/features/digest';
import {
  getHelpInFullForStaff,
  getHelpPage,
  getRepliesAndOffers,
  offerCall,
  sendReply,
} from '@/features/help';
import { getStaffBlocker, getStaffDashboard } from '@/features/staff';

import { redirectTargetOf } from '../../support/context';
import {
  insertBeenThereHistory,
  insertCompanyWithFounder,
  insertFounder,
  insertStartingTopics,
  TEST_TOPICS,
} from '../../support/factories';

import {
  arriveAtHelpGiven,
  asksAbout,
  BOOKING_URL,
  BUYER_HEADLINE,
  BUYER_TEXT,
  createJourneyContext,
  emailsTo,
  everythingWrittenIn,
  found,
  onlyEmailTo,
  pathOfLink,
  postThroughMonthlyForm,
  REPLY_TEXT,
  runJobNow,
  segmentsOfEmailLink,
  signedInAs,
  OFFERED_TIMES,
  TYPED_TIMES,
  type JourneyContext,
} from './journey-fixtures';

/** Every word a helper wrote: what only the two founders and Volta staff may read. */
const EVERY_HELPERS_WORDS = [REPLY_TEXT, 'one-page summary', ...TYPED_TIMES, BOOKING_URL];

describe('the journey, steps 3 and 4: help is given, and who can read it', () => {
  let ctx: JourneyContext;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('step 3: the helper comes from the email, sees the blocker without a name and replies; a second helper offers a call; each sees only their own words', async () => {
    const { company: askerCompany, founder: asker } = await insertCompanyWithFounder(ctx);
    const coFounder = await insertFounder(ctx, askerCompany);
    const { founder: firstHelper } = await insertCompanyWithFounder(ctx);
    const { founder: secondHelper } = await insertCompanyWithFounder(ctx);
    await insertBeenThereHistory(ctx, firstHelper, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    const [saved] = await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'without_name');
    const { blockerId } = found(saved, 'the saved blocker');
    ctx.clock.set('2026-11-03T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');

    // The email's two links: a page behind sign-in, and a signed no-login answer.
    const ask = onlyEmailTo(ctx, firstHelper);
    const helpPath = pathOfLink(ask.textBody, 'I can help');
    expect(helpPath).toBe(`/network/board/${blockerId}`);
    const notThisTime = segmentsOfEmailLink(pathOfLink(ask.textBody, 'Not this time'));
    expect(await getEmailConfirmPage(ctx, notThisTime)).toEqual({
      kind: 'ready',
      prompt: { action: 'not_this_time', headline: BUYER_HEADLINE },
    });
    // Opening either page records nothing (spec 07 A1.7).
    expect((await asksAbout(ctx, blockerId)).map((each) => each.answer)).toEqual(['none']);

    // Signed out, the page sends them to sign in and back to this exact page (spec 07 A1.5).
    const signedOut = createPageGuards(() => Promise.resolve(null));
    expect(await redirectTargetOf(signedOut.requireFounderWithNetwork(helpPath))).toBe(
      `/sign-in?returnTo=${encodeURIComponent(helpPath)}`,
    );

    ctx.clock.set('2026-11-04T10:00:00.000Z');
    const asFirstHelper = await signedInAs(ctx, firstHelper);
    const opened = await getHelpPage(asFirstHelper, { blockerId });
    if (!opened.ok) throw new Error(`The help page was refused: ${opened.error.reason}`);
    expect(opened.value).toMatchObject({
      blocker: {
        blockerId,
        headline: BUYER_HEADLINE,
        author: { kind: 'unnamed' },
        topic: { id: TEST_TOPICS.b2bEnterprise.id },
        sharedOn: '2026-11-03',
        isOpen: true,
      },
      me: { personId: firstHelper.id },
      myReply: null,
      myCallOffer: null,
      revealedAsker: null,
    });
    // Privacy rule 2: shared without a name, so nothing of who asked reaches the helper.
    for (const hidden of [asker.fullName, askerCompany.name, asker.id, askerCompany.id]) {
      expect(JSON.stringify(opened.value)).not.toContain(hidden);
    }

    const replyId = randomUUID();
    const reply = {
      replyId,
      blockerId,
      text: REPLY_TEXT,
      contact: null,
      share: { email: true, slackMemberId: true },
    };
    expect(await sendReply(asFirstHelper, reply)).toEqual({
      ok: true,
      value: { id: replyId, wasNew: true },
    });
    expect(await sendReply(asFirstHelper, reply)).toEqual({
      ok: true,
      value: { id: replyId, wasNew: false },
    });
    // Sending help is saying "I can help" (CONTRACTS, position 1), so the other link is spent.
    expect((await asksAbout(ctx, blockerId)).map((each) => each.answer)).toEqual(['can_help']);
    expect(await getEmailConfirmPage(ctx, notThisTime)).toMatchObject({ kind: 'not_usable' });

    // The second helper was never asked: they find the card on the board.
    ctx.clock.set('2026-11-05T10:00:00.000Z');
    const asSecondHelper = await signedInAs(ctx, secondHelper);
    const board = await getHelpBoard(asSecondHelper);
    expect([...board.beenThere, ...board.rest].map((card) => card.blockerId)).toEqual([blockerId]);
    const offerId = randomUUID();
    expect(
      await offerCall(asSecondHelper, {
        offerId,
        blockerId,
        bookingUrl: BOOKING_URL,
        times: [...OFFERED_TIMES],
        contact: null,
        share: { email: true, slackMemberId: true },
      }),
    ).toEqual({ ok: true, value: { id: offerId, wasNew: true } });

    // Each helper's page holds their own words and nothing of the other's (privacy rule 4).
    const firstHelpersPage = await getHelpPage(asFirstHelper, { blockerId });
    const secondHelpersPage = await getHelpPage(asSecondHelper, { blockerId });
    if (!firstHelpersPage.ok || !secondHelpersPage.ok) throw new Error('A help page was refused.');
    expect(firstHelpersPage.value.myReply).toMatchObject({
      replyId,
      text: { kind: 'available', text: REPLY_TEXT },
    });
    expect(firstHelpersPage.value.myCallOffer).toBeNull();
    expect(secondHelpersPage.value.myReply).toBeNull();
    expect(secondHelpersPage.value.myCallOffer).toMatchObject({
      offerId,
      content: {
        kind: 'available',
        booking: { bookingUrl: BOOKING_URL, times: [...TYPED_TIMES] },
        videoUrl: null,
        note: null,
      },
    });
    for (const othersWords of [...TYPED_TIMES, BOOKING_URL, secondHelper.fullName]) {
      expect(JSON.stringify(firstHelpersPage.value)).not.toContain(othersWords);
    }
    for (const othersWords of [REPLY_TEXT, 'one-page summary', firstHelper.fullName]) {
      expect(JSON.stringify(secondHelpersPage.value)).not.toContain(othersWords);
    }

    // The asker's own company cannot "help" on its own blocker: the page sends them to theirs.
    for (const ownCompany of [asker, coFounder]) {
      expect(await getHelpPage(await signedInAs(ctx, ownCompany), { blockerId })).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'cannot_help_own_company' },
      });
    }

    // The next weekly run: the blocker was taken up, so nobody else is asked (spec 03 R16), and
    // the asker is told of the reply and the call offer, never of their words (spec 07 A3.6).
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 0 });
    expect(await asksAbout(ctx, blockerId)).toHaveLength(1);
    const toAsker = onlyEmailTo(ctx, asker);
    expect(toAsker.textBody).toContain(`1 reply on "${BUYER_HEADLINE}"`);
    expect(toAsker.textBody).toContain(`1 call offer on "${BUYER_HEADLINE}"`);
    expect(pathOfLink(toAsker.textBody, 'Read it')).toBe(`/network/blockers/${blockerId}`);
    for (const words of [...EVERY_HELPERS_WORDS, firstHelper.fullName, secondHelper.fullName]) {
      expect(everythingWrittenIn(toAsker)).not.toContain(words);
    }
    expect(emailsTo(ctx, coFounder)).toEqual([]);
  });

  it('step 4: the asker reads both; a co-founder and a coach see that it happened and not the words; staff read the words; anyone else is refused', async () => {
    const world = await arriveAtHelpGiven(ctx);
    const { blockerId, replyId, offerId, asker, coFounder, firstHelper, secondHelper } = world;

    // The founder who posted it: both, in full.
    const asAsker = await signedInAs(ctx, asker);
    const own = await getMyBlocker(asAsker, { blockerId });
    if (!own.ok) throw new Error(`The asker's own blocker was refused: ${own.error.reason}`);
    expect(own.value).toMatchObject({
      status: 'open',
      headline: BUYER_HEADLINE,
      standing: { kind: 'has_help', replyCount: 1, callOfferCount: 1 },
      outcome: null,
    });
    expect(own.value.helpers.map((helper) => helper.personId).sort()).toEqual(
      [firstHelper.id, secondHelper.id].sort(),
    );
    const panel = await getRepliesAndOffers(asAsker, { blockerId });
    if (!panel.ok || panel.value.viewer !== 'asker') throw new Error('Expected the asker panel.');
    expect(panel.value.headline).toBe(BUYER_HEADLINE);
    expect(panel.value.replies).toMatchObject([
      {
        replyId,
        helper: { personId: firstHelper.id, fullName: firstHelper.fullName },
        text: { kind: 'available', text: REPLY_TEXT },
        helpedAt: null,
        talkMore: { kind: 'not_tapped' },
      },
    ]);
    expect(panel.value.callOffers).toMatchObject([
      {
        offerId,
        helper: { personId: secondHelper.id, fullName: secondHelper.fullName },
        content: {
          kind: 'available',
          booking: {
            bookingUrl: BOOKING_URL,
            times: { options: TYPED_TIMES.map((label) => ({ label })) },
          },
          videoUrl: null,
          note: null,
        },
        bookingTappedAt: null,
        didTalkAnswer: null,
      },
    ]);
    // Spec 04 M20: how to reach the helper who replied is not on the page before "Talk more".
    expect(JSON.stringify(panel.value.replies)).not.toContain(firstHelper.email);
    const card = await getNetworkDashboardCard(asAsker);
    expect(card?.openBlockers).toMatchObject([
      { blockerId, standing: { kind: 'has_help', replyCount: 1, callOfferCount: 1 } },
    ]);

    // A co-founder: the same blocker (B14), who helped and when, and not one word (G15).
    const asCoFounder = await signedInAs(ctx, coFounder);
    expect(await getMyBlocker(asCoFounder, { blockerId })).toMatchObject({
      ok: true,
      value: { standing: { kind: 'has_help', replyCount: 1, callOfferCount: 1 } },
    });
    const coFoundersPanel = await getRepliesAndOffers(asCoFounder, { blockerId });
    if (!coFoundersPanel.ok) throw new Error('The co-founder panel was refused.');
    expect(coFoundersPanel.value).toEqual({
      viewer: 'co_founder',
      blockerId,
      replies: [
        {
          id: replyId,
          helper: expect.objectContaining({ personId: firstHelper.id }) as unknown,
          sentAt: new Date('2026-11-04T10:00:00.000Z'),
        },
      ],
      callOffers: [
        {
          id: offerId,
          helper: expect.objectContaining({ personId: secondHelper.id }) as unknown,
          sentAt: new Date('2026-11-05T10:00:00.000Z'),
        },
      ],
    });
    for (const words of EVERY_HELPERS_WORDS) {
      expect(JSON.stringify(coFoundersPanel.value)).not.toContain(words);
    }

    // A coach: the dashboard row with the facts, no words, and no way to the blocker's page.
    const asCoach = await signedInAs(ctx, world.coach);
    const coachDashboard = await getStaffDashboard(asCoach);
    expect(coachDashboard.blockers).toMatchObject([
      {
        blockerId,
        asker: { personId: asker.id, fullName: asker.fullName },
        headline: BUYER_HEADLINE,
        sharingChoice: 'without_name',
        status: 'open',
        asksSentCount: 1,
        help: [
          { kind: 'reply', helper: { personId: firstHelper.id } },
          { kind: 'call_offer', helper: { personId: secondHelper.id } },
        ],
      },
    ]);
    for (const words of [...EVERY_HELPERS_WORDS, BUYER_TEXT]) {
      expect(JSON.stringify(coachDashboard)).not.toContain(words);
    }
    for (const refused of [
      await getStaffBlocker(asCoach, { blockerId }),
      await getHelpInFullForStaff(asCoach, { blockerId }),
    ]) {
      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
      for (const words of [...EVERY_HELPERS_WORDS, BUYER_HEADLINE, asker.fullName]) {
        expect(JSON.stringify(refused)).not.toContain(words);
      }
    }

    // Volta staff: no words on the dashboard either, and all of them on the blocker's own page.
    const asStaff = await signedInAs(ctx, world.staff);
    const staffDashboard = await getStaffDashboard(asStaff);
    expect(staffDashboard.blockers.map((row) => row.blockerId)).toEqual([blockerId]);
    for (const words of EVERY_HELPERS_WORDS) {
      expect(JSON.stringify(staffDashboard)).not.toContain(words);
    }
    const staffBlocker = await getStaffBlocker(asStaff, { blockerId });
    if (!staffBlocker.ok) throw new Error(`Staff were refused: ${staffBlocker.error.reason}`);
    expect(staffBlocker.value.blocker).toMatchObject({
      blockerId,
      asker: { personId: asker.id, companyName: world.askerCompany.name },
      headline: BUYER_HEADLINE,
    });
    expect(staffBlocker.value.replies).toMatchObject([
      {
        replyId,
        helper: { personId: firstHelper.id },
        text: { kind: 'available', text: REPLY_TEXT },
      },
    ]);
    expect(staffBlocker.value.callOffers).toMatchObject([
      {
        offerId,
        helper: { personId: secondHelper.id },
        content: {
          kind: 'available',
          booking: { bookingUrl: BOOKING_URL, times: [...TYPED_TIMES] },
          videoUrl: null,
          note: null,
        },
      },
    ]);
    // Staff are shown no contact details: the hand-off is between the two founders.
    expect(JSON.stringify(staffBlocker.value)).not.toContain(firstHelper.email);

    // An unrelated founder, and each helper about the other's help: refused, with nothing told.
    for (const stranger of [world.outsider, firstHelper, secondHelper]) {
      const asStranger = await signedInAs(ctx, stranger);
      const refusals = [
        await getMyBlocker(asStranger, { blockerId }),
        await getRepliesAndOffers(asStranger, { blockerId }),
        await getStaffBlocker(asStranger, { blockerId }),
        await getHelpInFullForStaff(asStranger, { blockerId }),
      ];
      expect(refusals.map((refusal) => (refusal.ok ? 'ok' : refusal.error.reason))).toEqual([
        'blocker_not_found',
        'blocker_not_found',
        'staff_only',
        'staff_only',
      ]);
      expect((await getStaffDashboard(asStranger)).blockers).toEqual([]);
      for (const words of [...EVERY_HELPERS_WORDS, asker.fullName]) {
        expect(JSON.stringify(refusals)).not.toContain(words);
      }
    }
  });
});
