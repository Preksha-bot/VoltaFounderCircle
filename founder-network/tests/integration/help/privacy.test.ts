/**
 * The privacy rules the help feature must keep, each tried as the wrong person (privacy rules 2,
 * 4 and 6; spec 08 P5 to P12; spec 04 M19, M20; ASSUMPTIONS G13, G15; Laura 20 Nov, L2).
 *
 * Privacy rule 4 as it now stands: the words of a reply and of a call offer are read by the
 * helper, the founder who posted the blocker and Volta staff; never by a coach, a co-founder or
 * another founder. `staff-side.test.ts` has the staff function's own tests.
 *
 * Every test goes through the service's public functions, as a page or an action would.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runAs } from '@/db/actor';
import { answerAsk } from '@/features/matching';
import {
  answerDidYouTalk,
  answerDidYouTalkFromLink,
  collectHelpDigestFacts,
  deleteExpiredHelpTexts,
  findDidYouTalkForLink,
  getHelpInFullForStaff,
  getHelpPage,
  getRepliesAndOffers,
  listMyDidYouTalkQuestions,
  markReplyHelped,
  offerCall,
  recordBookingTap,
  recordDidYouTalkAsked,
  sendReply,
  summariseHelpOnBlockers,
  tapTalkMore,
} from '@/features/help/service';
import { ok } from '@/lib/result';

import { createTestContext, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCompany,
  insertFounder,
  insertStartingTopics,
  offerCall as insertOfferDirectly,
  sendReply as insertReplyDirectly,
  type TestPerson,
} from '../../support/factories';

import {
  as,
  buildHelpScene,
  countHelpRows,
  createRecordingLogger,
  storedOfferDetails,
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

/** Words that appear nowhere else in the test data, so finding them anywhere is a leak. */
const SECRET_REPLY = 'Zebrafinch-reply: we got procurement moving with a one-page summary.';
const SECRET_NOTE = 'Quokka-note: call me on the old number.';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
});

afterAll(() => ctx.db.close());

beforeEach(() => {
  vi.mocked(answerAsk)
    .mockReset()
    .mockResolvedValue(ok({ hadAsk: false, answer: 'none' }));
});

interface SceneWithHelp extends HelpScene {
  readonly replyId: string;
  readonly offerId: string;
}

