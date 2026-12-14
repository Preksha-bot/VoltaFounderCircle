/**
 * The Confirm page itself, `/email/[action]/[token]`, rendered to HTML without Next.js: what a
 * person (or a mail scanner) gets when a no-login link is opened (F8; spec 01 E-8; spec 07 A1.6
 * to A1.8, A1.10; ASSUMPTIONS H4, I4; CONTRACTS, section 0 rule 7 and positions 14 and 16).
 *
 * The real page and the real components run here. Only the source of the request's context is
 * swapped for the test context; the features that own the answers are the stand-ins of
 * `./digest-fixtures` (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3).
 */

import { randomUUID } from 'node:crypto';

import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import EmailConfirmPage from '@/app/email/[action]/[token]/page';
import type * as PageModule from '@/app-context/page';
import type { EmailLinkInput, EmailLinkPayload } from '@/features/digest';
import { addDays } from '@/lib/clock';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';

import {
  addAsk,
  addDidYouTalkDue,
  addOwnBlocker,
  addSharedBlocker,
  ALL_SWITCHES_ON,
  fakeNetwork,
  resetFakeNetwork,
  writesAskedOfOtherFeatures,
} from './digest-fixtures';

const harness = vi.hoisted(() => ({
  /** The context the page is rendered on. Set per test: the usual one, or the network off. */
  ctx: undefined as TestContext | undefined,
}));

vi.mock('@/app-context/page', async (importOriginal) => ({
  ...(await importOriginal<typeof PageModule>()),
  getRequestContext: (): Promise<TestContext> => {
    if (harness.ctx === undefined) throw new Error('The test did not set a context.');
    return Promise.resolve(harness.ctx);
  },
}));

vi.mock('@/features/matching', async () => (await import('./digest-fixtures')).matchingModule());
vi.mock('@/features/help', async () => (await import('./digest-fixtures')).helpModule());
vi.mock('@/features/blockers', async () => (await import('./digest-fixtures')).blockersModule());
vi.mock('@/features/board', async () => (await import('./digest-fixtures')).boardModule());
vi.mock('@/features/settings', async () => (await import('./digest-fixtures')).settingsModule());

const SENT_AT = new Date(TEST_NOW);
const HEADLINE = 'Enterprise buyer has gone quiet after a pilot';

function countOf(html: string, pattern: RegExp): number {
  return (html.match(pattern) ?? []).length;
}

/**
 * The page's own markup: everything up to the end of its `<main>`.
 *
 * Rendered outside Next.js, React itself appends one small script after a form whose `action` is
 * a function (it holds a submit back until the page's code has loaded; it submits nothing). In
 * the running app the action is a Server Action reference and the form posts as plain HTML. So
 * the test looks for a script where the page could have put one: inside its own markup.
 */
function pageMarkupOf(html: string): string {
  const end = html.indexOf('</main>');
  if (end === -1) throw new Error('The page did not render a <main>.');
  return html.slice(0, end);
}

