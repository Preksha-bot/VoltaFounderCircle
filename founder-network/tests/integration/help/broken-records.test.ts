/**
 * What every reader is shown when ONE record of help is broken (spec 08 P2; ASSUMPTIONS G7;
 * standards, section 8): a call offer on record with no details row although none were deleted,
 * and a reply whose helper the OS no longer knows as a founder with a company.
 *
 * No path of the app leaves either behind; each is made here by hand, as the service, to stand in
 * for a broken save or a change in the OS. One broken row must degrade to one plain line (or a
 * plain refusal) and one log line by id. It must never throw, because a throw takes the whole
 * page down: the helper's page, their "Help you've given" list, the asker's blocker page and the
 * staff page.
 *
 * The settings and matching features are replaced with plain data (CONTRACTS section 0, rule 3).
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runAs } from '@/db/actor';
import {
  getHelpInFullForStaff,
  getHelpPage,
  getRepliesAndOffers,
  listHelpGiven,
  tapTalkMore,
} from '@/features/help/service';

import { createTestContext, type TestContext } from '../../support/context';
import {
  insertStartingTopics,
  offerCall as insertOfferDirectly,
  sendReply as insertReplyDirectly,
  type TestPerson,
} from '../../support/factories';

import {
  as,
  buildHelpScene,
  createRecordingLogger,
  type HelpScene,
  type RecordingLogger,
  type TestPersonContext,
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

/** Words that appear nowhere else in the test data, so finding them in a log line is a leak. */
const SECRET_REPLY = 'Zebrafinch-reply: we got procurement moving with a one-page summary.';
const MISSING = { kind: 'missing' };

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
});

afterAll(() => ctx.db.close());

interface SceneWithHelp extends HelpScene {
  readonly replyId: string;
  readonly offerId: string;
}

/** A scene whose helper sent a reply and a call offer, and whose offer then lost its details. */
async function buildSceneWithBrokenOffer(): Promise<SceneWithHelp> {
  const scene = await buildHelpScene(ctx);
  const replyId = await insertReplyDirectly(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
  const offerId = await insertOfferDirectly(ctx, scene.helper, scene.blockerId, {
    bookingUrl: 'https://book.example/Quokka-room',
  });
  // The details row is taken away with no deletion date stamped: not what the clean-up does.
  await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query(`delete from network.call_offer_details where call_offer_id = $1`, [offerId]),
  );
  return { ...scene, replyId, offerId };
}

/** A person's context with a logger that keeps its lines. */
async function recording(
  person: TestPerson,
): Promise<{ readonly personCtx: TestPersonContext; readonly logger: RecordingLogger }> {
  const logger = createRecordingLogger();
  return { personCtx: { ...(await as(ctx, person)), logger }, logger };
}

/** The lines a recording logger holds, read back as objects. */
function linesOf(logger: RecordingLogger): unknown[] {
  return logger.lines.map((line): unknown => JSON.parse(line));
}

/** The one line a missing details row is logged as: the offer's id and nothing else. */
function detailsMissingLine(offerId: string): unknown {
  return { level: 'warn', event: 'help.details_missing', rowId: offerId };
}