/** A scene whose helper has sent a reply and a call offer, both carrying the secret words. */
async function buildSceneWithHelp(): Promise<SceneWithHelp> {
  const scene = await buildHelpScene(ctx);
  const replyId = await insertReplyDirectly(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
  const offerId = await insertOfferDirectly(ctx, scene.helper, scene.blockerId, {
    note: SECRET_NOTE,
  });
  return { ...scene, replyId, offerId };
}

/** Calls every service function a signed-in person can reach, and returns all they gave back. */
async function everythingServedTo(person: TestPerson, scene: SceneWithHelp): Promise<string> {
  const personCtx = await as(ctx, person);
  const { blockerId, replyId, offerId } = scene;
  return JSON.stringify([
    await getHelpPage(personCtx, { blockerId }),
    await getRepliesAndOffers(personCtx, { blockerId }),
    await summariseHelpOnBlockers(personCtx, { blockerIds: [blockerId] }),
    await listMyDidYouTalkQuestions(personCtx),
    await markReplyHelped(personCtx, { replyId }),
    await tapTalkMore(personCtx, { replyId }),
    await recordBookingTap(personCtx, { offerId }),
    await answerDidYouTalk(personCtx, { offerId, answer: 'yes' }),
    await getHelpInFullForStaff(personCtx, { blockerId }),
  ]);
}

describe('what is stored', () => {
  it('stores a reply as the helper wrote it: plain text, nothing encrypted (L2)', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = randomUUID();

    await sendReply(await as(ctx, scene.helper), {
      replyId,
      blockerId: scene.blockerId,
      text: `  ${SECRET_REPLY}  `,
      contact: null,
      share: { email: true, slackMemberId: true },
    });

    expect(await storedReplyText(ctx, replyId)).toBe(SECRET_REPLY);
  });

  it('stores words that look like SQL exactly as written: they are only ever a parameter', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const replyId = randomUUID();
    const offerId = randomUUID();
    const reply = `It's "fine"'); drop table network.replies; -- $1 %s\nSecond line.`;
    const bookingUrl = `https://book.example/x');delete-from-network.call_offers;--$5`;

    const sentReply = await sendReply(helperCtx, {
      replyId,
      blockerId: scene.blockerId,
      text: reply,
      contact: null,
      share: { email: true, slackMemberId: true },
    });
    const sentOffer = await offerCall(helperCtx, {
      offerId,
      blockerId: scene.blockerId,
      bookingUrl,
      times: [{ kind: 'weekday', weekday: 'tuesday', from: '14:00', to: '15:00' }],
      contact: null,
      share: { email: true, slackMemberId: true },
    });

    expect(sentReply).toMatchObject({ ok: true, value: { wasNew: true } });
    expect(sentOffer).toMatchObject({ ok: true, value: { wasNew: true } });
    expect(await storedReplyText(ctx, replyId)).toBe(reply);
    expect(await storedOfferDetails(ctx, offerId)).toMatchObject({
      bookingUrl,
      typedTimes: ['Tuesdays, 2:00–3:00 pm'],
    });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(1);
    expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(1);
  });

  it('says a reply on record with no words is missing, and logs its id and no word', async () => {
    const scene = await buildSceneWithHelp();
    // No path of the app leaves a reply without its words and without a deletion date: the text
    // row is taken away here, as the service, to stand in for a broken save.
    await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query(`delete from network.reply_texts where reply_id = $1`, [scene.replyId]),
    );
    const logger = createRecordingLogger();

    const view = await getRepliesAndOffers(
      { ...(await as(ctx, scene.asker)), logger },
      { blockerId: scene.blockerId },
    );

    expect(view.ok && view.value.viewer === 'asker' && view.value.replies[0]?.text).toEqual({
      kind: 'missing',
    });
    expect(logger.lines.join('\n')).toContain(scene.replyId);
    expect(logger.lines.join('\n')).not.toContain('Zebrafinch');
  });

  it("never writes the words of a reply or a call offer's details into a log line", async () => {
    const scene = await buildHelpScene(ctx);
    const logger = createRecordingLogger();
    const helperCtx = { ...(await as(ctx, scene.helper)), logger };
    vi.mocked(answerAsk).mockRejectedValue(new Error(`boom ${SECRET_REPLY}`));

    await sendReply(helperCtx, {
      replyId: randomUUID(),
      blockerId: scene.blockerId,
      text: SECRET_REPLY,
      contact: null,
      share: { email: true, slackMemberId: true },
    });
    await offerCall(helperCtx, {
      offerId: randomUUID(),
      blockerId: scene.blockerId,
      bookingUrl: 'https://book.example/Quokka-room',
      times: [],
      contact: null,
      share: { email: true, slackMemberId: true },
    });

    expect(logger.lines).toHaveLength(2);
    const logged = logger.lines.join('\n');
    expect(logged).toContain(scene.blockerId);
    expect(logged).not.toContain('Zebrafinch');
    expect(logged).not.toContain('Quokka');
    expect(logged).not.toContain(scene.helper.email);
  });

  it('never puts the words into an error a founder is shown', async () => {
    const scene = await buildHelpScene(ctx);

    const refused = await sendReply(await as(ctx, scene.asker), {
      replyId: randomUUID(),
      blockerId: scene.blockerId,
      text: SECRET_REPLY,
      contact: null,
      share: { email: true, slackMemberId: true },
    });

    expect(refused.ok).toBe(false);
    expect(JSON.stringify(refused)).not.toContain('Zebrafinch');
  });
});

