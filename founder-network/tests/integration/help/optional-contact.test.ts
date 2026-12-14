/**
 * Sharing an email address or a Slack member ID with an answer is the helper's choice, against
 * the real database (the owner's change of 11 Dec; migration 0019; spec 04 M4 to M6, M16 to M20,
 * C12 to C16; ASSUMPTIONS G12, G13, G14): "You can fill in your email or Slack ID, both, or even
 * none, while answering a blocker."
 *
 * What is tried here: a reply and a call offer are saved with what they share and nothing else
 * ever reaches the founder who asked; a reply that shares nothing has no "Talk more"; offered
 * times need one of the two; and nothing throws when a helper can no longer be reached.
 *
 * Volta's Slack workspace ID is set, as in a real deployment. The settings and matching features
 * are replaced with plain data (CONTRACTS section 0, rule 3); a helper's Slack member ID is also
 * written to their real settings row, because that is what `network.helper_contact` reads.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runAs } from '@/db/actor';
import { answerAsk } from '@/features/matching';
import { getMyContactDetails, updateContactDetails } from '@/features/settings';
import {
  getHelpPage,
  getRepliesAndOffers,
  markReplyHelped,
  offerCall,
  sendReply,
  tapTalkMore,
} from '@/features/help/service';
import type {
  ContactShare,
  OfferCallInput,
  OfferedTime,
  RepliesAndOffersView,
  SendReplyInput,
} from '@/features/help/types';
import { ok } from '@/lib/result';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  insertStartingTopics,
  sendReply as sendReplyAsBefore,
  type TestPerson,
} from '../../support/factories';

import {
  as,
  buildHelpScene,
  contactDetailsOf,
  countHelpRows,
  setSlackMemberId,
  type HelpScene,
} from './help-fixtures';

vi.mock('@/features/settings', () => ({
  getMyContactDetails: vi.fn(),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

const SLACK_TEAM_ID = 'T0VOLTA01';
const SLACK_MEMBER_ID = 'U1H63D8SZ';
const SLACK_LINK = `slack://user?team=${SLACK_TEAM_ID}&id=${SLACK_MEMBER_ID}`;
const BOOKING_URL = 'https://book.example/mei';

const NOTHING: ContactShare = { email: false, slackMemberId: false };
const ONLY_EMAIL: ContactShare = { email: true, slackMemberId: false };
const ONLY_SLACK: ContactShare = { email: false, slackMemberId: true };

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
  ctx = await createTestContext({ config: { slackTeamId: SLACK_TEAM_ID } });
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
  vi.mocked(updateContactDetails).mockReset();
  vi.mocked(answerAsk)
    .mockReset()
    .mockResolvedValue(ok({ hadAsk: false, answer: 'none' }));
});

function replyInput(scene: HelpScene, share: ContactShare): SendReplyInput {
  return {
    replyId: randomUUID(),
    blockerId: scene.blockerId,
    text: 'We asked our champion to book 15 minutes with procurement.',
    contact: null,
    share,
  };
}

function offerInput(
  scene: HelpScene,
  share: ContactShare,
  overrides: Partial<OfferCallInput> = {},
): OfferCallInput {
  return {
    offerId: randomUUID(),
    blockerId: scene.blockerId,
    bookingUrl: null,
    times: [MONDAY_AFTERNOONS],
    contact: null,
    share,
    ...overrides,
  };
}

/** The helper holds a Slack member ID: in their real settings row, and as the mock reports it. */
async function holdSlackMemberId(helper: TestPerson): Promise<void> {
  await setSlackMemberId(ctx, helper, SLACK_MEMBER_ID);
  vi.mocked(getMyContactDetails).mockResolvedValue({
    ...contactDetailsOf(helper),
    slackMemberId: SLACK_MEMBER_ID,
  });
}

/** The helper removes their Slack member ID again, as their Settings page would. */
async function removeSlackMemberId(helper: TestPerson): Promise<void> {
  await runAs(ctx.db, { kind: 'person', personId: helper.id }, (sql) =>
    sql.query(`update network.network_settings set slack_member_id = null where person_id = $1`, [
      helper.id,
    ]),
  );
}

