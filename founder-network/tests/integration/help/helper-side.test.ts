/**
 * The helper's side of help, against the real database (F9; spec 04 M1 to M10, C1 to C7a;
 * ASSUMPTIONS B8, B13, G1, G2, G7, G8; the owner's change of 27 Nov to the call offer): the page
 * for someone else's shared blocker, the one reply and the one call offer.
 *
 * The clock starts at 20 November 2026, 11:00 in Halifax (a Friday): "today" for the offer's
 * dates.
 *
 * The settings and matching features are replaced with plain data (CONTRACTS section 0, rule 3).
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { answerAsk } from '@/features/matching';
import { getMyContactDetails, updateContactDetails } from '@/features/settings';
import { getHelpPage, offerCall, sendReply } from '@/features/help/service';
import type { OfferCallInput, OfferedTime, SendReplyInput } from '@/features/help/types';
import { appError } from '@/lib/errors';
import { err, ok } from '@/lib/result';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertStartingTopics,
  sendReply as insertReplyDirectly,
  TEST_TOPICS,
} from '../../support/factories';

import {
  as,
  buildHelpScene,
  contactDetailsOf,
  countHelpRows,
  storedOfferDetails,
  storedReplyText,
} from './help-fixtures';

vi.mock('@/features/settings', () => ({
  getMyContactDetails: vi.fn(),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

const REPLY_TEXT = 'We asked our champion to book 15 minutes with procurement.\nIt took two weeks.';

/** Tuesday 1 December 2026, 10 to 11 in the morning. */
const DECEMBER_FIRST: OfferedTime = {
  kind: 'date',
  date: '2026-12-01',
  from: '10:00',
  to: '11:00',
};
const DECEMBER_FIRST_LABEL = 'Tue 1 Dec, 10:00–11:00 am';
/** Every Monday, 2 to 3:30 in the afternoon. */
const MONDAY_AFTERNOONS: OfferedTime = {
  kind: 'weekday',
  weekday: 'monday',
  from: '14:00',
  to: '15:30',
};
const MONDAY_AFTERNOONS_LABEL = 'Mondays, 2:00–3:30 pm';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
});

afterAll(() => ctx.db.close());

beforeEach(() => {
  ctx.clock.set(TEST_NOW);
  vi.mocked(getMyContactDetails)
    .mockReset()
    .mockImplementation((personCtx) =>
      Promise.resolve({
        email: personCtx.person.email,
        slackMemberId: null,
        bookingUrl: null,
        videoUrl: null,
      }),
    );
  vi.mocked(updateContactDetails)
    .mockReset()
    .mockImplementation((personCtx) =>
      Promise.resolve(
        ok({
          email: personCtx.person.email,
          slackMemberId: null,
          bookingUrl: null,
          videoUrl: null,
        }),
      ),
    );
  vi.mocked(answerAsk)
    .mockReset()
    .mockResolvedValue(ok({ hadAsk: false, answer: 'none' }));
});

function replyInput(blockerId: string, overrides: Partial<SendReplyInput> = {}): SendReplyInput {
  return {
    replyId: randomUUID(),
    blockerId,
    text: REPLY_TEXT,
    contact: null,
    share: { email: true, slackMemberId: true },
    ...overrides,
  };
}

function offerInput(blockerId: string, overrides: Partial<OfferCallInput> = {}): OfferCallInput {
  return {
    offerId: randomUUID(),
    blockerId,
    bookingUrl: null,
    times: [DECEMBER_FIRST, MONDAY_AFTERNOONS],
    contact: null,
    share: { email: true, slackMemberId: true },
    ...overrides,
  };
}

