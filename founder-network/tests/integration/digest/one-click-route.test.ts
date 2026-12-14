/**
 * `POST /email/stop/[token]/one-click`: what a mail app's own Unsubscribe button reaches, with
 * no cookies and no sign-in (F8; spec 07 D2, A3.10; ASSUMPTIONS H3, H6, I4; CONTRACTS, position
 * 15).
 *
 * The real route handler and the real `route()` path run here: only the source of the context is
 * swapped for the test context. The settings feature, which owns the switch, is the stand-in of
 * `./digest-fixtures` (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3).
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import * as oneClickRoute from '@/app/email/[action]/[token]/one-click/route';
import type * as RouteModule from '@/app-context/route';
import type { EmailLinkPayload } from '@/features/digest';
import { addDays } from '@/lib/clock';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';

import {
  addAsk,
  addSharedBlocker,
  fakeNetwork,
  resetFakeNetwork,
  writesAskedOfOtherFeatures,
} from './digest-fixtures';

const harness = vi.hoisted(() => ({
  /** The context the route runs on. Set per test: the usual one, or one with the network off. */
  ctx: undefined as TestContext | undefined,
}));

vi.mock('@/app-context/route', async (importOriginal) => {
  const original = await importOriginal<typeof RouteModule>();
  return {
    ...original,
    route: original.createRouteRunner(() => {
      if (harness.ctx === undefined) throw new Error('The test did not set a context.');
      return Promise.resolve(harness.ctx);
    }),
  };
});

vi.mock('@/features/matching', async () => (await import('./digest-fixtures')).matchingModule());
vi.mock('@/features/help', async () => (await import('./digest-fixtures')).helpModule());
vi.mock('@/features/blockers', async () => (await import('./digest-fixtures')).blockersModule());
vi.mock('@/features/board', async () => (await import('./digest-fixtures')).boardModule());
vi.mock('@/features/settings', async () => (await import('./digest-fixtures')).settingsModule());

const SENT_AT = new Date(TEST_NOW);

/** What Next.js throws for `notFound()`: it answers the request with 404. */
const NOT_FOUND_SIGNAL = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

describe('the one-click unsubscribe address', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let personId: string;

  function sign(payload: EmailLinkPayload, validDays: number): string {
    return ctx.linkSigner.sign(payload, addDays(SENT_AT, validDays));
  }

  function stopToken(): string {
    return sign({ purpose: 'email_link', action: 'stop', personId }, 90);
  }

  /** Posts as a mail app does (RFC 8058): the fixed body, no cookie, nobody signed in. */
  function post(action: string, token: string): Promise<Response> {
    const request = new Request(`${ctx.config.appBaseUrl}/email/${action}/${token}/one-click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    });
    return oneClickRoute.POST(request, { params: Promise.resolve({ action, token }) });
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
  });

  beforeEach(() => {
    resetFakeNetwork();
    harness.ctx = ctx;
    ctx.clock.set(SENT_AT);
    offCtx.clock.set(SENT_AT);
    ctx.connections.session.signOut();
    personId = randomUUID();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('stops the weekly email of the founder the code names, with nobody signed in', async () => {
    const response = await post('stop', stopToken());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(fakeNetwork.calls.stopDigest).toEqual([personId]);
  });

  it('keeps working while the off switch is set', async () => {
    harness.ctx = offCtx;

    const response = await post('stop', stopToken());

    expect(response.status).toBe(200);
    expect(fakeNetwork.calls.stopDigest).toEqual([personId]);
  });

  it('answers a second press the same way', async () => {
    const token = stopToken();

    const first = await post('stop', token);
    const second = await post('stop', token);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(fakeNetwork.switches.get(personId)?.isDigestOn).toBe(false);
  });

  it('answers only a POST, so opening the address changes nothing', () => {
    expect(Object.keys(oneClickRoute)).toEqual(['POST']);
  });

  it('stops nothing for a code that was tampered with, and says nothing about the person', async () => {
    const token = stopToken();
    const position = Math.floor(token.length / 2);
    const swapped = token[position] === 'A' ? 'B' : 'A';

    const response = await post(
      'stop',
      `${token.slice(0, position)}${swapped}${token.slice(position + 1)}`,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'email_link_invalid' },
    });
    expect(writesAskedOfOtherFeatures()).toBe(0);
  });

  it('stops nothing 90 days after the email was sent', async () => {
    const token = stopToken();
    ctx.clock.set(addDays(SENT_AT, 90));

    const response = await post('stop', token);

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { reason: 'email_link_expired' } });
    expect(writesAskedOfOtherFeatures()).toBe(0);
  });

  it("is not found for any action but stop, even with that action's genuine code", async () => {
    const askId = addAsk(personId, addSharedBlocker());
    const answerToken = sign(
      { purpose: 'email_link', action: 'not_this_time', personId, askId },
      14,
    );

    await expect(post('not_this_time', answerToken)).rejects.toMatchObject(NOT_FOUND_SIGNAL);
    await expect(post('did_you_talk', stopToken())).rejects.toMatchObject(NOT_FOUND_SIGNAL);
    expect(writesAskedOfOtherFeatures()).toBe(0);
  });

  it('records no answer for an answer\'s code posted under the word "stop"', async () => {
    const askId = addAsk(personId, addSharedBlocker());
    const answerToken = sign(
      { purpose: 'email_link', action: 'not_this_time', personId, askId },
      14,
    );

    const response = await post('stop', answerToken);

    expect(response.status).toBe(400);
    expect(writesAskedOfOtherFeatures()).toBe(0);
  });
});
