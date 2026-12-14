/**
 * What the help feature gives the blockers feature, the weekly email, the email's Confirm page
 * and the clean-up job, against the real database (spec 07 A1.9, A3.6, A4.6; spec 08 P2, P15;
 * ASSUMPTIONS G9, G10, G13, G15, H3, H4): facts, counts and one answer, never a word.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  answerDidYouTalk,
  answerDidYouTalkFromLink,
  collectHelpDigestFacts,
  deleteExpiredHelpTexts,
  findDidYouTalkForLink,
  getHelpPage,
  markReplyHelped,
  recordBookingTap,
  recordDidYouTalkAsked,
  summariseHelpOnBlockers,
  tapTalkMore,
} from '@/features/help/service';
import { firstName } from '@/lib/format';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertStartingTopics,
  offerCall,
  postBlocker,
  sendReply,
} from '../../support/factories';

import {
  as,
  buildHelpScene,
  countHelpRows,
  storedOfferNote,
  storedReplyText,
  type HelpScene,
} from './help-fixtures';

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

const LONG_AGO = new Date('2026-01-01T00:00:00.000Z');

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
});

afterAll(() => ctx.db.close());

/** A scene with a call offer the asker has tapped to book on. */
async function buildSceneWithBookedOffer(): Promise<HelpScene & { readonly offerId: string }> {
  const scene = await buildHelpScene(ctx);
  const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
  await recordBookingTap(await as(ctx, scene.asker), { offerId });
  return { ...scene, offerId };
}

describe('summariseHelpOnBlockers', () => {
  it('says who replied and who offered a call on each blocker, in the order asked', async () => {
    const scene = await buildHelpScene(ctx);
    const second = await postBlocker(ctx, scene.asker);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const offerId = await offerCall(ctx, scene.bystander, scene.blockerId);
    const unknownId = randomUUID();

    const summaries = await summariseHelpOnBlockers(await as(ctx, scene.coFounder), {
      blockerIds: [second.blockerId, scene.blockerId, unknownId, 'not-an-id'],
    });

    expect(summaries).toEqual([
      { blockerId: second.blockerId, replies: [], callOffers: [] },
      {
        blockerId: scene.blockerId,
        replies: [
          {
            id: replyId,
            helper: {
              personId: scene.helper.id,
              fullName: scene.helper.fullName,
              companyName: scene.helperCompany.name,
            },
            sentAt: ctx.clock.now(),
          },
        ],
        callOffers: [
          {
            id: offerId,
            helper: expect.objectContaining({ personId: scene.bystander.id }),
            sentAt: ctx.clock.now(),
          },
        ],
      },
      { blockerId: unknownId, replies: [], callOffers: [] },
      { blockerId: 'not-an-id', replies: [], callOffers: [] },
    ]);
  });

  it("says nothing about another company's blocker", async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);

    const summaries = await summariseHelpOnBlockers(await as(ctx, scene.bystander), {
      blockerIds: [scene.blockerId],
    });

    expect(summaries).toEqual([{ blockerId: scene.blockerId, replies: [], callOffers: [] }]);
  });

  it("says nothing about another company's blocker to the founder who helped on it", async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    await offerCall(ctx, scene.helper, scene.blockerId);

    // The row rules show a helper their own reply and offer. They are not facts about the
    // helper's own company's blockers, which is all this function answers about (B14).
    const summaries = await summariseHelpOnBlockers(await as(ctx, scene.helper), {
      blockerIds: [scene.blockerId],
    });

    expect(summaries).toEqual([{ blockerId: scene.blockerId, replies: [], callOffers: [] }]);
  });

  it('lists the help on a blocker newest first', async () => {
    const scene = await buildHelpScene(ctx);
    const earlier = await sendReply(ctx, scene.helper, scene.blockerId);
    ctx.clock.advance(1);
    const later = await sendReply(ctx, scene.bystander, scene.blockerId);
    ctx.clock.set(TEST_NOW);

    const [summary] = await summariseHelpOnBlockers(await as(ctx, scene.coFounder), {
      blockerIds: [scene.blockerId],
    });

    expect(summary?.replies.map((fact) => fact.id)).toEqual([later, earlier]);
  });

  it('keeps the help on several blockers apart, each newest first, and answers an id given twice, twice', async () => {
    const scene = await buildHelpScene(ctx);
    const second = await postBlocker(ctx, scene.asker);
    const earlierOnFirst = await sendReply(ctx, scene.helper, scene.blockerId);
    const offerOnSecond = await offerCall(ctx, scene.helper, second.blockerId);
    ctx.clock.advance(1);
    const replyOnSecond = await sendReply(ctx, scene.bystander, second.blockerId);
    const laterOnFirst = await sendReply(ctx, scene.bystander, scene.blockerId);
    ctx.clock.set(TEST_NOW);

    const summaries = await summariseHelpOnBlockers(await as(ctx, scene.coFounder), {
      blockerIds: [scene.blockerId, second.blockerId, scene.blockerId],
    });

    const idsOf = (summary: (typeof summaries)[number] | undefined): unknown => ({
      blockerId: summary?.blockerId,
      replies: summary?.replies.map((fact) => fact.id),
      callOffers: summary?.callOffers.map((fact) => fact.id),
    });
    const onFirst = {
      blockerId: scene.blockerId,
      replies: [laterOnFirst, earlierOnFirst],
      callOffers: [],
    };
    expect(summaries.map(idsOf)).toEqual([
      onFirst,
      { blockerId: second.blockerId, replies: [replyOnSecond], callOffers: [offerOnSecond] },
      onFirst,
    ]);
  });

  it('answers an empty list with an empty list', async () => {
    const scene = await buildHelpScene(ctx);

    expect(await summariseHelpOnBlockers(await as(ctx, scene.asker), { blockerIds: [] })).toEqual(
      [],
    );
  });
});