describe('who can obtain the words of a reply or a call offer', () => {
  it('gives them to the helper and to the founder who posted the blocker', async () => {
    const scene = await buildSceneWithHelp();

    const forHelper = await everythingServedTo(scene.helper, scene);
    const forAsker = await everythingServedTo(scene.asker, scene);

    for (const served of [forHelper, forAsker]) {
      expect(served).toContain('Zebrafinch');
      expect(served).toContain('Quokka');
    }
  });

  it('gives them to Volta staff, through the staff function and no other (L2)', async () => {
    const scene = await buildSceneWithHelp();
    const staffCtx = await as(ctx, scene.staff);
    const { blockerId, replyId, offerId } = scene;

    const throughFoundersFunctions = JSON.stringify([
      await getHelpPage(staffCtx, { blockerId }),
      await getRepliesAndOffers(staffCtx, { blockerId }),
      await summariseHelpOnBlockers(staffCtx, { blockerIds: [blockerId] }),
      await listMyDidYouTalkQuestions(staffCtx),
      await tapTalkMore(staffCtx, { replyId }),
      await recordBookingTap(staffCtx, { offerId }),
    ]);
    const throughStaffFunction = JSON.stringify(
      await getHelpInFullForStaff(staffCtx, { blockerId }),
    );

    expect(throughFoundersFunctions).not.toContain('Zebrafinch');
    expect(throughFoundersFunctions).not.toContain('Quokka');
    expect(throughStaffFunction).toContain('Zebrafinch');
    expect(throughStaffFunction).toContain('Quokka');
  });

  it.each(['coach', 'coFounder', 'bystander'] as const)(
    'gives none of them to %s, through any service function',
    async (who) => {
      const scene = await buildSceneWithHelp();

      const served = await everythingServedTo(scene[who], scene);

      expect(served).not.toContain('Zebrafinch');
      expect(served).not.toContain('Quokka');
    },
  );

  it('gives none of them to a co-founder of the helper, and no sign that the helper helped', async () => {
    const scene = await buildSceneWithHelp();
    const helpersCoFounder = await insertFounder(ctx, scene.helperCompany);

    const served = await everythingServedTo(helpersCoFounder, scene);

    expect(served).not.toContain('Zebrafinch');
    expect(served).not.toContain('Quokka');
    expect(served).not.toContain(scene.helper.fullName);
    expect(served).not.toContain(scene.helper.id);
    expect(served).not.toContain(scene.replyId);
    expect(served).not.toContain(scene.offerId);
  });

  it('gives none of them to a founder who is not on the pilot list', async () => {
    const scene = await buildSceneWithHelp();
    const offPilot = await insertFounder(ctx, scene.askerCompany, { onPilotList: false });

    const served = await everythingServedTo(offPilot, scene);

    expect(served).not.toContain('Zebrafinch');
    expect(served).not.toContain('Quokka');
  });

  it('shows a co-founder of the asker that help came, and from whom, and nothing else', async () => {
    const scene = await buildSceneWithHelp();
    const helper = {
      personId: scene.helper.id,
      fullName: scene.helper.fullName,
      companyName: scene.helperCompany.name,
    };

    const view = await getRepliesAndOffers(await as(ctx, scene.coFounder), {
      blockerId: scene.blockerId,
    });

    expect(view).toEqual({
      ok: true,
      value: {
        viewer: 'co_founder',
        blockerId: scene.blockerId,
        replies: [{ id: scene.replyId, helper, sentAt: ctx.clock.now() }],
        callOffers: [{ id: scene.offerId, helper, sentAt: ctx.clock.now() }],
      },
    });
  });

  it('gives none of them to the weekly email, the Confirm page or the jobs', async () => {
    const scene = await buildSceneWithHelp();
    const askerCtx = await as(ctx, scene.asker);
    await markReplyHelped(askerCtx, { replyId: scene.replyId });
    await tapTalkMore(askerCtx, { replyId: scene.replyId });
    await recordBookingTap(askerCtx, { offerId: scene.offerId });
    const link = { offerId: scene.offerId, askerId: scene.asker.id };

    const served = JSON.stringify([
      await collectHelpDigestFacts(ctx, { since: new Date('2026-01-01T00:00:00.000Z') }),
      await findDidYouTalkForLink(ctx, link),
      await answerDidYouTalkFromLink(ctx, { ...link, answer: 'yes_it_helped' }),
      await recordDidYouTalkAsked(ctx, { offerIds: [scene.offerId] }),
      await deleteExpiredHelpTexts(ctx),
    ]);

    expect(served).not.toContain('Zebrafinch');
    expect(served).not.toContain('Quokka');
    expect(served).not.toContain(scene.helper.email);
    expect(served).not.toContain(scene.asker.fullName);
  });
});

