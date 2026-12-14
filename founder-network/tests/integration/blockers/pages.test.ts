/**
 * The blockers feature's three pages against a real (in-memory) database: who gets each one, and
 * what it shows (spec 01 B-1, P-3, P-5; spec 02 A1.7; spec 07 A1.5; CONTRACTS section 0 rule 7
 * and section 4; ASSUMPTIONS B12, B13, B14, I3; Laura 20 Nov, L1).
 *
 * Each page is called as Next.js calls it and its result is rendered to markup. Three things are
 * replaced: the page guard is rebuilt over the test context (there is no Next.js request), the
 * Server Actions are stand-ins (nothing is saved from a rendered page), and the help feature is a
 * marker (its builder tests it; here only whether it is asked, and where its panel sits, matter).
 * The blockers feature's own services and components are the real ones.
 *
 * Every page is also tried as the wrong person: nobody signed in, another company's founder, a
 * founder off the pilot list, staff, and a founder while the off switch is set.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import MyBlockerPage from '@/app/(os)/network/blockers/[blockerId]/page';
import AddBlockerPage from '@/app/(os)/network/blockers/new/page';
import PastBlockersPage from '@/app/(os)/network/past/page';
import type * as PageModule from '@/app-context/page';
import { getRepliesAndOffers, type RepliesAndOffersView } from '@/features/help';
import { err, ok } from '@/lib/result';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { daysAgo } from './blockers-fixtures';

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

vi.mock('@/features/blockers/actions', () => ({
  postBlockerAction: vi.fn(),
  previewBlockersAction: vi.fn(),
  setBlockerStatusAction: vi.fn(),
  submitUpdateWithBlockersAction: vi.fn(),
}));

vi.mock('@/features/help', () => ({
  summariseHelpOnBlockers: vi.fn(() => Promise.resolve([])),
  listMyDidYouTalkQuestions: vi.fn(() => Promise.resolve([])),
  getRepliesAndOffers: vi.fn(),
  RepliesAndOffersPanel: ({ view }: { readonly view: RepliesAndOffersView }): ReactElement =>
    createElement('div', { 'data-part': 'replies' }, `${REPLIES_MARK}:${view.blockerId}`),
  DidYouTalkPrompt: (): null => null,
}));
vi.mock('@/features/tidy', () => ({ tidyBlockers: vi.fn(), readNewTopicOffer: vi.fn() }));
vi.mock('@/features/board', () => ({
  listBestAnswersForTopics: vi.fn(() => Promise.resolve([])),
  countBeenThereBlockers: vi.fn(() => Promise.resolve(0)),
}));

const REPLIES_MARK = 'REPLIES-AND-OFFERS-PANEL';
const OPEN_HEADLINE = 'Zebrafinch-headline: enterprise buyer has gone quiet';
const OPEN_WORDING = 'Zebrafinch-wording: procurement stopped answering after the pilot.';
const VOLTA_ONLY_HEADLINE = 'Quokka-headline: runway is shorter than the board knows';
const CLOSED_HEADLINE = 'Numbat-headline: first hire fell through twice';
const WHAT_HELPED = 'Numbat-answer: paid a contractor for a two-week trial first.';
const NOT_AVAILABLE_FOR_YOU = 'The Founders Circle is not switched on for you yet.';
const NOT_AVAILABLE_NOW = 'The Founders Circle is not available right now.';

/** What Next.js throws for `notFound()`. */
const NOT_FOUND_SIGNAL = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

