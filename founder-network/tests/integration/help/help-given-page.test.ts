/**
 * The "Help you've given" page itself, `/network/help-given`, against a real (in-memory)
 * database: who gets it, where everyone else is sent, and what it shows (Preksha, 30 Nov;
 * ASSUMPTIONS G19, I3; spec 07 A1.5; CONTRACTS section 0 rule 7 and section 4).
 *
 * The page is called as Next.js calls it and its result is rendered to markup. The page guard is
 * rebuilt over the test context (there is no Next.js request), and the settings and matching
 * features are plain data (CONTRACTS section 0, rule 3). The help feature's own service and
 * components are the real ones.
 */

import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import HelpGivenPage from '@/app/(os)/network/help-given/page';
import type * as PageModule from '@/app-context/page';
import { markReplyHelped } from '@/features/help/service';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertFounder,
  insertStartingTopics,
  sendReply,
  type TestPerson,
} from '../../support/factories';

import { as, buildHelpScene } from './help-fixtures';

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
  getMyContactDetails: vi.fn(),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

const HEADLINE = 'Zebrafinch-headline: enterprise buyer has gone quiet';
const SECRET_REPLY = 'Quokka-reply: we asked our champion to book 15 minutes.';

/** The page's words, with the quotes and apostrophes React escapes turned back into text. */
async function renderPage(): Promise<string> {
  return renderToStaticMarkup(await HelpGivenPage())
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

describe('the "Help you\'ve given" page', () => {
  let ctx: TestContext;

  function signIn(person: TestPerson): void {
    ctx.connections.session.signIn(person.id);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
  });

  afterAll(() => ctx.db.close());

  it('sends someone who is not signed in to sign-in, and back to this address', async () => {
    expect(await redirectTargetOf(HelpGivenPage())).toBe(
      `/sign-in?returnTo=${encodeURIComponent('/network/help-given')}`,
    );
  });

  it('shows the founder their own reply, where it stands, and the blocker as shared', async () => {
    const scene = await buildHelpScene(ctx, { headline: HEADLINE });
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await markReplyHelped(await as(ctx, scene.asker), { replyId });
    signIn(scene.helper);

    const page = await renderPage();

    expect(page).toContain("Help you've given");
    expect(page).toContain(HEADLINE);
    expect(page).toContain('a founder (name not shared)');
    expect(page).toContain('Your reply');
    expect(page).toContain(SECRET_REPLY);
    expect(page).toContain('Sent today');
    expect(page).toContain('It helped');
    expect(page).not.toContain(scene.asker.fullName);
    expect(page).not.toContain(scene.askerCompany.name);
  });

  it('shows a closed blocker as "Closed", with no link to its page', async () => {
    const scene = await buildHelpScene(ctx, { headline: HEADLINE });
    await sendReply(ctx, scene.helper, scene.blockerId);
    await closeBlocker(ctx, scene.asker, scene.blockerId);
    signIn(scene.helper);

    const markup = renderToStaticMarkup(await HelpGivenPage());

    expect(markup).toContain('Closed');
    expect(markup).not.toContain(`/network/board/${scene.blockerId}`);
  });

  it("shows the helper's co-founder an empty list, not the helper's reply", async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    signIn(await insertFounder(ctx, scene.helperCompany));

    const page = await renderPage();

    expect(page).toContain("You haven't sent a reply or a call offer yet.");
    expect(page).not.toContain('Quokka');
  });

  it('shows a founder who is not on the pilot list the notice and nothing of the list', async () => {
    const scene = await buildHelpScene(ctx);
    signIn(await insertFounder(ctx, scene.helperCompany, { onPilotList: false }));

    const page = await renderPage();

    expect(page).toContain('The Founders Circle is not switched on for you yet.');
    expect(page).not.toContain("Help you've given");
  });

  it.each(['staff', 'coach'] as const)('shows %s the not-available notice', async (who) => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    signIn(scene[who]);

    const page = await renderPage();

    expect(page).toContain('This is not available for your account.');
    expect(page).not.toContain('Quokka');
  });
});