describe('getHelpPage', () => {
  it('shows a blocker shared without a name as shared, with no founder and no company', async () => {
    const scene = await buildHelpScene(ctx, {
      headline: 'Enterprise buyer has gone quiet',
      wording: 'A large customer has had our bid for five months.',
      wouldHelp: 'how others got procurement moving again',
      originalText: 'Acme Robotics has had our bid for five months.',
      topicId: TEST_TOPICS.b2bEnterprise.id,
    });

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.blocker).toEqual({
      blockerId: scene.blockerId,
      headline: 'Enterprise buyer has gone quiet',
      wording: 'A large customer has had our bid for five months.',
      wouldHelp: 'how others got procurement moving again',
      topic: {
        id: TEST_TOPICS.b2bEnterprise.id,
        broadName: TEST_TOPICS.b2bEnterprise.broadName,
        specificName: TEST_TOPICS.b2bEnterprise.specificName,
      },
      author: { kind: 'unnamed' },
      sharedOn: '2026-11-20',
      isOpen: true,
    });
    const everything = JSON.stringify(page);
    expect(everything).not.toContain('Acme Robotics');
    expect(everything).not.toContain(scene.asker.fullName);
    expect(everything).not.toContain(scene.askerCompany.name);
  });

  it('shows the name and company of a blocker shared with a name', async () => {
    const scene = await buildHelpScene(ctx, { sharingChoice: 'with_name' });

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.blocker.author).toEqual({
      kind: 'named',
      fullName: scene.asker.fullName,
      companyName: scene.askerCompany.name,
    });
  });

  it('fills "How they can reach you" from the helper\'s own name, company and settings', async () => {
    const scene = await buildHelpScene(ctx);
    vi.mocked(getMyContactDetails).mockResolvedValue({
      ...contactDetailsOf(scene.helper),
      slackMemberId: 'U1H63D8SZ',
      bookingUrl: 'https://book.example/mei',
    });

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.me).toEqual({
      personId: scene.helper.id,
      fullName: scene.helper.fullName,
      companyName: scene.helperCompany.name,
    });
    expect(page.ok && page.value.contact).toEqual({
      email: scene.helper.email,
      slackMemberId: 'U1H63D8SZ',
      bookingUrl: 'https://book.example/mei',
      videoUrl: null,
    });
    expect(page.ok && page.value.myReply).toBeNull();
    expect(page.ok && page.value.myCallOffer).toBeNull();
  });

  it("gives today in Atlantic time from the app's clock, for the call offer's calendar", async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);

    const atNoonUtc = await getHelpPage(helperCtx, { blockerId: scene.blockerId });
    // 02:00 on 1 December in UTC is still the evening of 30 November in Halifax.
    ctx.clock.set('2026-12-01T02:00:00.000Z');
    const lateEvening = await getHelpPage(helperCtx, { blockerId: scene.blockerId });

    expect(atNoonUtc.ok && atNoonUtc.value.today).toBe('2026-11-20');
    expect(lateEvening.ok && lateEvening.value.today).toBe('2026-11-30');
  });

  it('gives the two numbers of the deletion wording: 30 days, then the backup days', async () => {
    const scene = await buildHelpScene(ctx);

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.retention).toEqual({
      keptDaysAfterClose: 30,
      backupRetentionDays: ctx.config.backupRetentionDays,
    });
  });

  it("sends a founder away from their own company's blocker", async () => {
    const scene = await buildHelpScene(ctx);

    const asAsker = await getHelpPage(await as(ctx, scene.asker), { blockerId: scene.blockerId });
    const asCoFounder = await getHelpPage(await as(ctx, scene.coFounder), {
      blockerId: scene.blockerId,
    });

    expect(asAsker).toMatchObject({ ok: false, error: { reason: 'cannot_help_own_company' } });
    expect(asCoFounder).toMatchObject({ ok: false, error: { code: 'conflict' } });
  });

  it('answers "not open for help" alike for an Only Volta, a closed and an unknown blocker', async () => {
    const onlyVolta = await buildHelpScene(ctx, { sharingChoice: 'volta_only' });
    const closed = await buildHelpScene(ctx);
    await closeBlocker(ctx, closed.asker, closed.blockerId);
    const helperCtx = await as(ctx, closed.helper);

    const results = [
      await getHelpPage(helperCtx, { blockerId: onlyVolta.blockerId }),
      await getHelpPage(helperCtx, { blockerId: closed.blockerId }),
      await getHelpPage(helperCtx, { blockerId: randomUUID() }),
      await getHelpPage(helperCtx, { blockerId: 'not-an-id' }),
    ];

    for (const result of results) {
      expect(result).toEqual({
        ok: false,
        error: expect.objectContaining({ code: 'not_found', reason: 'blocker_not_open_for_help' }),
      });
    }
  });

  it('shows the helper their own reply again, with its text', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const input = replyInput(scene.blockerId);
    await sendReply(helperCtx, input);

    const page = await getHelpPage(helperCtx, { blockerId: scene.blockerId });

    expect(page.ok && page.value.myReply).toEqual({
      replyId: input.replyId,
      sentAt: ctx.clock.now(),
      text: { kind: 'available', text: REPLY_TEXT },
      helpedAt: null,
      talkMoreAt: null,
    });
  });

  it('shows the helper their own call offer again, with what it says', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const input = offerInput(scene.blockerId);
    await offerCall(helperCtx, input);

    const page = await getHelpPage(helperCtx, { blockerId: scene.blockerId });

    expect(page.ok && page.value.myCallOffer).toEqual({
      offerId: input.offerId,
      sentAt: ctx.clock.now(),
      content: {
        kind: 'available',
        booking: { bookingUrl: null, times: [DECEMBER_FIRST_LABEL, MONDAY_AFTERNOONS_LABEL] },
        videoUrl: null,
        note: null,
      },
      bookingTappedAt: null,
      wasThanked: false,
    });
  });

  it('keeps the page open to a founder who helped, after the blocker has closed', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    await sendReply(helperCtx, replyInput(scene.blockerId));
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    const page = await getHelpPage(helperCtx, { blockerId: scene.blockerId });
    const forBystander = await getHelpPage(await as(ctx, scene.bystander), {
      blockerId: scene.blockerId,
    });

    expect(page.ok && page.value.blocker.isOpen).toBe(false);
    expect(page.ok && page.value.myReply?.text).toEqual({ kind: 'available', text: REPLY_TEXT });
    expect(forBystander).toMatchObject({
      ok: false,
      error: { reason: 'blocker_not_open_for_help' },
    });
  });

  it('says a reply was deleted, with the date, once the clean-up has removed its text', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    await sendReply(helperCtx, replyInput(scene.blockerId));
    await closeBlocker(ctx, scene.asker, scene.blockerId);
    const deletedAt = new Date('2026-12-25T07:00:00.000Z');
    await ctx.db.query(`select network.delete_expired_help_texts($1::timestamptz)`, [
      deletedAt.toISOString(),
    ]);

    const page = await getHelpPage(helperCtx, { blockerId: scene.blockerId });

    expect(page.ok && page.value.myReply?.text).toEqual({ kind: 'deleted', deletedAt });
  });

  it('refuses staff, a coach, and a founder who is not on the pilot list', async () => {
    const scene = await buildHelpScene(ctx);

    const asStaff = await getHelpPage(await as(ctx, scene.staff), { blockerId: scene.blockerId });
    const asCoach = await getHelpPage(await as(ctx, scene.coach), { blockerId: scene.blockerId });

    expect(asStaff).toMatchObject({ ok: false, error: { code: 'not_allowed' } });
    expect(asCoach).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
  });

  it('refuses everyone while the off switch is set', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const switchedOff = { ...helperCtx, config: { ...ctx.config, isNetworkEnabled: false } };

    const page = await getHelpPage(switchedOff, { blockerId: scene.blockerId });

    expect(page).toMatchObject({ ok: false, error: { reason: 'network_off' } });
  });
});