/** A page's markup with the quotes and apostrophes React escapes turned back into text. */
async function render(page: Promise<ReactElement>): Promise<string> {
  return renderToStaticMarkup(await page)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** Calls the blocker's own page as Next.js does, with the dynamic segment of its address. */
function openBlockerPage(blockerId: string): Promise<ReactElement> {
  return MyBlockerPage({ params: Promise.resolve({ blockerId }) });
}

function signInAddress(page: string): string {
  return `/sign-in?returnTo=${encodeURIComponent(page)}`;
}

describe('the blockers feature’s pages', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let priya: TestPerson;
  let coFounder: TestPerson;
  let outsider: TestPerson;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;
  let openBlockerId: string;
  let voltaOnlyBlockerId: string;
  let closedBlockerId: string;

  function signIn(person: TestPerson): void {
    ctx.connections.session.signIn(person.id);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);

    const company = await insertCompany(ctx);
    priya = await insertFounder(ctx, company, { fullName: 'Priya Raman' });
    coFounder = await insertFounder(ctx, company, { fullName: 'Tomas Lind' });
    outsider = await insertFounder(ctx, await insertCompany(ctx));
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
    staff = await insertStaff(ctx);

    openBlockerId = (
      await postBlocker(ctx, priya, {
        topicId: TEST_TOPICS.firstCustomer.id,
        sharingChoice: 'with_name',
        headline: OPEN_HEADLINE,
        wording: OPEN_WORDING,
      })
    ).blockerId;
    voltaOnlyBlockerId = (
      await postBlocker(ctx, priya, { sharingChoice: 'volta_only', headline: VOLTA_ONLY_HEADLINE })
    ).blockerId;
    closedBlockerId = (
      await postBlocker(ctx, priya, {
        topicId: TEST_TOPICS.hiring.id,
        headline: CLOSED_HEADLINE,
        at: daysAgo(ctx, 20),
      })
    ).blockerId;
    await closeBlocker(ctx, priya, closedBlockerId, {
      whatHelped: WHAT_HELPED,
      shareWhatHelped: true,
      at: daysAgo(ctx, 2),
    });
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(getRepliesAndOffers)
      .mockReset()
      .mockImplementation((_ctx, input) =>
        Promise.resolve(
          ok({ viewer: 'co_founder', blockerId: input.blockerId, replies: [], callOffers: [] }),
        ),
      );
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('/network/blockers/new', () => {
    it('shows a founder the box and a button that reads "Next"', async () => {
      signIn(priya);

      const markup = await render(AddBlockerPage());

      expect(markup).toContain('Add a blocker');
      expect(markup).toContain('Anything new?');
      expect(markup.match(/<textarea\b/g)).toHaveLength(1);
      expect(markup).toContain('+ Add blocker (1)');
      expect(markup).toContain('>Next<');
      expect(markup).not.toContain('Submit');
    });

    it('shows the cap message in place of the box once the company has 4 open blockers', async () => {
      const founder = await insertFounder(ctx, await insertCompany(ctx));
      for (let count = 0; count < 4; count += 1) await postBlocker(ctx, founder);
      signIn(founder);

      const markup = await render(AddBlockerPage());

      expect(markup).toContain('You have 4 open blockers. Close one to add another.');
      expect(markup).not.toContain('<textarea');
      expect(markup).not.toContain('>Next<');
    });

    it('sends a signed-out person to sign-in, and back to this address', async () => {
      expect(await redirectTargetOf(AddBlockerPage())).toBe(signInAddress('/network/blockers/new'));
    });

    it('shows staff, a founder off the pilot list and a founder under the off switch one notice and no box', async () => {
      for (const person of [staff, founderOffThePilot]) {
        signIn(person);
        const markup = await render(AddBlockerPage());

        expect(markup).toContain('role="status"');
        expect(markup).not.toContain('<textarea');
        expect(markup).not.toContain('Anything new?');
      }

      contexts.current = offCtx;
      offCtx.connections.session.signIn(priya.id);
      const switchedOff = await render(AddBlockerPage());

      expect(switchedOff).toContain(NOT_AVAILABLE_NOW);
      expect(switchedOff).not.toContain('<textarea');
    });
  });

  describe('/network/blockers/[blockerId]', () => {
    it('shows the founder their open blocker, then its replies, then the status buttons and "Take down"', async () => {
      signIn(priya);

      const markup = await render(openBlockerPage(openBlockerId));

      const places = [
        OPEN_HEADLINE,
        OPEN_WORDING,
        `${REPLIES_MARK}:${openBlockerId}`,
        'Still stuck',
        'No longer a priority',
        'Take down',
      ].map((text) => markup.indexOf(text));
      expect(places.every((place) => place >= 0)).toBe(true);
      expect(places).toEqual([...places].sort((left, right) => left - right));
      expect(markup).toContain('Shared with your name and company');
      expect(getRepliesAndOffers).toHaveBeenCalledTimes(1);
      expect(vi.mocked(getRepliesAndOffers).mock.calls[0]?.[1]).toEqual({
        blockerId: openBlockerId,
      });
    });

    it('shows a co-founder the same blocker with the same buttons', async () => {
      signIn(coFounder);

      const markup = await render(openBlockerPage(voltaOnlyBlockerId));

      expect(markup).toContain(VOLTA_ONLY_HEADLINE);
      expect(markup).toContain('Only Volta sees this');
      expect(markup).toContain('Still stuck');
      expect(markup).toContain('Take down');
    });

    it('has no control to edit a posted blocker or to change who sees it', async () => {
      signIn(priya);

      const markup = await render(openBlockerPage(openBlockerId));

      expect(markup).not.toMatch(/<(input|textarea|select)\b/);
      expect(markup).not.toContain('Use my own words');
      expect(markup).not.toContain('Who sees this?');
    });

    it('shows a closed blocker with how it ended, and asks the help feature for nothing', async () => {
      signIn(priya);

      const markup = await render(openBlockerPage(closedBlockerId));

      expect(markup).toContain(CLOSED_HEADLINE);
      expect(markup).toContain('How it ended');
      expect(markup).toContain(WHAT_HELPED);
      expect(markup).toContain('Shared with founders');
      expect(markup).not.toContain(REPLIES_MARK);
      expect(markup).not.toContain('<button');
      expect(markup).not.toContain('Take down');
      expect(getRepliesAndOffers).not.toHaveBeenCalled();
    });

    it('shows the blocker without the panel when the help feature says it is no longer open', async () => {
      vi.mocked(getRepliesAndOffers).mockResolvedValue(
        err({ code: 'not_found', reason: 'blocker_not_open_for_help', message: 'Closed.' }),
      );
      signIn(priya);

      const markup = await render(openBlockerPage(openBlockerId));

      expect(markup).toContain(OPEN_HEADLINE);
      expect(markup).not.toContain(REPLIES_MARK);
    });

    it('gives another company’s founder the not-found page for a shared, an Only Volta and a closed blocker alike', async () => {
      signIn(outsider);

      for (const blockerId of [openBlockerId, voltaOnlyBlockerId, closedBlockerId]) {
        await expect(openBlockerPage(blockerId)).rejects.toMatchObject(NOT_FOUND_SIGNAL);
      }
      expect(getRepliesAndOffers).not.toHaveBeenCalled();
    });

    it('gives the not-found page for an id that names no blocker, and for one that is not an id', async () => {
      signIn(priya);

      await expect(openBlockerPage('5c0f6a0e-0000-4000-8000-00000000dead')).rejects.toMatchObject(
        NOT_FOUND_SIGNAL,
      );
      await expect(openBlockerPage('not-an-id')).rejects.toMatchObject(NOT_FOUND_SIGNAL);
    });

    it('sends a signed-out person to sign-in, and back to this exact blocker', async () => {
      expect(await redirectTargetOf(openBlockerPage(openBlockerId))).toBe(
        signInAddress(`/network/blockers/${openBlockerId}`),
      );
    });

    it('shows staff, a founder off the pilot list and a founder under the off switch one notice and nothing of the blocker', async () => {
      signIn(staff);
      const asStaff = await render(openBlockerPage(openBlockerId));
      signIn(founderOffThePilot);
      const offThePilot = await render(openBlockerPage(openBlockerId));
      contexts.current = offCtx;
      offCtx.connections.session.signIn(priya.id);
      const switchedOff = await render(openBlockerPage(openBlockerId));

      expect(offThePilot).toContain(NOT_AVAILABLE_FOR_YOU);
      expect(switchedOff).toContain(NOT_AVAILABLE_NOW);
      for (const markup of [asStaff, offThePilot, switchedOff]) {
        expect(markup).toContain('role="status"');
        expect(markup).not.toContain(OPEN_HEADLINE);
        expect(markup).not.toContain(OPEN_WORDING);
        expect(markup).not.toContain('Take down');
      }
      expect(getRepliesAndOffers).not.toHaveBeenCalled();
    });
  });

  describe('/network/past', () => {
    it('lists the company’s ended blockers with how each ended, and none that is still open', async () => {
      signIn(coFounder);

      const markup = await render(PastBlockersPage());

      expect(markup).toContain('Past blockers');
      expect(markup).toContain(CLOSED_HEADLINE);
      expect(markup).toContain('Solved');
      expect(markup).toContain(WHAT_HELPED);
      expect(markup).not.toContain(OPEN_HEADLINE);
      expect(markup).not.toContain(VOLTA_ONLY_HEADLINE);
    });

    it('never opens a conversation: nothing is asked of the help feature and no entry is a link', async () => {
      signIn(priya);

      const markup = await render(PastBlockersPage());

      expect(getRepliesAndOffers).not.toHaveBeenCalled();
      expect(markup).not.toContain(REPLIES_MARK);
      expect(markup).not.toContain('/network/blockers/');
      expect(markup).not.toContain('/network/board/');
    });

    it('shows another company’s founder none of them', async () => {
      signIn(outsider);

      const markup = await render(PastBlockersPage());

      expect(markup).toContain('No past blockers yet');
      expect(markup).not.toContain(CLOSED_HEADLINE);
      expect(markup).not.toContain(WHAT_HELPED);
    });

    it('sends a signed-out person to sign-in, and back to this address', async () => {
      expect(await redirectTargetOf(PastBlockersPage())).toBe(signInAddress('/network/past'));
    });

    it('shows staff, a founder off the pilot list and a founder under the off switch one notice and no blocker', async () => {
      signIn(staff);
      const asStaff = await render(PastBlockersPage());
      signIn(founderOffThePilot);
      const offThePilot = await render(PastBlockersPage());
      contexts.current = offCtx;
      offCtx.connections.session.signIn(priya.id);
      const switchedOff = await render(PastBlockersPage());

      for (const markup of [asStaff, offThePilot, switchedOff]) {
        expect(markup).toContain('role="status"');
        expect(markup).not.toContain(CLOSED_HEADLINE);
        expect(markup).not.toContain(WHAT_HELPED);
      }
    });
  });
});
