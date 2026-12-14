/**
 * The journey, steps 5 and 6: the asker says they talked and that it solved it, the answer is
 * shared, and 30 days later the words are deleted while the facts stay (F4, F10, F11, F12; spec
 * 01 B-9, P-5, P-9; spec 04 C10 to C25; spec 08 P2, P15; ASSUMPTIONS B11, B13, G9, G10, G13,
 * G16; privacy rules 2 and 4).
 *
 * Nothing is replaced: the real help, blockers, board, digest, staff and jobs features on a real
 * (in-memory) database, starting from the reply and the call offer of steps 1 to 3.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  getMyBlocker,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  listPastBlockers,
  setBlockerStatus,
} from '@/features/blockers';
import { getHelpBoard, listMyBeenThere, searchSharedAnswers } from '@/features/board';
import {
  answerDidYouTalk,
  getHelpPage,
  getRepliesAndOffers,
  listMyDidYouTalkQuestions,
  recordBookingTap,
} from '@/features/help';
import { getStaffBlocker, getStaffDashboard } from '@/features/staff';

import { insertStartingTopics, TEST_TOPICS } from '../../support/factories';

import {
  arriveAtHelpGiven,
  BOOKING_URL,
  BUYER_HEADLINE,
  BUYER_TEXT,
  countRowsOf,
  createJourneyContext,
  emailsTo,
  everythingWrittenIn,
  found,
  onlyEmailTo,
  postThroughMonthlyForm,
  REPLY_TEXT,
  runJobNow,
  signedInAs,
  TYPED_TIMES,
  type HelpGiven,
  type JourneyContext,
} from './journey-fixtures';

const WHAT_HELPED = 'A one-page summary for their procurement lead, sent before the call.';
const BOOKED_AT = '2026-11-06T10:00:00.000Z';
const CLOSED_AT = '2026-11-11T10:00:00.000Z';

describe('the journey, steps 5 and 6: solved, shared, and cleaned up after 30 days', () => {
  let ctx: JourneyContext;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  /** The asker books a time, says the call helped, and closes the blocker with a shared line. */
  async function closeAsSolvedWithHelp(world: HelpGiven): Promise<void> {
    const asAsker = await signedInAs(ctx, world.asker);
    ctx.clock.set(BOOKED_AT);
    const booked = await recordBookingTap(asAsker, { offerId: world.offerId });
    if (!booked.ok) throw new Error(`The booking tap was refused: ${booked.error.reason}`);
    ctx.clock.set(CLOSED_AT);
    const talked = await answerDidYouTalk(asAsker, {
      offerId: world.offerId,
      answer: 'yes_it_helped',
    });
    if (!talked.ok) throw new Error(`"Yes, it helped" was refused: ${talked.error.reason}`);
    const closed = await setBlockerStatus(asAsker, {
      blockerId: world.blockerId,
      status: 'solved_with_help',
      tapId: randomUUID(),
      outcome: {
        helpedByPersonId: world.secondHelper.id,
        whatHelped: WHAT_HELPED,
        shareWhatHelped: true,
      },
    });
    if (!closed.ok) throw new Error(`The final status was refused: ${closed.error.reason}`);
  }

  it('step 5: a booking tap tells only that helper who asked, and "Did you and … talk?" is the asker\'s alone', async () => {
    const world = await arriveAtHelpGiven(ctx);
    const { blockerId, offerId, asker, secondHelper } = world;
    const asAsker = await signedInAs(ctx, asker);

    ctx.clock.set(BOOKED_AT);
    expect(await recordBookingTap(asAsker, { offerId })).toEqual({
      ok: true,
      value: { tappedAt: new Date(BOOKED_AT) },
    });

    // G13: from the tap, the helper who offered the call is shown who asked. The other is not.
    const secondHelpersPage = await getHelpPage(await signedInAs(ctx, secondHelper), {
      blockerId,
    });
    expect(secondHelpersPage).toMatchObject({
      ok: true,
      value: {
        revealedAsker: { fullName: asker.fullName, companyName: world.askerCompany.name },
      },
    });
    const firstHelpersPage = await getHelpPage(await signedInAs(ctx, world.firstHelper), {
      blockerId,
    });
    expect(firstHelpersPage).toMatchObject({ ok: true, value: { revealedAsker: null } });
    expect(JSON.stringify(firstHelpersPage)).not.toContain(asker.fullName);
    expect(JSON.stringify(firstHelpersPage)).not.toContain(world.askerCompany.name);

    // G10, spec 04 C21: the question waits on the asker's dashboard card, nobody else's.
    const [secondHelpersFirstName = ''] = secondHelper.fullName.split(' ');
    expect((await getNetworkDashboardCard(asAsker))?.didYouTalkQuestions).toEqual([
      {
        offerId,
        blockerId,
        headline: BUYER_HEADLINE,
        helperFirstName: secondHelpersFirstName,
        currentAnswer: null,
      },
    ]);
    for (const notTheAsker of [world.coFounder, secondHelper]) {
      expect(await listMyDidYouTalkQuestions(await signedInAs(ctx, notTheAsker))).toEqual([]);
      expect(
        await answerDidYouTalk(await signedInAs(ctx, notTheAsker), {
          offerId,
          answer: 'yes_it_helped',
        }),
      ).toMatchObject({ ok: false, error: { reason: 'call_offer_not_found' } });
    }

    // The weekly email asks the same question, of the asker only.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    expect(onlyEmailTo(ctx, asker).textBody).toContain(
      `Did you and ${secondHelpersFirstName} talk?`,
    );
    expect(emailsTo(ctx, world.coFounder)).toEqual([]);

    // Answered on the dashboard, the question is gone.
    ctx.clock.set(CLOSED_AT);
    expect(await answerDidYouTalk(asAsker, { offerId, answer: 'yes_it_helped' })).toEqual({
      ok: true,
      value: 'yes_it_helped',
    });
    expect((await getNetworkDashboardCard(asAsker))?.didYouTalkQuestions).toEqual([]);
  });

  it('step 5: "Solved with a founder\'s help" closes it, and the shared answer reaches other founders by topic, with a day and no name', async () => {
    const world = await arriveAtHelpGiven(ctx);
    const { blockerId, asker, coFounder, secondHelper, outsider } = world;
    await closeAsSolvedWithHelp(world);

    // The asker's own company: a past blocker with how it ended, and no conversation (B13).
    const asAsker = await signedInAs(ctx, asker);
    const expectedOutcome = {
      finalStatus: 'solved_with_help',
      closedAt: new Date(CLOSED_AT),
      helpedByName: secondHelper.fullName,
      whatHelped: WHAT_HELPED,
      isWhatHelpedShared: true,
      // I5 (11 Dec): a founder gave the final status, not Volta staff.
      closedBy: 'founder',
    };
    expect(await getMyBlocker(asAsker, { blockerId })).toMatchObject({
      ok: true,
      value: { status: 'solved_with_help', standing: null, helpers: [], outcome: expectedOutcome },
    });
    for (const person of [asker, coFounder]) {
      const asPerson = await signedInAs(ctx, person);
      expect(await listPastBlockers(asPerson)).toEqual([
        {
          blockerId,
          headline: BUYER_HEADLINE,
          topic: {
            id: TEST_TOPICS.b2bEnterprise.id,
            broadName: TEST_TOPICS.b2bEnterprise.broadName,
            specificName: TEST_TOPICS.b2bEnterprise.specificName,
          },
          outcome: expectedOutcome,
        },
      ]);
      expect(await getRepliesAndOffers(asPerson, { blockerId })).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_open_for_help' },
      });
      expect((await getMyOpenBlockersSection(asPerson)).cards).toEqual([]);
    }
    // Solving it is having been through it (F3).
    expect(await listMyBeenThere(asAsker)).toMatchObject([
      { topic: { id: TEST_TOPICS.b2bEnterprise.id }, sources: ['solved'] },
    ]);

    // Other founders: the card has left the board, and the answer is in Find help by topic.
    const asOutsider = await signedInAs(ctx, outsider);
    const board = await getHelpBoard(asOutsider);
    expect([...board.beenThere, ...board.rest]).toEqual([]);
    const byTopic = await searchSharedAnswers(asOutsider, {
      query: null,
      topicId: TEST_TOPICS.b2bEnterprise.id,
    });
    expect(byTopic.topic).toMatchObject({ id: TEST_TOPICS.b2bEnterprise.id });
    expect(byTopic.answers).toEqual([
      {
        answerId: expect.any(String) as unknown,
        whatHelped: WHAT_HELPED,
        topic: {
          id: TEST_TOPICS.b2bEnterprise.id,
          broadName: TEST_TOPICS.b2bEnterprise.broadName,
          specificName: TEST_TOPICS.b2bEnterprise.specificName,
        },
        // G16: a day, never an instant.
        sharedOn: '2026-11-11',
      },
    ]);
    expect(
      (await searchSharedAnswers(asOutsider, { query: 'procurement summary', topicId: null }))
        .answers,
    ).toHaveLength(1);
    expect(
      (await searchSharedAnswers(asOutsider, { query: null, topicId: TEST_TOPICS.hiring.id }))
        .answers,
    ).toEqual([]);
    // An answer has no author: not the asker, not their company, not who helped, no blocker.
    for (const hidden of [
      asker.fullName,
      world.askerCompany.name,
      secondHelper.fullName,
      world.secondHelperCompany.name,
      asker.id,
      blockerId,
      BUYER_HEADLINE,
      REPLY_TEXT,
      BOOKING_URL,
    ]) {
      expect(JSON.stringify(byTopic)).not.toContain(hidden);
    }

    // A founder who posts on the same topic is shown it on their own card (F4). The asker's own
    // company is not shown its own answer there, and does find it in Find help (position 25).
    ctx.clock.set('2026-11-12T10:00:00.000Z');
    await postThroughMonthlyForm(ctx, outsider, [BUYER_TEXT], 'volta_only');
    const outsidersCards = (await getMyOpenBlockersSection(asOutsider)).cards;
    expect(outsidersCards.map((card) => card.bestAnswers)).toEqual([byTopic.answers]);
    await postThroughMonthlyForm(ctx, coFounder, [BUYER_TEXT], 'volta_only', []);
    const asCoFounder = await signedInAs(ctx, coFounder);
    expect(
      (await getMyOpenBlockersSection(asCoFounder)).cards.map((card) => card.bestAnswers),
    ).toEqual([[]]);
    expect(
      (
        await searchSharedAnswers(asCoFounder, {
          query: null,
          topicId: TEST_TOPICS.b2bEnterprise.id,
        })
      ).answers,
    ).toEqual(byTopic.answers);

    // The helper who was named is thanked in the next weekly email, once, without the words.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-17T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    const thanks = onlyEmailTo(ctx, secondHelper);
    expect(thanks.textBody).toContain(`Your call about "${BUYER_HEADLINE}" helped. Thank you.`);
    expect(everythingWrittenIn(thanks)).not.toContain(WHAT_HELPED);
    expect(everythingWrittenIn(thanks)).not.toContain(BOOKING_URL);

    // Volta: the dashboard row says how it ended and who helped.
    const dashboard = await getStaffDashboard(await signedInAs(ctx, world.coach));
    const row = found(
      dashboard.blockers.find((each) => each.blockerId === blockerId),
      "the blocker's dashboard row",
    );
    expect(row).toMatchObject({
      status: 'solved_with_help',
      closedAt: new Date(CLOSED_AT),
      outcome: expectedOutcome,
    });
    expect(dashboard.totals).toMatchObject({
      closedBlockers: 1,
      closedWithFoundersHelp: 1,
      sharedAnswers: 1,
    });
  });

  it('step 6: the clean-up deletes the words 30 days after the close and keeps the facts; every screen then says "deleted", not "missing"', async () => {
    const world = await arriveAtHelpGiven(ctx);
    const { blockerId, replyId, offerId, firstHelper, secondHelper } = world;
    await closeAsSolvedWithHelp(world);
    const asStaff = await signedInAs(ctx, world.staff);

    // Day 29 after the close: nothing is deleted yet, and staff still read the words.
    ctx.clock.set('2026-12-10T07:00:00.000Z');
    expect(await runJobNow(ctx, 'reply_text_cleanup')).toEqual({
      replyTextsDeleted: 0,
      callOfferDetailsDeleted: 0,
    });
    expect(await getStaffBlocker(asStaff, { blockerId })).toMatchObject({
      ok: true,
      value: {
        replies: [{ text: { kind: 'available', text: REPLY_TEXT } }],
        callOffers: [{ content: { kind: 'available' } }],
      },
    });

    // Day 30: the words go. A second run the same day finds nothing left (spec 07 A4.6).
    const cleanedUpAt = '2026-12-11T10:00:00.000Z';
    ctx.clock.set(cleanedUpAt);
    expect(await runJobNow(ctx, 'reply_text_cleanup')).toEqual({
      replyTextsDeleted: 1,
      callOfferDetailsDeleted: 1,
    });
    expect(await runJobNow(ctx, 'reply_text_cleanup')).toEqual({
      replyTextsDeleted: 0,
      callOfferDetailsDeleted: 0,
    });
    expect(await countRowsOf(ctx, 'reply_texts')).toBe(0);
    expect(await countRowsOf(ctx, 'replies')).toBe(1);
    expect(await countRowsOf(ctx, 'call_offers')).toBe(1);

    // Staff: the facts are all there, and the words read "deleted" with the date.
    const forStaff = await getStaffBlocker(asStaff, { blockerId });
    if (!forStaff.ok) throw new Error(`Staff were refused: ${forStaff.error.reason}`);
    expect(forStaff.value.replies).toEqual([
      {
        replyId,
        helper: expect.objectContaining({ personId: firstHelper.id }) as unknown,
        sentAt: new Date('2026-11-04T10:00:00.000Z'),
        text: { kind: 'deleted', deletedAt: new Date(cleanedUpAt) },
        helpedAt: null,
        talkMoreAt: null,
      },
    ]);
    expect(forStaff.value.callOffers).toEqual([
      {
        offerId,
        helper: expect.objectContaining({ personId: secondHelper.id }) as unknown,
        sentAt: new Date('2026-11-05T10:00:00.000Z'),
        content: { kind: 'deleted', deletedAt: new Date(cleanedUpAt) },
        bookingTappedAt: new Date(BOOKED_AT),
        didTalkAnswer: 'yes_it_helped',
      },
    ]);
    expect(forStaff.value.blocker.help).toMatchObject([
      { kind: 'reply', helper: { personId: firstHelper.id } },
      { kind: 'call_offer', helper: { personId: secondHelper.id }, didTalkAnswer: 'yes_it_helped' },
    ]);

    // Each helper, on the closed blocker they helped on: their own words read "deleted" too.
    const firstHelpersPage = await getHelpPage(await signedInAs(ctx, firstHelper), { blockerId });
    expect(firstHelpersPage).toMatchObject({
      ok: true,
      value: {
        blocker: { isOpen: false },
        myReply: { replyId, text: { kind: 'deleted', deletedAt: new Date(cleanedUpAt) } },
      },
    });
    const secondHelpersPage = await getHelpPage(await signedInAs(ctx, secondHelper), {
      blockerId,
    });
    expect(secondHelpersPage).toMatchObject({
      ok: true,
      value: {
        blocker: { isOpen: false },
        myCallOffer: {
          offerId,
          content: { kind: 'deleted', deletedAt: new Date(cleanedUpAt) },
          wasThanked: true,
        },
      },
    });

    // Nobody is left holding a word of it.
    for (const view of [forStaff, firstHelpersPage, secondHelpersPage]) {
      for (const words of [REPLY_TEXT, ...TYPED_TIMES, BOOKING_URL]) {
        expect(JSON.stringify(view)).not.toContain(words);
      }
      expect(JSON.stringify(view)).not.toContain('"missing"');
    }
    // The shared answer is not reply text: it stays (spec 01 P-9).
    const stillShared = await searchSharedAnswers(await signedInAs(ctx, world.outsider), {
      query: null,
      topicId: TEST_TOPICS.b2bEnterprise.id,
    });
    expect(stillShared.answers.map((answer) => answer.whatHelped)).toEqual([WHAT_HELPED]);
  });
});