describe('collectHelpDigestFacts', () => {
  it('reports a reply and a call offer received on an open blocker, for its asker only', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);

    const facts = await collectHelpDigestFacts(ctx, { since: LONG_AGO });

    const received = facts.received.filter((fact) => fact.blockerId === scene.blockerId);
    expect(received).toHaveLength(2);
    expect(received).toEqual(
      expect.arrayContaining([
        {
          kind: 'reply',
          id: replyId,
          blockerId: scene.blockerId,
          askerId: scene.asker.id,
          helperId: scene.helper.id,
          sentAt: ctx.clock.now(),
        },
        expect.objectContaining({ kind: 'call_offer', id: offerId, askerId: scene.asker.id }),
      ]),
    );
  });

  it('leaves out help that is older than "since", and help on a blocker that has closed', async () => {
    const old = await buildHelpScene(ctx);
    const closed = await buildHelpScene(ctx);
    await sendReply(ctx, old.helper, old.blockerId);
    await sendReply(ctx, closed.helper, closed.blockerId);
    await closeBlocker(ctx, closed.asker, closed.blockerId);

    const justAfterNow = new Date(ctx.clock.now().getTime() + 1);
    const later = await collectHelpDigestFacts(ctx, { since: justAfterNow });
    const all = await collectHelpDigestFacts(ctx, { since: LONG_AGO });

    expect(later.received.filter((fact) => fact.blockerId === old.blockerId)).toEqual([]);
    expect(all.received.filter((fact) => fact.blockerId === old.blockerId)).toHaveLength(1);
    expect(all.received.filter((fact) => fact.blockerId === closed.blockerId)).toEqual([]);
  });

  it('reports a thank-you for "This helped" and for "Yes, it helped", and none for "Yes"', async () => {
    const scene = await buildSceneWithBookedOffer();
    const plainYes = await buildSceneWithBookedOffer();
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    await markReplyHelped(askerCtx, { replyId });
    await answerDidYouTalk(askerCtx, { offerId: scene.offerId, answer: 'yes_it_helped' });
    await answerDidYouTalk(await as(ctx, plainYes.asker), {
      offerId: plainYes.offerId,
      answer: 'yes',
    });

    const facts = await collectHelpDigestFacts(ctx, { since: LONG_AGO });

    const thanks = facts.thanks.filter((fact) => fact.blockerId === scene.blockerId);
    expect(thanks).toHaveLength(2);
    expect(thanks).toEqual(
      expect.arrayContaining([
        {
          kind: 'reply_helped',
          helperId: scene.helper.id,
          blockerId: scene.blockerId,
          thankedAt: ctx.clock.now(),
        },
        expect.objectContaining({ kind: 'call_helped', helperId: scene.helper.id }),
      ]),
    );
    expect(facts.thanks.filter((fact) => fact.blockerId === plainYes.blockerId)).toEqual([]);
  });

  it('asks "Did you talk?" in the next email after a booking tap, once more after "Not yet", then drops it', async () => {
    const scene = await buildSceneWithBookedOffer();
    const askerCtx = await as(ctx, scene.asker);
    const isDue = async (): Promise<boolean> => {
      const facts = await collectHelpDigestFacts(ctx, { since: ctx.clock.now() });
      return facts.didYouTalkDue.some((fact) => fact.offerId === scene.offerId);
    };

    const afterTheTap = await isDue();
    await recordDidYouTalkAsked(ctx, { offerIds: [scene.offerId] });
    const askedOnceNoAnswer = await isDue();
    await answerDidYouTalk(askerCtx, { offerId: scene.offerId, answer: 'not_yet' });
    const afterNotYet = await isDue();
    await recordDidYouTalkAsked(ctx, { offerIds: [scene.offerId] });
    const askedTwice = await isDue();

    expect([afterTheTap, askedOnceNoAnswer, afterNotYet, askedTwice]).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });

  it('does not ask "Did you talk?" without a booking tap, after a final answer, or once closed', async () => {
    const untapped = await buildHelpScene(ctx);
    const untappedOfferId = await offerCall(ctx, untapped.helper, untapped.blockerId);
    const answered = await buildSceneWithBookedOffer();
    await answerDidYouTalk(await as(ctx, answered.asker), {
      offerId: answered.offerId,
      answer: 'did_not_happen',
    });
    const closed = await buildSceneWithBookedOffer();
    await closeBlocker(ctx, closed.asker, closed.blockerId);

    const facts = await collectHelpDigestFacts(ctx, { since: LONG_AGO });

    const dueOfferIds = facts.didYouTalkDue.map((fact) => fact.offerId);
    expect(dueOfferIds).not.toContain(untappedOfferId);
    expect(dueOfferIds).not.toContain(answered.offerId);
    expect(dueOfferIds).not.toContain(closed.offerId);
  });

  it('reports the question with its asker, helper and the time of the tap', async () => {
    const scene = await buildSceneWithBookedOffer();

    const facts = await collectHelpDigestFacts(ctx, { since: LONG_AGO });

    expect(facts.didYouTalkDue.find((fact) => fact.offerId === scene.offerId)).toEqual({
      offerId: scene.offerId,
      blockerId: scene.blockerId,
      askerId: scene.asker.id,
      helperId: scene.helper.id,
      bookingTappedAt: ctx.clock.now(),
    });
  });

  it('reports that an asker became known to a helper, once, at the first tap', async () => {
    const scene = await buildSceneWithBookedOffer();
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const firstTap = ctx.clock.now();
    ctx.clock.advance(1);
    await tapTalkMore(await as(ctx, scene.asker), { replyId });
    ctx.clock.set(TEST_NOW);

    const facts = await collectHelpDigestFacts(ctx, { since: LONG_AGO });

    expect(facts.askersRevealed.filter((fact) => fact.blockerId === scene.blockerId)).toEqual([
      {
        helperId: scene.helper.id,
        blockerId: scene.blockerId,
        askerId: scene.asker.id,
        revealedAt: firstTap,
      },
    ]);
  });

  it('reports no asker for a helper whose reply was only thanked', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    await markReplyHelped(await as(ctx, scene.asker), { replyId });

    const facts = await collectHelpDigestFacts(ctx, { since: LONG_AGO });

    expect(facts.askersRevealed.filter((fact) => fact.blockerId === scene.blockerId)).toEqual([]);
  });
});