/** What one reply or call offer is saved as sharing, read with row rules bypassed. */
async function storedShares(
  table: 'replies' | 'call_offers',
  id: string,
): Promise<ContactShare | null> {
  const statement =
    table === 'replies'
      ? `select r.shares_email, r.shares_slack from network.replies r where r.id = $1`
      : `select o.shares_email, o.shares_slack from network.call_offers o where o.id = $1`;
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ shares_email: boolean; shares_slack: boolean }>(statement, [id]),
  );
  const [row] = rows;
  return row === undefined ? null : { email: row.shares_email, slackMemberId: row.shares_slack };
}

/** When the asker's "Talk more" was recorded on a reply, read with row rules bypassed. */
async function storedTalkMoreAt(replyId: string): Promise<Date | null> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ talk_more_at: Date | null }>(
      `select r.talk_more_at from network.replies r where r.id = $1`,
      [replyId],
    ),
  );
  return rows[0]?.talk_more_at ?? null;
}

/** What `network.helper_contact` gives the asker about the scene's helper, as the asker. */
function helperContactForAsker(scene: HelpScene): Promise<unknown[]> {
  return runAs(ctx.db, { kind: 'person', personId: scene.asker.id }, (sql) =>
    sql.query(`select hc.email, hc.slack_member_id from network.helper_contact($1, $2) hc`, [
      scene.blockerId,
      scene.helper.id,
    ]),
  );
}

type AskerView = Extract<RepliesAndOffersView, { viewer: 'asker' }>;

async function askerView(scene: HelpScene, askerCtx?: TestContext): Promise<AskerView> {
  const view = await getRepliesAndOffers(await as(askerCtx ?? ctx, scene.asker), {
    blockerId: scene.blockerId,
  });
  if (!view.ok || view.value.viewer !== 'asker') throw new Error('Expected the asker’s view.');
  return view.value;
}

/** Sends a reply as the scene's helper, sharing `share`, and returns its id. */
async function replySharing(scene: HelpScene, share: ContactShare): Promise<string> {
  const input = replyInput(scene, share);
  const sent = await sendReply(await as(ctx, scene.helper), input);
  if (!sent.ok) throw new Error(`The reply was refused: ${sent.error.reason}`);
  return input.replyId;
}

describe('sendReply: what a reply shares', () => {
  it('saves a reply that shares nothing', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const input = replyInput(scene, NOTHING);

    const sent = await sendReply(await as(ctx, scene.helper), input);

    expect(sent).toEqual({ ok: true, value: { id: input.replyId, wasNew: true } });
    expect(await storedShares('replies', input.replyId)).toEqual(NOTHING);
  });

  it('shares only the email address when the Slack box was left empty, although a member ID is held', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);

    const replyId = await replySharing(scene, ONLY_EMAIL);

    expect(await storedShares('replies', replyId)).toEqual(ONLY_EMAIL);
  });

  it('shares only the Slack member ID when the email box was left empty', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);

    const replyId = await replySharing(scene, ONLY_SLACK);

    expect(await storedShares('replies', replyId)).toEqual(ONLY_SLACK);
  });

  it('does not save Slack as shared when the helper holds no member ID', async () => {
    const scene = await buildHelpScene(ctx);

    const replyId = await replySharing(scene, { email: true, slackMemberId: true });

    expect(await storedShares('replies', replyId)).toEqual(ONLY_EMAIL);
  });

  it('saves Slack as shared when the member ID was typed on the form and saved to Settings first', async () => {
    const scene = await buildHelpScene(ctx);
    const helperCtx = await as(ctx, scene.helper);
    vi.mocked(updateContactDetails).mockResolvedValue(
      ok({ ...contactDetailsOf(scene.helper), slackMemberId: SLACK_MEMBER_ID }),
    );
    const input = {
      ...replyInput(scene, ONLY_SLACK),
      contact: { slackMemberId: SLACK_MEMBER_ID },
    };

    const sent = await sendReply(helperCtx, input);

    expect(sent.ok).toBe(true);
    expect(vi.mocked(updateContactDetails)).toHaveBeenCalledWith(helperCtx, {
      slackMemberId: SLACK_MEMBER_ID,
    });
    expect(await storedShares('replies', input.replyId)).toEqual(ONLY_SLACK);
  });

  it('never saves Slack as shared while no workspace ID is set, and does not read Settings for it', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const helperCtx = await as(ctx, scene.helper);
    const noWorkspace = { ...helperCtx, config: { ...ctx.config, slackTeamId: null } };
    const input = replyInput(scene, { email: true, slackMemberId: true });
    vi.mocked(getMyContactDetails).mockClear();

    const sent = await sendReply(noWorkspace, input);

    expect(sent.ok).toBe(true);
    expect(await storedShares('replies', input.replyId)).toEqual(ONLY_EMAIL);
    expect(vi.mocked(getMyContactDetails)).not.toHaveBeenCalled();
  });

  it('refuses a request that does not say what it shares, instead of sharing everything', async () => {
    const scene = await buildHelpScene(ctx);
    const { replyId, blockerId, text, contact } = replyInput(scene, NOTHING);
    const withoutShare = { replyId, blockerId, text, contact };

    // The cast stands in for what a direct POST, or a page left open since before the change,
    // could send.
    const sent = await sendReply(await as(ctx, scene.helper), withoutShare as SendReplyInput);

    expect(sent).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(0);
  });
});

