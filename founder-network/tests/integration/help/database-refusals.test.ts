/**
 * What is left behind when the DATABASE refuses one of the help feature's saves with its own
 * "not permitted", SQLSTATE 42501 (CONTRACTS section 5, help: "Database tokens"; standards,
 * sections 7 and 8).
 *
 * The founder is told "You cannot do that." either way. On a database that is still being
 * connected a 42501 usually means a missing `grant` or row rule, so every "Send reply" would
 * fail politely and nobody would know why: the refusal must also be one warn line,
 * `help.database_refused`, holding the operation and the code and nothing of a person's
 * (privacy rule 6).
 *
 * The settings and matching features are replaced with plain data (CONTRACTS section 0, rule 3).
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { answerAsk } from '@/features/matching';
import { sendReply } from '@/features/help/service';
import { refusedOrSaved } from '@/features/help/service/shared';
import type { SendReplyInput } from '@/features/help/types';
import { ok } from '@/lib/result';

import { createTestContext, type TestContext } from '../../support/context';
import { insertFounder, insertStartingTopics } from '../../support/factories';

import {
  as,
  buildHelpScene,
  countHelpRows,
  createRecordingLogger,
  type HelpScene,
} from './help-fixtures';

vi.mock('@/features/settings', () => ({
  getMyContactDetails: vi.fn(),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

/** Words that appear nowhere else in the test data, so finding them in a log line is a leak. */
const SECRET_REPLY = 'Zebrafinch-reply: we got procurement moving with a one-page summary.';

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

function replyInput(scene: HelpScene): SendReplyInput {
  return {
    replyId: randomUUID(),
    blockerId: scene.blockerId,
    text: SECRET_REPLY,
    contact: null,
    share: { email: true, slackMemberId: false },
  };
}

/** The lines a recording logger holds, read back as objects. */
function linesOf(logger: { readonly lines: readonly string[] }): unknown[] {
  return logger.lines.map((line): unknown => JSON.parse(line));
}

describe('a save the database itself refuses (42501)', () => {
  it('is answered "not allowed" and logged once, with the operation and the code only', async () => {
    const scene = await buildHelpScene(ctx);
    // The service's own check is the first lock. Here it is opened by hand, as a fault in the app
    // (or a row rule that was never created) would open it: a founder who is not on the pilot
    // list arrives marked as having the network. The database still answers for who they are.
    const offPilot = await insertFounder(ctx, scene.helperCompany, { onPilotList: false });
    const real = await as(ctx, offPilot);
    const logger = createRecordingLogger();
    const forged = { ...real, logger, person: { ...real.person, hasNetworkAccess: true } };

    const sent = await sendReply(forged, replyInput(scene));

    expect(sent).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'not_allowed' },
    });
    expect(await countHelpRows(ctx, 'replies', scene.blockerId)).toBe(0);
    expect(linesOf(logger)).toEqual([
      { level: 'warn', event: 'help.database_refused', operation: 'send_reply', sqlState: '42501' },
    ]);
  });

  it("never puts the database's own wording, a text, a name or an address into the line", async () => {
    const logger = createRecordingLogger();
    // The driver's error as a real database could word it: Postgres's sentence, with a value.
    const thrown = Object.assign(new Error('permission denied: row of mei@lumen.example'), {
      code: '42501',
      detail: `Failing row contains (${SECRET_REPLY}).`,
    });

    const refused = await refusedOrSaved({ ...ctx, logger }, 'tap_talk_more', () =>
      Promise.reject(thrown),
    );

    expect(refused).toMatchObject({ ok: false, error: { reason: 'not_allowed' } });
    expect(linesOf(logger)).toEqual([
      {
        level: 'warn',
        event: 'help.database_refused',
        operation: 'tap_talk_more',
        sqlState: '42501',
      },
    ]);
    expect(JSON.stringify(refused)).not.toContain('lumen.example');
  });

  it('is not logged for a refusal a founder can cause: a second reply on the same blocker', async () => {
    const scene = await buildHelpScene(ctx);
    const logger = createRecordingLogger();
    const helperCtx = { ...(await as(ctx, scene.helper)), logger };
    await sendReply(helperCtx, replyInput(scene));

    const second = await sendReply(helperCtx, replyInput(scene));

    expect(second).toMatchObject({ ok: false, error: { reason: 'already_replied' } });
    expect(logger.lines.join('\n')).not.toContain('help.database_refused');
  });

  it('lets anything that is not a refusal rise, and logs nothing for it', async () => {
    const logger = createRecordingLogger();

    const save = refusedOrSaved({ ...ctx, logger }, 'send_reply', () =>
      Promise.reject(new Error('connection lost')),
    );

    await expect(save).rejects.toThrow('connection lost');
    expect(logger.lines).toEqual([]);
  });
});