describe('recordDidYouTalkAsked', () => {
  it('counts each offer once per email, and skips what is not an offer', async () => {
    const scene = await buildSceneWithBookedOffer();

    const counted = await recordDidYouTalkAsked(ctx, {
      offerIds: [scene.offerId, scene.offerId, randomUUID(), 'not-an-id'],
    });

    expect(counted).toBe(1);
    expect(await recordDidYouTalkAsked(ctx, { offerIds: [] })).toBe(0);
  });
});

describe('findDidYouTalkForLink', () => {
  it("gives the Confirm page the helper's first name and the answer on record, and changes nothing", async () => {
    const scene = await buildSceneWithBookedOffer();
    const link = { offerId: scene.offerId, askerId: scene.asker.id };

    const state = await findDidYouTalkForLink(ctx, link);
    const again = await findDidYouTalkForLink(ctx, link);

    expect(state).toEqual({
      offerId: scene.offerId,
      helperFirstName: firstName(scene.helper.fullName),
      currentAnswer: null,
      canStillAnswer: true,
    });
    expect(again).toEqual(state);
  });

  it('finds nothing for a link made for somebody else, or for an id that is not one', async () => {
    const scene = await buildSceneWithBookedOffer();

    const forCoFounder = await findDidYouTalkForLink(ctx, {
      offerId: scene.offerId,
      askerId: scene.coFounder.id,
    });
    const forHelper = await findDidYouTalkForLink(ctx, {
      offerId: scene.offerId,
      askerId: scene.helper.id,
    });
    const notAnId = await findDidYouTalkForLink(ctx, { offerId: 'x', askerId: scene.asker.id });

    expect([forCoFounder, forHelper, notAnId]).toEqual([null, null, null]);
  });

  it('says the link no longer acts once the blocker has closed', async () => {
    const scene = await buildSceneWithBookedOffer();
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    const state = await findDidYouTalkForLink(ctx, {
      offerId: scene.offerId,
      askerId: scene.asker.id,
    });

    expect(state?.canStillAnswer).toBe(false);
  });
});