describe('a reply that shares nothing', () => {
  it('gives the asker no "Talk more": the page knows before any tap', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    await replySharing(scene, NOTHING);

    const view = await askerView(scene);

    expect(view.replies[0]?.talkMore).toEqual({ kind: 'no_contact' });
    expect(view.replies[0]?.text.kind).toBe('available');
    expect(JSON.stringify(view)).not.toContain(scene.helper.email);
    expect(JSON.stringify(view)).not.toContain(SLACK_MEMBER_ID);
  });

  it('refuses "Talk more" without recording it, so the helper is not told who asked', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const replyId = await replySharing(scene, NOTHING);

    const tap = await tapTalkMore(await as(ctx, scene.asker), { replyId });

    expect(tap).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'reply_has_no_contact' },
    });
    expect(await storedTalkMoreAt(replyId)).toBeNull();
    const page = await getHelpPage(await as(ctx, scene.helper), { blockerId: scene.blockerId });
    expect(page.ok && page.value.revealedAsker).toBeNull();
    expect(page.ok && page.value.myReply?.talkMoreAt).toBeNull();
    expect(await helperContactForAsker(scene)).toEqual([]);
  });

  it('never says so to anyone but the asker: a co-founder is still told "not found"', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await replySharing(scene, NOTHING);

    for (const person of [scene.coFounder, scene.helper, scene.bystander]) {
      const tap = await tapTalkMore(await as(ctx, person), { replyId });
      expect(tap).toMatchObject({ ok: false, error: { reason: 'reply_not_found' } });
    }
  });

  it('leaks no email and no Slack through the database, even with the tap forced into it', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const replyId = await replySharing(scene, NOTHING);
    // What the service refuses, done straight in the database as the asker.
    await runAs(ctx.db, { kind: 'person', personId: scene.asker.id }, (sql) =>
      sql.query(`update network.replies set talk_more_at = $1 where id = $2`, [
        ctx.clock.now().toISOString(),
        replyId,
      ]),
    );

    const view = await askerView(scene);

    expect(await helperContactForAsker(scene)).toEqual([{ email: null, slack_member_id: null }]);
    expect(view.replies[0]?.talkMore).toEqual({ kind: 'no_contact' });
    expect(JSON.stringify(view)).not.toContain(scene.helper.email);
    expect(JSON.stringify(view)).not.toContain(SLACK_MEMBER_ID);
  });

  it('can still be told "This helped"', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await replySharing(scene, NOTHING);

    const helped = await markReplyHelped(await as(ctx, scene.asker), { replyId });

    expect(helped).toEqual({ ok: true, value: { tappedAt: ctx.clock.now() } });
    expect((await askerView(scene)).replies[0]?.helpedAt).toEqual(ctx.clock.now());
  });
});

