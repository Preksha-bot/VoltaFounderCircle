/**
 * The helper's page itself, `/network/board/[blockerId]`, against a real (in-memory) database:
 * who gets it, where everyone else is sent, and what it shows (F9; spec 04 M1; spec 07 A1.5;
 * CONTRACTS section 0 rule 7 and section 4; ASSUMPTIONS B13, G13, I3).
 *
 * The page is called as Next.js calls it and its result is rendered to markup. Three things are
 * replaced: the page guard is rebuilt over the test context (there is no Next.js request), and
 * the settings and matching features are plain data (CONTRACTS section 0, rule 3). The help
 * feature's own service and components are the real ones; its Server Actions are not called.
 */

import { randomUUID } from 'node:crypto';

import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import HelpBlockerPage from '@/app/(os)/network/board/[blockerId]/page';
import type * as PageModule from '@/app-context/page';
import { tapTalkMore } from '@/features/help/service';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertFounder,
  insertStartingTopics,
  sendReply,
  type TestPerson,
} from '../../support/factories';

import { as, buildHelpScene, type HelpScene } from './help-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as TestContext | null,
}));

vi.mock('@/app-context/page', async (importOriginal) => {
  const original = await importOriginal<typeof PageModule>();
  const { resolvePersonContext } = await import('@/app-context/current-person');
  const guards = original.createPageGuards(() => {
    if (contexts.current === null) throw new Error('The test has not set its context yet.');
    return resolvePersonContext(contexts.current);
  });
  return { ...original, requireFounderWithNetwork: guards.requireFounderWithNetwork };
});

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
vi.mock('@/features/help/actions', () => ({
  answerDidYouTalkAction: vi.fn(),
  markReplyHelpedAction: vi.fn(),
  offerCallAction: vi.fn(),
  recordBookingTapAction: vi.fn(),
  sendReplyAction: vi.fn(),
  tapTalkMoreAction: vi.fn(),
}));

const HEADLINE = 'Zebrafinch-headline: enterprise buyer has gone quiet';
const WORDING = 'Zebrafinch-wording: procurement stopped answering after the pilot.';
const SECRET_REPLY = 'Quokka-reply: we asked our champion to book 15 minutes.';

/** What Next.js throws for `notFound()`. */
const NOT_FOUND_SIGNAL = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

/** Calls the page as Next.js does, with the dynamic segment of its address. */
function openPage(blockerId: string): Promise<ReactElement> {
  return HelpBlockerPage({ params: Promise.resolve({ blockerId }) });
}

/** The page's words, with the quotes and apostrophes React escapes turned back into text. */
async function renderPage(blockerId: string): Promise<string> {
  return renderToStaticMarkup(await openPage(blockerId))
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

describe("the helper's page", () => {
  let ctx: TestContext;
  let offCtx: TestContext;

  function signIn(person: TestPerson): void {
    ctx.connections.session.signIn(person.id);
  }

  function buildScene(): Promise<HelpScene> {
    return buildHelpScene(ctx, { headline: HEADLINE, wording: WORDING });
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
  });

  afterAll(() => ctx.db.close());

  it('sends someone who is not signed in to sign-in, and back to this exact address', async () => {
    const scene = await buildScene();

    const target = await redirectTargetOf(openPage(scene.blockerId));

    expect(target).toBe(
      `/sign-in?returnTo=${encodeURIComponent(`/network/board/${scene.blockerId}`)}`,
    );
  });

  it('shows a founder of another company the blocker as shared and the two choices', async () => {
    const scene = await buildScene();
    signIn(scene.helper);

    const page = await renderPage(scene.blockerId);

    expect(page).toContain('You said you can help');
    expect(page).toContain(HEADLINE);
    expect(page).toContain(WORDING);
    expect(page).toContain('a founder (name not shared)');
    expect(page).toContain('Write a short reply');
    expect(page).toContain('Offer a short call');
    expect(page).not.toContain(scene.asker.fullName);
    expect(page).not.toContain(scene.askerCompany.name);
  });

  it("sends a founder to their own blocker page for their own company's blocker", async () => {
    const scene = await buildScene();

    for (const person of [scene.asker, scene.coFounder]) {
      signIn(person);
      expect(await redirectTargetOf(openPage(scene.blockerId))).toBe(
        `/network/blockers/${scene.blockerId}`,
      );
    }
  });

  it('ends in the same not-found page for an Only Volta blocker, a closed one, an unknown one and an id that is not one', async () => {
    const onlyVolta = await buildHelpScene(ctx, { sharingChoice: 'volta_only' });
    const closed = await buildScene();
    await closeBlocker(ctx, closed.asker, closed.blockerId);
    signIn(closed.helper);

    for (const blockerId of [onlyVolta.blockerId, closed.blockerId, randomUUID(), 'not-an-id']) {
      await expect(openPage(blockerId)).rejects.toMatchObject(NOT_FOUND_SIGNAL);
    }
  });

  it.each(['staff', 'coach'] as const)(
    'shows %s the not-available notice and nothing of the blocker',
    async (who) => {
      const scene = await buildScene();
      signIn(scene[who]);

      const page = await renderPage(scene.blockerId);

      expect(page).toContain('This is not available for your account.');
      expect(page).not.toContain('Zebrafinch');
      expect(page).not.toContain('Write a short reply');
    },
  );

  it('shows a founder who is not on the pilot list the notice and nothing of the blocker', async () => {
    const scene = await buildScene();
    signIn(await insertFounder(ctx, scene.helperCompany, { onPilotList: false }));

    const page = await renderPage(scene.blockerId);

    expect(page).toContain('The Founders Circle is not switched on for you yet.');
    expect(page).not.toContain('Zebrafinch');
  });

  it('shows the notice and nothing of the blocker while the off switch is set', async () => {
    const scene = await buildScene();
    contexts.current = offCtx;
    offCtx.connections.session.signIn(scene.helper.id);

    const page = await renderPage(scene.blockerId);

    expect(page).toContain('The Founders Circle is not available right now.');
    expect(page).not.toContain('Zebrafinch');
  });

  it('shows the helper their own reply again, and who asked once the asker tapped "Talk more"', async () => {
    const scene = await buildScene();
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    signIn(scene.helper);

    const before = await renderPage(scene.blockerId);
    await tapTalkMore(await as(ctx, scene.asker), { replyId });
    const after = await renderPage(scene.blockerId);

    expect(before).toContain(SECRET_REPLY);
    expect(before).not.toContain('Write a short reply');
    expect(before).toContain('Offer a short call');
    expect(before).not.toContain('Asked by');
    expect(before).not.toContain(scene.asker.fullName);
    expect(after).toContain(`Asked by: ${scene.asker.fullName}, ${scene.askerCompany.name}`);
    expect(after).toContain('The founder who asked wants to talk more.');
  });

  it('still opens for a founder who helped after the blocker closed, with nothing more to send', async () => {
    const scene = await buildScene();
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await closeBlocker(ctx, scene.asker, scene.blockerId);
    signIn(scene.helper);

    const page = await renderPage(scene.blockerId);

    expect(page).toContain('This blocker has closed. Nothing more can be sent on it.');
    expect(page).toContain(SECRET_REPLY);
    expect(page).not.toContain('Offer a short call');
  });

  it('shows another founder nothing of a reply somebody else sent on the same blocker', async () => {
    const scene = await buildScene();
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    signIn(scene.bystander);

    const page = await renderPage(scene.blockerId);

    expect(page).toContain(HEADLINE);
    expect(page).not.toContain('Quokka');
    expect(page).not.toContain(scene.helper.fullName);
    expect(page).toContain('Write a short reply');
  });
});