describe('the Confirm page of a no-login link', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let personId: string;

  function linkFor(payload: EmailLinkPayload, validDays = 14): EmailLinkInput {
    return {
      action: payload.action,
      token: ctx.linkSigner.sign(payload, addDays(SENT_AT, validDays)),
    };
  }

  function stopLink(): EmailLinkInput {
    return linkFor({ purpose: 'email_link', action: 'stop', personId }, 90);
  }

  function notThisTimeLink(namedAuthor?: {
    fullName: string;
    companyName: string;
  }): EmailLinkInput {
    const askId = addAsk(personId, addSharedBlocker({ headline: HEADLINE, namedAuthor }));
    return linkFor({ purpose: 'email_link', action: 'not_this_time', personId, askId });
  }

  function didYouTalkLink(): EmailLinkInput {
    const offerId = addDidYouTalkDue({
      blockerId: addOwnBlocker(personId),
      askerId: personId,
      helperId: randomUUID(),
      helperFirstName: 'Mei',
      bookingTappedAt: SENT_AT,
    });
    return linkFor({
      purpose: 'email_link',
      action: 'did_you_talk',
      personId,
      offerId,
      answer: 'yes_it_helped',
    });
  }

  /** Opens the page as a browser does, and returns the HTML it gets. */
  async function open(link: EmailLinkInput, query: Record<string, string> = {}): Promise<string> {
    const page = await EmailConfirmPage({
      params: Promise.resolve(link),
      searchParams: Promise.resolve(query),
    });
    return renderToStaticMarkup(page);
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

  it('changes nothing when it is opened, however often', async () => {
    const links = [stopLink(), notThisTimeLink(), didYouTalkLink()];

    for (const link of [...links, ...links]) await open(link);

    expect(writesAskedOfOtherFeatures()).toBe(0);
    expect(fakeNetwork.switches.size).toBe(0);
  });

  it('shows one form with one Confirm button, and nothing that submits by itself', async () => {
    for (const link of [stopLink(), notThisTimeLink(), didYouTalkLink()]) {
      const html = await open(link);

      expect(countOf(html, /<form\b/g)).toBe(1);
      expect(countOf(html, /<button\b/g)).toBe(1);
      expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Confirm<\/button>/);
      expect(countOf(html, /<input /g)).toBe(2);
      expect(countOf(html, /<input[^>]*type="hidden"/g)).toBe(2);
      expect(html).toContain(`value="${link.token}"`);
      expect(pageMarkupOf(html)).not.toContain('<script');
    }
  });

  it('shows the choice again: the headline of the ask, the answer about to be saved', async () => {
    expect(await open(stopLink())).toContain('<h1');
    expect(await open(notThisTimeLink())).toContain(HEADLINE);
    const question = await open(didYouTalkLink());
    expect(question).toContain('Did you and Mei talk?');
    expect(question).toContain('Yes, it helped');
  });

  it('shows only what the email showed: never who asked, and nothing about the person', async () => {
    const html = await open(
      notThisTimeLink({ fullName: 'Sam Oduya', companyName: 'Brightwater AI' }),
    );

    expect(html).not.toContain('Sam');
    expect(html).not.toContain('Brightwater');
    expect(html).not.toContain(personId);
  });

  it('shows what is on record and no button once the answer is saved', async () => {
    fakeNetwork.switches.set(personId, { ...ALL_SWITCHES_ON, isDigestOn: false });

    const html = await open(stopLink());

    expect(html).toContain('is stopped');
    expect(html).not.toContain('<form');
    expect(html).not.toContain('<button');
  });

  it('gives a plain message and a link to sign in for a link that cannot be used', async () => {
    const expired = notThisTimeLink();
    const changed = { action: 'stop', token: `${stopLink().token}x` };
    const unknownWord = { action: 'close_blocker', token: stopLink().token };
    ctx.clock.set(addDays(SENT_AT, 14));

    for (const link of [expired, changed, unknownWord]) {
      const html = await open(link);

      expect(html).not.toContain('<form');
      expect(html).not.toContain('<button');
      expect(html).toMatch(/href="\/sign-in\?returnTo=[^"]+"/);
      expect(html).not.toContain(HEADLINE);
    }
    expect(await open(expired)).toContain('This link has expired');
    expect(await open(changed)).toContain('This link can&#x27;t be used');
    expect(writesAskedOfOtherFeatures()).toBe(0);
  });

  it('says so above the button after a Confirm that did not save', async () => {
    const link = stopLink();

    expect(await open(link)).not.toContain('role="alert"');
    const html = await open(link, { notSaved: '1' });

    expect(html).toContain('role="alert"');
    expect(countOf(html, /<button\b/g)).toBe(1);
  });

  describe('while the off switch is set', () => {
    beforeEach(() => {
      harness.ctx = offCtx;
    });

    it('shows the two answers the not-available notice and nothing else of the feature', async () => {
      for (const link of [notThisTimeLink(), didYouTalkLink()]) {
        const html = await open(link);

        expect(html).toContain('The Founders Circle is not available right now.');
        expect(html).not.toContain('<form');
        expect(html).not.toContain(HEADLINE);
        expect(html).not.toContain('Mei');
      }
    });

    it('still shows "Stop these emails" with its Confirm button', async () => {
      const html = await open(stopLink());

      expect(html).toContain('Stop these emails');
      expect(countOf(html, /<button\b/g)).toBe(1);
    });
  });
});