describe('a call offer on record with no details and no deletion date', () => {
  it("is shown as missing on the helper's own page, which still loads, and is logged by id", async () => {
    const scene = await buildSceneWithBrokenOffer();
    const { personCtx, logger } = await recording(scene.helper);

    const page = await getHelpPage(personCtx, { blockerId: scene.blockerId });

    expect(page.ok && page.value.myCallOffer).toMatchObject({
      offerId: scene.offerId,
      content: MISSING,
    });
    expect(page.ok && page.value.myReply?.text).toEqual({ kind: 'available', text: SECRET_REPLY });
    expect(linesOf(logger)).toEqual([detailsMissingLine(scene.offerId)]);
  });

  it('is one entry marked missing on "Help you\'ve given", beside the entries that are whole', async () => {
    const scene = await buildSceneWithBrokenOffer();
    const { personCtx, logger } = await recording(scene.helper);

    const { entries } = await listHelpGiven(personCtx);

    expect(entries).toHaveLength(2);
    expect(entries.find((entry) => entry.kind === 'call_offer')).toMatchObject({
      id: scene.offerId,
      content: MISSING,
    });
    expect(entries.find((entry) => entry.kind === 'reply')).toMatchObject({
      id: scene.replyId,
      text: { kind: 'available', text: SECRET_REPLY },
    });
    expect(linesOf(logger)).toEqual([detailsMissingLine(scene.offerId)]);
  });

  it("is shown as missing on the asker's blocker page, with the reply beside it still readable", async () => {
    const scene = await buildSceneWithBrokenOffer();
    const { personCtx, logger } = await recording(scene.asker);

    const view = await getRepliesAndOffers(personCtx, { blockerId: scene.blockerId });

    if (!view.ok || view.value.viewer !== 'asker') throw new Error('Expected the asker’s view.');
    expect(view.value.callOffers).toHaveLength(1);
    expect(view.value.callOffers[0]).toMatchObject({ offerId: scene.offerId, content: MISSING });
    expect(view.value.replies[0]?.text).toEqual({ kind: 'available', text: SECRET_REPLY });
    expect(linesOf(logger)).toEqual([detailsMissingLine(scene.offerId)]);
  });

  it('is shown as missing to Volta staff, whose page of the blocker still loads', async () => {
    const scene = await buildSceneWithBrokenOffer();
    const { personCtx, logger } = await recording(scene.staff);

    const inFull = await getHelpInFullForStaff(personCtx, { blockerId: scene.blockerId });

    expect(inFull.ok && inFull.value.callOffers).toMatchObject([
      { offerId: scene.offerId, content: MISSING },
    ]);
    expect(inFull.ok && inFull.value.replies[0]?.text).toEqual({
      kind: 'available',
      text: SECRET_REPLY,
    });
    expect(linesOf(logger)).toEqual([detailsMissingLine(scene.offerId)]);
  });

  it('never writes a word, a name or a link into the log line', async () => {
    const scene = await buildSceneWithBrokenOffer();
    const { personCtx, logger } = await recording(scene.asker);

    await getRepliesAndOffers(personCtx, { blockerId: scene.blockerId });

    const logged = logger.lines.join('\n');
    expect(logged).not.toContain('Zebrafinch');
    expect(logged).not.toContain('Quokka');
    expect(logged).not.toContain(scene.helper.fullName);
    expect(logged).not.toContain(scene.helper.email);
  });
});

describe('"Talk more" on a reply whose helper the OS no longer knows', () => {
  /** Turns the helper into someone the OS no longer lists as a founder with a company. */
  async function forgetHelper(helper: TestPerson): Promise<void> {
    await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query(`update os.people set role = 'coach', company_id = null where id = $1`, [
        helper.id,
      ]),
    );
  }

  async function talkMoreAtOf(replyId: string): Promise<unknown> {
    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ talk_more_at: unknown }>(
        `select r.talk_more_at from network.replies r where r.id = $1`,
        [replyId],
      ),
    );
    return rows[0]?.talk_more_at;
  }

  it('is answered "reply not found" instead of throwing, records no tap, and logs the helper by id', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await insertReplyDirectly(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await forgetHelper(scene.helper);
    const { personCtx, logger } = await recording(scene.asker);

    const tap = await tapTalkMore(personCtx, { replyId });

    expect(tap).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'reply_not_found' },
    });
    // Recording the tap would show the helper who asked (G13), for a hand-off that cannot be built.
    expect(await talkMoreAtOf(replyId)).toBeNull();
    expect(linesOf(logger)).toEqual([
      { level: 'warn', event: 'help.helper_unknown', helperId: scene.helper.id },
    ]);
  });

  it("matches the asker's page, which leaves that reply out", async () => {
    const scene = await buildHelpScene(ctx);
    await insertReplyDirectly(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await forgetHelper(scene.helper);

    const view = await getRepliesAndOffers(await as(ctx, scene.asker), {
      blockerId: scene.blockerId,
    });

    expect(view.ok && view.value.replies).toEqual([]);
  });
});