describe('two helpers on one blocker (L3: two founders are asked over a month)', () => {
  const FIRST_REPLY = 'Zebrafinch-reply: the first helper.';
  const SECOND_REPLY = 'Okapi-reply: the second helper.';
  const SECOND_NOTE = 'Narwhal-note: the second helper.';

  /** One blocker with a reply from each of two helpers of different companies. */
  async function buildSceneWithTwoHelpers(): Promise<
    HelpScene & { readonly firstReplyId: string; readonly secondReplyId: string }
  > {
    const scene = await buildHelpScene(ctx);
    const firstReplyId = await insertReplyDirectly(ctx, scene.helper, scene.blockerId, FIRST_REPLY);
    const secondReplyId = await insertReplyDirectly(
      ctx,
      scene.bystander,
      scene.blockerId,
      SECOND_REPLY,
    );
    await insertOfferDirectly(ctx, scene.bystander, scene.blockerId, { note: SECOND_NOTE });
    return { ...scene, firstReplyId, secondReplyId };
  }

  it('shows each helper their own reply and nothing of the other helper', async () => {
    const scene = await buildSceneWithTwoHelpers();

    const firstPage = await getHelpPage(await as(ctx, scene.helper), {
      blockerId: scene.blockerId,
    });
    const secondPage = await getHelpPage(await as(ctx, scene.bystander), {
      blockerId: scene.blockerId,
    });

    expect(firstPage.ok && firstPage.value.myReply).toMatchObject({
      replyId: scene.firstReplyId,
      text: { kind: 'available', text: FIRST_REPLY },
    });
    expect(firstPage.ok && firstPage.value.myCallOffer).toBeNull();
    expect(secondPage.ok && secondPage.value.myReply).toMatchObject({
      replyId: scene.secondReplyId,
      text: { kind: 'available', text: SECOND_REPLY },
    });
    const forFirst = JSON.stringify(firstPage);
    const forSecond = JSON.stringify(secondPage);
    for (const leak of ['Okapi', 'Narwhal', scene.bystander.fullName, scene.bystander.id]) {
      expect(forFirst).not.toContain(leak);
    }
    for (const leak of ['Zebrafinch', scene.helper.fullName, scene.helper.id]) {
      expect(forSecond).not.toContain(leak);
    }
  });

  it('gives neither helper the other one through any service function', async () => {
    const scene = await buildSceneWithTwoHelpers();
    const firstCtx = await as(ctx, scene.helper);

    const served = JSON.stringify([
      await getRepliesAndOffers(firstCtx, { blockerId: scene.blockerId }),
      await summariseHelpOnBlockers(firstCtx, { blockerIds: [scene.blockerId] }),
      await markReplyHelped(firstCtx, { replyId: scene.secondReplyId }),
      await tapTalkMore(firstCtx, { replyId: scene.secondReplyId }),
      await getHelpInFullForStaff(firstCtx, { blockerId: scene.blockerId }),
    ]);

    expect(served).not.toContain('Okapi');
    expect(served).not.toContain('Narwhal');
    expect(served).not.toContain(scene.bystander.fullName);
  });

  it('shows the founder who asked both replies, each under its own helper', async () => {
    const scene = await buildSceneWithTwoHelpers();

    const view = await getRepliesAndOffers(await as(ctx, scene.asker), {
      blockerId: scene.blockerId,
    });

    const replies = view.ok && view.value.viewer === 'asker' ? view.value.replies : [];
    expect(replies).toHaveLength(2);
    expect(replies.find((reply) => reply.replyId === scene.firstReplyId)).toMatchObject({
      helper: { personId: scene.helper.id },
      text: { kind: 'available', text: FIRST_REPLY },
    });
    expect(replies.find((reply) => reply.replyId === scene.secondReplyId)).toMatchObject({
      helper: { personId: scene.bystander.id },
      text: { kind: 'available', text: SECOND_REPLY },
    });
  });
});

describe('who asked', () => {
  it('is not told to the helper before the asker taps "Talk more" or taps to book', async () => {
    const scene = await buildSceneWithHelp();

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.revealedAsker).toBeNull();
    expect(page.ok && page.value.blocker.author).toEqual({ kind: 'unnamed' });
    const everything = JSON.stringify(page);
    expect(everything).not.toContain(scene.asker.fullName);
    expect(everything).not.toContain(scene.askerCompany.name);
    expect(everything).not.toContain(scene.asker.id);
  });

  it('is not told by "This helped", which is not an opt-in', async () => {
    const scene = await buildSceneWithHelp();
    await markReplyHelped(await as(ctx, scene.asker), { replyId: scene.replyId });

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.myReply?.helpedAt).not.toBeNull();
    expect(page.ok && page.value.revealedAsker).toBeNull();
  });

  it('is told to the helper once the asker tapped "Talk more"', async () => {
    const scene = await buildSceneWithHelp();
    await tapTalkMore(await as(ctx, scene.asker), { replyId: scene.replyId });

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.revealedAsker).toEqual({
      fullName: scene.asker.fullName,
      companyName: scene.askerCompany.name,
      revealedAt: ctx.clock.now(),
    });
  });

  it('is told to the helper once the asker tapped to book', async () => {
    const scene = await buildSceneWithHelp();
    await recordBookingTap(await as(ctx, scene.asker), { offerId: scene.offerId });

    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });

    expect(page.ok && page.value.revealedAsker).toMatchObject({
      fullName: scene.asker.fullName,
      companyName: scene.askerCompany.name,
    });
  });

  it('is told to that one helper only: another helper on the same blocker learns nothing', async () => {
    const scene = await buildSceneWithHelp();
    await insertReplyDirectly(ctx, scene.bystander, scene.blockerId, 'Another reply.');
    await tapTalkMore(await as(ctx, scene.asker), { replyId: scene.replyId });

    const page = await getHelpPage(await as(ctx, scene.bystander), { blockerId: scene.blockerId });

    expect(page.ok && page.value.revealedAsker).toBeNull();
    expect(JSON.stringify(page)).not.toContain(scene.asker.fullName);
  });

  it('is not told to a founder who has not helped on the blocker', async () => {
    const scene = await buildSceneWithHelp();
    await tapTalkMore(await as(ctx, scene.asker), { replyId: scene.replyId });
    const strangerCompany = await insertCompany(ctx);
    const stranger = await insertFounder(ctx, strangerCompany);

    const page = await getHelpPage(await as(ctx, stranger), { blockerId: scene.blockerId });

    expect(page.ok && page.value.revealedAsker).toBeNull();
  });
});