describe('answerDidYouTalkFromLink', () => {
  it('saves the answer with nobody signed in', async () => {
    const scene = await buildSceneWithBookedOffer();
    const link = { offerId: scene.offerId, askerId: scene.asker.id };

    const answer = await answerDidYouTalkFromLink(ctx, { ...link, answer: 'yes_it_helped' });

    expect(answer).toEqual({ ok: true, value: 'yes_it_helped' });
    expect((await findDidYouTalkForLink(ctx, link))?.currentAnswer).toBe('yes_it_helped');
    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });
    expect(page.ok && page.value.myCallOffer?.wasThanked).toBe(true);
  });

  it('changes nothing when the same answer is confirmed twice', async () => {
    const scene = await buildSceneWithBookedOffer();
    const link = { offerId: scene.offerId, askerId: scene.asker.id };
    await answerDidYouTalkFromLink(ctx, { ...link, answer: 'yes_it_helped' });
    const firstTime = ctx.clock.now();
    ctx.clock.advance(3);

    const again = await answerDidYouTalkFromLink(ctx, { ...link, answer: 'yes_it_helped' });
    const facts = await collectHelpDigestFacts(ctx, { since: LONG_AGO });
    ctx.clock.set(TEST_NOW);

    expect(again).toEqual({ ok: true, value: 'yes_it_helped' });
    expect(facts.thanks.filter((fact) => fact.blockerId === scene.blockerId)).toEqual([
      expect.objectContaining({ kind: 'call_helped', thankedAt: firstTime }),
    ]);
  });

  it('lets a later link replace an earlier answer', async () => {
    const scene = await buildSceneWithBookedOffer();
    const link = { offerId: scene.offerId, askerId: scene.asker.id };
    await answerDidYouTalkFromLink(ctx, { ...link, answer: 'not_yet' });

    const later = await answerDidYouTalkFromLink(ctx, { ...link, answer: 'yes' });

    expect(later).toEqual({ ok: true, value: 'yes' });
  });

  it('no longer acts once the blocker has closed', async () => {
    const scene = await buildSceneWithBookedOffer();
    const link = { offerId: scene.offerId, askerId: scene.asker.id };
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    const answer = await answerDidYouTalkFromLink(ctx, { ...link, answer: 'yes' });

    expect(answer).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'did_you_talk_closed' },
    });
    expect((await findDidYouTalkForLink(ctx, link))?.currentAnswer).toBeNull();
  });

  it('refuses a link made for anybody but the founder who posted the blocker', async () => {
    const scene = await buildSceneWithBookedOffer();

    for (const person of [scene.coFounder, scene.helper, scene.bystander]) {
      const answer = await answerDidYouTalkFromLink(ctx, {
        offerId: scene.offerId,
        askerId: person.id,
        answer: 'yes',
      });
      expect(answer).toMatchObject({ ok: false, error: { reason: 'call_offer_not_found' } });
    }
  });

  it('refuses an answer about an offer nobody tapped to book', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);

    const answer = await answerDidYouTalkFromLink(ctx, {
      offerId,
      askerId: scene.asker.id,
      answer: 'yes',
    });

    expect(answer).toMatchObject({ ok: false, error: { reason: 'booking_tap_needed' } });
  });
});