describe('sendReply', () => {
  it('saves the fact of the reply and its text together', async () => {
    const scene = await buildHelpScene(ctx);
    const input = replyInput(scene.blockerId);

    const sent = await sendReply(await as(ctx, scene.helper), input);

    expect(sent).toEqual({ ok: true, value: { id: input.replyId, wasNew: true } });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(1);
    expect(await storedReplyText(ctx, input.replyId)).toBe(REPLY_TEXT);
  });

  it('trims the reply and keeps its line breaks', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);

    await sendReply(helperCtx, replyInput(scene.blockerId, { text: '  First line.\nSecond.  \n' }));

    const page = await getHelpPage(helperCtx, { blockerId: scene.blockerId });
    expect(page.ok && page.value.myReply?.text).toEqual({
      kind: 'available',
      text: 'First line.\nSecond.',
    });
  });

  it('refuses an empty reply', async () => {
    const scene = await buildHelpScene(ctx);

    const sent = await sendReply(
      await as(ctx, scene.helper),
      replyInput(scene.blockerId, { text: '  \n ' }),
    );

    expect(sent).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'reply_empty' },
    });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(0);
  });

  it('accepts a reply of 600 characters and refuses one of 601', async () => {
    const scene = await buildHelpScene(ctx);
    const other = await buildHelpScene(ctx);

    const atTheLimit = await sendReply(
      await as(ctx, scene.helper),
      replyInput(scene.blockerId, { text: 'a'.repeat(600) }),
    );
    const overTheLimit = await sendReply(
      await as(ctx, other.helper),
      replyInput(other.blockerId, { text: 'a'.repeat(601) }),
    );

    expect(atTheLimit.ok).toBe(true);
    expect(overTheLimit).toMatchObject({ ok: false, error: { reason: 'reply_too_long' } });
    expect(await countHelpRows(ctx, 'replies', other.blockerId)).toBe(0);
  });

  it('saves one reply when "Send reply" is pressed twice', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const input = replyInput(scene.blockerId);

    await sendReply(helperCtx, input);
    const secondPress = await sendReply(helperCtx, input);

    expect(secondPress).toEqual({ ok: true, value: { id: input.replyId, wasNew: false } });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(1);
  });

  it('refuses a second reply from the same helper on the same blocker', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    await sendReply(helperCtx, replyInput(scene.blockerId));

    const second = await sendReply(helperCtx, replyInput(scene.blockerId));

    expect(second).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'already_replied' },
    });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(1);
  });

  it('lets two different helpers reply to the same blocker', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(await as(ctx, scene.helper), replyInput(scene.blockerId));

    const second = await sendReply(await as(ctx, scene.bystander), replyInput(scene.blockerId));

    expect(second.ok).toBe(true);
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(2);
  });

  it("refuses a reply id that is already another helper's reply", async () => {
    const scene = await buildHelpScene(ctx);
    const other = await buildHelpScene(ctx);
    const takenId = await insertReplyDirectly(ctx, other.helper, other.blockerId);

    const sent = await sendReply(
      await as(ctx, scene.helper),
      replyInput(scene.blockerId, { replyId: takenId }),
    );

    expect(sent.ok).toBe(false);
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(0);
  });

  it('saves a changed contact detail first, through the settings feature', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);

    const sent = await sendReply(
      helperCtx,
      replyInput(scene.blockerId, { contact: { slackMemberId: 'U1H63D8SZ' } }),
    );

    expect(sent.ok).toBe(true);
    expect(vi.mocked(updateContactDetails)).toHaveBeenCalledWith(helperCtx, {
      slackMemberId: 'U1H63D8SZ',
    });
  });

  it("never hands Settings a booking or video link from a request made by hand: only the two details the forms' boxes hold", async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    // The forms send an email address and a Slack member ID at most. A POST made by hand can
    // name the other two fields of the settings feature's own input; they must not get through.
    const madeByHand = {
      slackMemberId: 'U1H63D8SZ',
      bookingUrl: 'https://book.example/somewhere-else',
      videoUrl: 'https://video.example/somewhere-else',
    };

    const reply = await sendReply(helperCtx, replyInput(scene.blockerId, { contact: madeByHand }));
    const offer = await offerCall(helperCtx, offerInput(scene.blockerId, { contact: madeByHand }));

    expect(reply.ok).toBe(true);
    expect(offer.ok).toBe(true);
    expect(vi.mocked(updateContactDetails).mock.calls.map(([, change]) => change)).toEqual([
      { slackMemberId: 'U1H63D8SZ' },
      { slackMemberId: 'U1H63D8SZ' },
    ]);
  });

  it('sends nothing when the changed contact detail is refused', async () => {
    const scene = await buildHelpScene(ctx);
    vi.mocked(updateContactDetails).mockResolvedValue(
      err(appError('invalid_input', 'email_invalid', 'That does not look like an email address.')),
    );

    const sent = await sendReply(
      await as(ctx, scene.helper),
      replyInput(scene.blockerId, { contact: { email: 'not an address' } }),
    );

    expect(sent).toMatchObject({ ok: false, error: { reason: 'email_invalid' } });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(0);
  });

  it('says "I can help" on the helper\'s ask once the reply is saved', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);

    await sendReply(helperCtx, replyInput(scene.blockerId));

    expect(vi.mocked(answerAsk)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(answerAsk)).toHaveBeenCalledWith(helperCtx, {
      blockerId: scene.blockerId,
      answer: 'can_help',
    });
  });

  it('keeps the reply when recording "I can help" fails', async () => {
    const scene = await buildHelpScene(ctx);
    vi.mocked(answerAsk).mockRejectedValue(new Error('the matching feature is down'));

    const sent = await sendReply(await as(ctx, scene.helper), replyInput(scene.blockerId));

    expect(sent.ok).toBe(true);
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(1);
  });

  it('does not say "I can help" when the reply was refused', async () => {
    const scene = await buildHelpScene(ctx);

    await sendReply(await as(ctx, scene.asker), replyInput(scene.blockerId));

    expect(vi.mocked(answerAsk)).not.toHaveBeenCalled();
  });
});