describe('who may send help, and on what', () => {
  /** Tries both kinds of help as one person and returns the two refusals' reasons. */
  async function tryToHelp(person: TestPerson, blockerId: string): Promise<(string | null)[]> {
    const personCtx = await as(ctx, person);
    const reply = await sendReply(personCtx, {
      replyId: randomUUID(),
      blockerId,
      text: SECRET_REPLY,
      contact: null,
      share: { email: true, slackMemberId: true },
    });
    const offer = await offerCall(personCtx, {
      offerId: randomUUID(),
      blockerId,
      bookingUrl: 'https://book.example/mei',
      times: [],
      contact: null,
      share: { email: true, slackMemberId: true },
    });
    return [reply, offer].map((result) => (result.ok ? null : result.error.reason));
  }

  async function expectNothingSaved(blockerId: string): Promise<void> {
    expect(await countHelpRows(ctx, 'replies', blockerId)).toBe(0);
    expect(await countHelpRows(ctx, 'call_offers', blockerId)).toBe(0);
  }

  it("refuses a founder's help on their own company's blocker", async () => {
    const scene = await buildHelpScene(ctx);

    const asAsker = await tryToHelp(scene.asker, scene.blockerId);
    const asCoFounder = await tryToHelp(scene.coFounder, scene.blockerId);

    expect(asAsker).toEqual(['cannot_help_own_company', 'cannot_help_own_company']);
    expect(asCoFounder).toEqual(['cannot_help_own_company', 'cannot_help_own_company']);
    await expectNothingSaved(scene.blockerId);
  });

  it('refuses help on a blocker that has closed', async () => {
    const scene = await buildHelpScene(ctx);
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    const reasons = await tryToHelp(scene.helper, scene.blockerId);

    expect(reasons).toEqual(['blocker_not_open_for_help', 'blocker_not_open_for_help']);
    await expectNothingSaved(scene.blockerId);
  });

  it('refuses help on an Only Volta blocker, with the same answer as for one that does not exist', async () => {
    const scene = await buildHelpScene(ctx, { sharingChoice: 'volta_only' });

    const onlyVolta = await tryToHelp(scene.helper, scene.blockerId);
    const unknown = await tryToHelp(scene.helper, randomUUID());

    expect(onlyVolta).toEqual(['blocker_not_open_for_help', 'blocker_not_open_for_help']);
    expect(unknown).toEqual(onlyVolta);
    await expectNothingSaved(scene.blockerId);
  });

  it('refuses help from staff, a coach and a founder who is not on the pilot list', async () => {
    const scene = await buildHelpScene(ctx);
    const offPilot = await insertFounder(ctx, scene.helperCompany, { onPilotList: false });

    expect(await tryToHelp(scene.staff, scene.blockerId)).toEqual([
      'founders_only',
      'founders_only',
    ]);
    expect(await tryToHelp(scene.coach, scene.blockerId)).toEqual([
      'founders_only',
      'founders_only',
    ]);
    expect(await tryToHelp(offPilot, scene.blockerId)).toEqual([
      'network_not_enabled',
      'network_not_enabled',
    ]);
    await expectNothingSaved(scene.blockerId);
  });

  it('keeps the words out of the database when the offer is refused after the reply', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    const offerId = randomUUID();
    await closeBlocker(ctx, scene.asker, scene.blockerId);

    await offerCall(helperCtx, {
      offerId,
      blockerId: scene.blockerId,
      bookingUrl: 'https://book.example/mei',
      times: [],
      contact: null,
      share: { email: true, slackMemberId: true },
    });

    expect(await storedOfferDetails(ctx, offerId)).toBeNull();
  });
});