describe('a reply that shares one detail', () => {
  it('opens a hand-off with the Slack link and no email address when only Slack was shared', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const replyId = await replySharing(scene, ONLY_SLACK);

    const before = (await askerView(scene)).replies[0]?.talkMore;
    const handOff = await tapTalkMore(await as(ctx, scene.asker), { replyId });

    expect(before).toEqual({ kind: 'not_tapped' });
    expect(handOff.ok && handOff.value).toMatchObject({
      emailAddress: null,
      mailtoUrl: null,
      slackUrl: SLACK_LINK,
    });
    expect(JSON.stringify(handOff)).not.toContain(scene.helper.email);
    expect(await helperContactForAsker(scene)).toEqual([
      { email: null, slack_member_id: SLACK_MEMBER_ID },
    ]);
  });

  it('opens a hand-off with the email address and no Slack link when only email was shared', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const replyId = await replySharing(scene, ONLY_EMAIL);

    const handOff = await tapTalkMore(await as(ctx, scene.asker), { replyId });

    expect(handOff.ok && handOff.value).toMatchObject({
      emailAddress: scene.helper.email,
      slackUrl: null,
    });
    expect(JSON.stringify(handOff)).not.toContain(SLACK_MEMBER_ID);
  });

  it('does not count a shared Slack member ID while the app has no workspace ID', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const replyId = await replySharing(scene, ONLY_SLACK);
    const noWorkspace = { ...ctx, config: { ...ctx.config, slackTeamId: null } };

    const view = await askerView(scene, noWorkspace);
    const tap = await tapTalkMore(await as(noWorkspace, scene.asker), { replyId });

    expect(view.replies[0]?.talkMore).toEqual({ kind: 'no_contact' });
    expect(tap).toMatchObject({ ok: false, error: { reason: 'reply_has_no_contact' } });
    expect(await storedTalkMoreAt(replyId)).toBeNull();
  });

  it('says there is no contact, without throwing, once the helper removed the member ID they shared', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const replyId = await replySharing(scene, ONLY_SLACK);
    await removeSlackMemberId(scene.helper);

    const tap = await tapTalkMore(await as(ctx, scene.asker), { replyId });
    const view = await askerView(scene);

    expect(tap).toEqual({ ok: true, value: null });
    expect(view.replies[0]?.talkMore).toEqual({ kind: 'no_contact' });
    expect(JSON.stringify(view)).not.toContain(scene.helper.email);
  });
});