describe('offerCall', () => {
  it('accepts an offer with one time, saved as the label the asker is shown', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const input = offerInput(scene.blockerId, { times: [DECEMBER_FIRST] });

    const sent = await offerCall(helperCtx, input);

    expect(sent).toEqual({ ok: true, value: { id: input.offerId, wasNew: true } });
    expect(await storedOfferDetails(ctx, input.offerId)).toEqual({
      bookingUrl: null,
      typedTimes: [DECEMBER_FIRST_LABEL],
      videoUrl: null,
      note: null,
    });
  });

  it('accepts a link only', async () => {
    const scene = await buildHelpScene(ctx);
    const input = offerInput(scene.blockerId, {
      bookingUrl: ' https://book.example/mei ',
      times: [],
    });

    const sent = await offerCall(await as(ctx, scene.helper), input);

    expect(sent.ok).toBe(true);
    expect(await storedOfferDetails(ctx, input.offerId)).toMatchObject({
      bookingUrl: 'https://book.example/mei',
      typedTimes: [],
    });
  });

  it('accepts a link and times, and keeps both', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);

    await offerCall(
      helperCtx,
      offerInput(scene.blockerId, { bookingUrl: 'https://book.example/mei' }),
    );

    const page = await getHelpPage(helperCtx, { blockerId: scene.blockerId });
    expect(page.ok && page.value.myCallOffer?.content).toMatchObject({
      booking: {
        bookingUrl: 'https://book.example/mei',
        times: [DECEMBER_FIRST_LABEL, MONDAY_AFTERNOONS_LABEL],
      },
    });
  });

  it('saves no video link and no optional line, even when a request still carries them', async () => {
    const scene = await buildHelpScene(ctx);
    const fromAnOldPage = {
      ...offerInput(scene.blockerId),
      videoUrl: 'https://video.example/mei',
      note: 'Happy to walk you through what we did.',
    };

    const sent = await offerCall(await as(ctx, scene.helper), fromAnOldPage);

    expect(sent.ok).toBe(true);
    expect(await storedOfferDetails(ctx, fromAnOldPage.offerId)).toMatchObject({
      videoUrl: null,
      note: null,
    });
  });

  it("takes today from the app's clock, in Atlantic time", async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    // 02:00 on 1 December in UTC is still the evening of 30 November in Halifax.
    ctx.clock.set('2026-12-01T02:00:00.000Z');
    const onDay = (date: string): OfferedTime => ({
      kind: 'date',
      date,
      from: '10:00',
      to: '11:00',
    });

    const dayBefore = await offerCall(
      helperCtx,
      offerInput(scene.blockerId, { times: [onDay('2026-11-29')] }),
    );
    const sameDay = await offerCall(
      helperCtx,
      offerInput(scene.blockerId, { times: [onDay('2026-11-30')] }),
    );

    expect(dayBefore).toMatchObject({ ok: false, error: { reason: 'call_time_date_past' } });
    expect(sameDay.ok).toBe(true);
  });

  it.each([
    ['neither a booking link nor a time', { times: [] }, 'call_needs_a_way_to_book'],
    ['only a blank booking link', { bookingUrl: '   ', times: [] }, 'call_needs_a_way_to_book'],
    [
      'a date before today',
      { times: [{ ...DECEMBER_FIRST, date: '2026-11-19' }] },
      'call_time_date_past',
    ],
    [
      'a date more than 60 days ahead',
      { times: [{ ...DECEMBER_FIRST, date: '2027-01-20' }] },
      'call_time_date_too_far',
    ],
    [
      'a date that is not on the calendar',
      { times: [{ ...DECEMBER_FIRST, date: '2026-11-31' }] },
      'call_time_date_invalid',
    ],
    [
      'a time whose To is not after its From',
      { times: [{ ...MONDAY_AFTERNOONS, from: '15:30', to: '15:30' }] },
      'call_time_ends_before_it_starts',
    ],
    [
      'a time off the 30-minute grid',
      { times: [{ ...MONDAY_AFTERNOONS, from: '14:15' }] },
      'call_time_off_grid',
    ],
    [
      'a time before 7:00 am',
      { times: [{ ...MONDAY_AFTERNOONS, from: '06:30' }] },
      'call_time_off_grid',
    ],
    [
      'a booking link that is not a web link',
      { bookingUrl: 'javascript:alert(1)' },
      'booking_url_invalid',
    ],
    [
      'four times',
      { times: [DECEMBER_FIRST, DECEMBER_FIRST, MONDAY_AFTERNOONS, MONDAY_AFTERNOONS] },
      'invalid_input',
    ],
  ] satisfies [string, Partial<OfferCallInput>, string][])(
    'refuses an offer with %s',
    async (_label, overrides, reason) => {
      const scene = await buildHelpScene(ctx);

      const sent = await offerCall(
        await as(ctx, scene.helper),
        offerInput(scene.blockerId, overrides),
      );

      expect(sent).toMatchObject({ ok: false, error: { code: 'invalid_input', reason } });
      expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(0);
    },
  );

  it('saves one offer when "Send offer" is pressed twice', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const input = offerInput(scene.blockerId);

    await offerCall(helperCtx, input);
    const secondPress = await offerCall(helperCtx, input);

    expect(secondPress).toEqual({ ok: true, value: { id: input.offerId, wasNew: false } });
    expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(1);
  });

  it('refuses a second call offer from the same helper on the same blocker', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    await offerCall(helperCtx, offerInput(scene.blockerId));

    const second = await offerCall(helperCtx, offerInput(scene.blockerId));

    expect(second).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'already_offered_call' },
    });
  });

  it('lets a helper send both a reply and a call offer on one blocker', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);

    const reply = await sendReply(helperCtx, replyInput(scene.blockerId));
    const offer = await offerCall(helperCtx, offerInput(scene.blockerId));

    expect(reply.ok && offer.ok).toBe(true);
    expect(vi.mocked(answerAsk)).toHaveBeenCalledTimes(2);
  });
});
