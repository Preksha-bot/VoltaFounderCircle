/**
 * Volta staff's side of help, against the real database (Laura 20 Nov, L2; ASSUMPTIONS G15, I1;
 * privacy rule 4): `getHelpInFullForStaff`, the one function that hands a reply's words to
 * another feature.
 *
 * Staff read the words. A coach, a co-founder of the asker, an unrelated founder, and the two
 * founders themselves are refused here (the two founders read their own through their own
 * functions). One group of tests takes the service's role check away on purpose: the database is
 * then asked who is calling, in the transaction that reads the words, and the answer is the same
 * refusal. (That the row rules on the two words tables hold with no service in front of them is
 * shown in `tests/integration/schema/who-can-read.test.ts`.)
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { deleteExpiredHelpTexts, getHelpInFullForStaff } from '@/features/help/service';
import { markReplyHelped, recordBookingTap, tapTalkMore } from '@/features/help/service';
import { REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE } from '@/lib/limits';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertStartingTopics,
  offerCall,
  sendReply,
  type TestPerson,
} from '../../support/factories';

import { as, buildHelpScene, createRecordingLogger, type HelpScene } from './help-fixtures';

vi.mock('@/features/settings', () => ({
  getMyContactDetails: vi.fn(),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

/** Words that appear nowhere else in the test data, so finding them anywhere is a leak. */
const SECRET_REPLY = 'Zebrafinch-reply: we got procurement moving with a one-page summary.';
const SECRET_NOTE = 'Quokka-note: happy to walk you through what we did.';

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

/** A scene whose helper has sent a reply and a call offer, both carrying the secret words. */
async function buildSceneWithHelp(): Promise<SceneWithHelp> {
  const scene = await buildHelpScene(ctx);
  const replyId = await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
  const offerId = await offerCall(ctx, scene.helper, scene.blockerId, {
    typedTimes: ['Tue 2 pm', 'Wed 10 am'],
    videoUrl: 'https://video.example/mei',
    note: SECRET_NOTE,
  });
  return { ...scene, replyId, offerId };
}

function identityOf(person: TestPerson, companyName: string): object {
  return { personId: person.id, fullName: person.fullName, companyName };
}