describe('deleteExpiredHelpTexts', () => {
  // The clean-up works on every closed blocker in the database, and the tests above close some.
  // These two count what was deleted, so they get a database of their own.
  let sharedCtx: TestContext;

  beforeAll(async () => {
    sharedCtx = ctx;
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
    ctx = sharedCtx;
  });

  it('deletes the words 30 days after the blocker closed, not a day earlier, and keeps the facts', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId, { note: 'A line.' });
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    ctx.clock.advance(29);
    const tooEarly = await deleteExpiredHelpTexts(ctx);
    const stillThere = await storedReplyText(ctx, replyId);
    ctx.clock.advance(1);
    const onTheDay = await deleteExpiredHelpTexts(ctx);
    const deletedAt = ctx.clock.now();
    const secondRun = await deleteExpiredHelpTexts(ctx);
    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });
    ctx.clock.set(TEST_NOW);

    expect(tooEarly).toEqual({ replyTextsDeleted: 0, callOfferDetailsDeleted: 0 });
    expect(stillThere).not.toBeNull();
    expect(onTheDay).toEqual({ replyTextsDeleted: 1, callOfferDetailsDeleted: 1 });
    expect(secondRun).toEqual({ replyTextsDeleted: 0, callOfferDetailsDeleted: 0 });
    expect(await storedReplyText(ctx, replyId)).toBeNull();
    expect(await storedOfferNote(ctx, offerId)).toBeNull();
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(1);
    expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(1);
    expect(page.ok && page.value.myReply?.text).toEqual({ kind: 'deleted', deletedAt });
    expect(page.ok && page.value.myCallOffer?.content).toEqual({ kind: 'deleted', deletedAt });
  });

  it('leaves the words of a reply on a blocker that is still open', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);

    ctx.clock.advance(400);
    await deleteExpiredHelpTexts(ctx);
    ctx.clock.set(TEST_NOW);

    expect(await storedReplyText(ctx, replyId)).not.toBeNull();
  });
});