describe('offerCall: what a call offer shares', () => {
  it('refuses offered times with nothing shared: a time is confirmed by message', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);

    const sent = await offerCall(await as(ctx, scene.helper), offerInput(scene, NOTHING));

    expect(sent).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'call_times_need_contact' },
    });
    expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(0);
    expect(vi.mocked(answerAsk)).not.toHaveBeenCalled();
  });

  it('refuses offered times with a booking link too, when nothing is shared', async () => {
    const scene = await buildHelpScene(ctx);

    const sent = await offerCall(
      await as(ctx, scene.helper),
      offerInput(scene, NOTHING, { bookingUrl: BOOKING_URL }),
    );

    expect(sent).toMatchObject({ ok: false, error: { reason: 'call_times_need_contact' } });
  });

  it('refuses offered times that share only Slack when the helper holds no member ID', async () => {
    const scene = await buildHelpScene(ctx);

    const sent = await offerCall(await as(ctx, scene.helper), offerInput(scene, ONLY_SLACK));

    expect(sent).toMatchObject({ ok: false, error: { reason: 'call_times_need_contact' } });
    expect(await countHelpRows(ctx, 'call_offers', scene.blockerId)).toBe(0);
  });

  it('says what is wrong with a time before it asks for a contact detail', async () => {
    const scene = await buildHelpScene(ctx);
    const inThePast: OfferedTime = { kind: 'date', date: '2026-11-19', from: '10:00', to: '11:00' };

    const sent = await offerCall(
      await as(ctx, scene.helper),
      offerInput(scene, NOTHING, { times: [inThePast] }),
    );

    expect(sent).toMatchObject({ ok: false, error: { reason: 'call_time_date_past' } });
  });

  it('accepts an offer with only a booking link that shares nothing', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const input = offerInput(scene, NOTHING, { bookingUrl: BOOKING_URL, times: [] });

    const sent = await offerCall(await as(ctx, scene.helper), input);
    const view = await askerView(scene);

    expect(sent).toEqual({ ok: true, value: { id: input.offerId, wasNew: true } });
    expect(await storedShares('call_offers', input.offerId)).toEqual(NOTHING);
    expect(view.callOffers[0]?.content).toMatchObject({
      kind: 'available',
      booking: { bookingUrl: BOOKING_URL, times: null },
    });
    expect(await helperContactForAsker(scene)).toEqual([{ email: null, slack_member_id: null }]);
    expect(JSON.stringify(view)).not.toContain(scene.helper.email);
    expect(JSON.stringify(view)).not.toContain(SLACK_MEMBER_ID);
  });

  it('accepts offered times that share only Slack, and gives the asker the Slack link alone', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    const input = offerInput(scene, ONLY_SLACK);

    const sent = await offerCall(await as(ctx, scene.helper), input);
    const content = (await askerView(scene)).callOffers[0]?.content;

    expect(sent.ok).toBe(true);
    expect(await storedShares('call_offers', input.offerId)).toEqual(ONLY_SLACK);
    if (content?.kind !== 'available' || content.booking.times?.kind !== 'reachable') {
      throw new Error('Expected offered times with a way to answer them.');
    }
    expect(content.booking.times.options[0]).toMatchObject({
      label: MONDAY_AFTERNOONS_LABEL,
      handOff: { emailAddress: null, mailtoUrl: null, slackUrl: SLACK_LINK },
    });
    expect(content.booking.times.noneOfTheseWork.slackUrl).toBe(SLACK_LINK);
    expect(JSON.stringify(content)).not.toContain(scene.helper.email);
  });

  it('accepts offered times that share only the email address', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);

    const sent = await offerCall(await as(ctx, scene.helper), offerInput(scene, ONLY_EMAIL));
    const content = (await askerView(scene)).callOffers[0]?.content;

    expect(sent.ok).toBe(true);
    if (content?.kind !== 'available' || content.booking.times?.kind !== 'reachable') {
      throw new Error('Expected offered times with a way to answer them.');
    }
    expect(content.booking.times.noneOfTheseWork).toMatchObject({
      emailAddress: scene.helper.email,
      slackUrl: null,
    });
  });

  it('shows the times as text, without throwing, once the helper removed the member ID they shared', async () => {
    const scene = await buildHelpScene(ctx);
    await holdSlackMemberId(scene.helper);
    await offerCall(await as(ctx, scene.helper), offerInput(scene, ONLY_SLACK));
    await removeSlackMemberId(scene.helper);

    const content = (await askerView(scene)).callOffers[0]?.content;

    expect(content).toMatchObject({
      kind: 'available',
      booking: {
        bookingUrl: null,
        times: { kind: 'no_contact', labels: [MONDAY_AFTERNOONS_LABEL] },
      },
    });
  });
});

describe('a reply sent before the choice existed', () => {
  it('shares what it always did: "Talk more" is offered and opens the email address', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReplyAsBefore(ctx, scene.helper, scene.blockerId);

    const before = (await askerView(scene)).replies[0]?.talkMore;
    const handOff = await tapTalkMore(await as(ctx, scene.asker), { replyId });

    expect(await storedShares('replies', replyId)).toEqual({ email: true, slackMemberId: true });
    expect(before).toEqual({ kind: 'not_tapped' });
    expect(handOff.ok && handOff.value).toMatchObject({ emailAddress: scene.helper.email });
  });
});