describe('getHelpInFullForStaff', () => {
  it("gives staff every reply and call offer on a blocker, with the reply's words and the offer's details", async () => {
    const scene = await buildSceneWithHelp();
    const helper = identityOf(scene.helper, scene.helperCompany.name);

    const help = await getHelpInFullForStaff(await as(ctx, scene.staff), {
      blockerId: scene.blockerId,
    });

    expect(help).toEqual({
      ok: true,
      value: {
        blockerId: scene.blockerId,
        replies: [
          {
            replyId: scene.replyId,
            helper,
            sentAt: ctx.clock.now(),
            text: { kind: 'available', text: SECRET_REPLY },
            helpedAt: null,
            talkMoreAt: null,
          },
        ],
        callOffers: [
          {
            offerId: scene.offerId,
            helper,
            sentAt: ctx.clock.now(),
            content: {
              kind: 'available',
              booking: { bookingUrl: null, times: ['Tue 2 pm', 'Wed 10 am'] },
              videoUrl: 'https://video.example/mei',
              note: { kind: 'available', text: SECRET_NOTE },
            },
            bookingTappedAt: null,
            didTalkAnswer: null,
          },
        ],
        retention: {
          keptDaysAfterClose: REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE,
          backupRetentionDays: ctx.config.backupRetentionDays,
        },
      },
    });
  });

  it.each(['coach', 'coFounder', 'bystander', 'asker', 'helper'] as const)(
    'refuses %s with staff_only, and hands back nothing of the blocker',
    async (who) => {
      const scene = await buildSceneWithHelp();

      const refused = await getHelpInFullForStaff(await as(ctx, scene[who]), {
        blockerId: scene.blockerId,
      });

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
      const served = JSON.stringify(refused);
      expect(served).not.toContain('Zebrafinch');
      expect(served).not.toContain('Quokka');
      expect(served).not.toContain(scene.blockerId);
      expect(served).not.toContain(scene.helper.fullName);
    },
  );

  it.each(['coach', 'coFounder', 'bystander', 'asker', 'helper'] as const)(
    'refuses %s with staff_only even when they arrive marked "staff": the database is asked again who is calling',
    async (who) => {
      // The role check in the service is the first lock. Here it is opened by hand, as a fault in
      // the app would open it (or a role taken away while the page loads): the caller arrives
      // marked "staff". The function reads as the person, so the database still answers for who
      // they really are. Its row rules hide the words of the reply and the details of the call
      // offer from a coach, a co-founder and a bystander; the function must then refuse, not
      // throw, and not hand back the facts with holes where the words would be.
      const scene = await buildSceneWithHelp();
      const logger = createRecordingLogger();
      const real = await as(ctx, scene[who]);
      const forged = { ...real, logger, person: { ...real.person, role: 'staff' as const } };

      const refused = await getHelpInFullForStaff(forged, { blockerId: scene.blockerId });

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
      const served = [JSON.stringify(refused), ...logger.lines].join(' ');
      expect(served).not.toContain('Zebrafinch');
      expect(served).not.toContain('Quokka');
      expect(served).not.toContain(scene.replyId);
      expect(served).not.toContain(scene.helper.fullName);
    },
  );

  it('lists the replies oldest first, each helper with their own words', async () => {
    const scene = await buildHelpScene(ctx);
    const first = await sendReply(ctx, scene.helper, scene.blockerId, 'First reply.');
    ctx.clock.advance(1);
    const second = await sendReply(ctx, scene.bystander, scene.blockerId, 'Second reply.');
    ctx.clock.set(TEST_NOW);

    const help = await getHelpInFullForStaff(await as(ctx, scene.staff), {
      blockerId: scene.blockerId,
    });

    expect(help.ok && help.value.replies).toMatchObject([
      { replyId: first, text: { kind: 'available', text: 'First reply.' } },
      { replyId: second, text: { kind: 'available', text: 'Second reply.' } },
    ]);
  });

  it("carries the asker's taps and no contact details", async () => {
    const scene = await buildSceneWithHelp();
    const askerCtx = await as(ctx, scene.asker);
    await markReplyHelped(askerCtx, { replyId: scene.replyId });
    await tapTalkMore(askerCtx, { replyId: scene.replyId });
    await recordBookingTap(askerCtx, { offerId: scene.offerId });

    const help = await getHelpInFullForStaff(await as(ctx, scene.staff), {
      blockerId: scene.blockerId,
    });

    expect(help.ok && help.value.replies[0]).toMatchObject({
      helpedAt: ctx.clock.now(),
      talkMoreAt: ctx.clock.now(),
    });
    expect(help.ok && help.value.callOffers[0]?.bookingTappedAt).toEqual(ctx.clock.now());
    expect(JSON.stringify(help)).not.toContain(scene.helper.email);
  });

  it('gives two empty lists for a blocker with no help, an Only Volta one included', async () => {
    const scene = await buildHelpScene(ctx, { sharingChoice: 'volta_only' });

    const help = await getHelpInFullForStaff(await as(ctx, scene.staff), {
      blockerId: scene.blockerId,
    });

    expect(help).toMatchObject({ ok: true, value: { replies: [], callOffers: [] } });
  });

  it('answers blocker_not_found for a blocker nobody has and for an id that is not one', async () => {
    const staffCtx = await as(ctx, (await buildHelpScene(ctx)).staff);

    const unknown = await getHelpInFullForStaff(staffCtx, { blockerId: randomUUID() });
    const notAnId = await getHelpInFullForStaff(staffCtx, { blockerId: 'not-an-id' });

    for (const refused of [unknown, notAnId]) {
      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
    }
  });

  it('never writes the words into a log line', async () => {
    const scene = await buildSceneWithHelp();
    const logger = createRecordingLogger();

    await getHelpInFullForStaff(
      { ...(await as(ctx, scene.staff)), logger },
      {
        blockerId: scene.blockerId,
      },
    );

    expect(logger.lines.join('\n')).not.toContain('Zebrafinch');
    expect(logger.lines.join('\n')).not.toContain('Quokka');
  });
});

describe('getHelpInFullForStaff, after the blocker closed', () => {
  // The clean-up works on every closed blocker in the database, so these get one of their own.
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

  it('still shows the words of a closed blocker, then the deletion date once the clean-up ran', async () => {
    const scene = await buildSceneWithHelp();
    await closeBlocker(ctx, scene.asker, scene.blockerId);
    const staffCtx = await as(ctx, scene.staff);

    const whileKept = await getHelpInFullForStaff(staffCtx, { blockerId: scene.blockerId });
    ctx.clock.advance(REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE);
    await deleteExpiredHelpTexts(ctx);
    const deletedAt = ctx.clock.now();
    const afterCleanUp = await getHelpInFullForStaff(staffCtx, { blockerId: scene.blockerId });
    ctx.clock.set(TEST_NOW);

    expect(whileKept.ok && whileKept.value.replies[0]?.text).toEqual({
      kind: 'available',
      text: SECRET_REPLY,
    });
    expect(afterCleanUp.ok && afterCleanUp.value.replies[0]?.text).toEqual({
      kind: 'deleted',
      deletedAt,
    });
    expect(afterCleanUp.ok && afterCleanUp.value.callOffers[0]?.content).toEqual({
      kind: 'deleted',
      deletedAt,
    });
    expect(JSON.stringify(afterCleanUp)).not.toContain('Zebrafinch');
    expect(JSON.stringify(afterCleanUp)).not.toContain('Quokka');
  });
});
