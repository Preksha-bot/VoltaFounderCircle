/**
 * The network page itself, `/network`, against a real (in-memory) database: who gets it, what
 * sits where, and what each address opens (F5; spec 01 P-1; spec 03 R30, R37, R41, R45; spec 07
 * A1.5; CONTRACTS section 0 rule 7 and section 4; ASSUMPTIONS F2, I3).
 *
 * The page is called as Next.js calls it and its result is rendered to markup. Two things are
 * replaced: the page guard is rebuilt over the test context (there is no Next.js request), and
 * the blockers feature is a marker (its builder tests it; here only its place on the page
 * matters). The board's own services and components are the real ones.
 */

import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import NetworkPage from '@/app/(os)/network/page';
import type * as PageModule from '@/app-context/page';
import type { PersonContext } from '@/app-context/types';
import { getMyOpenBlockersSection, type MyOpenBlockersSectionView } from '@/features/blockers';
import { FounderDirectoryPanel } from '@/features/board';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertBeenThereHistory,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { blockerIdEnding, daysAgo } from './board-fixtures';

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

vi.mock('@/features/blockers', () => ({
  getMyOpenBlockersSection: vi.fn((ctx: PersonContext): Promise<MyOpenBlockersSectionView> =>
    Promise.resolve({
      cards: [],
      slots: { openCount: 0, maxOpen: 4, remaining: 4 },
      now: ctx.clock.now(),
    }),
  ),
  MyOpenBlockersSection: (): ReactElement =>
    createElement('div', { 'data-part': 'own-blockers' }, OWN_BLOCKERS_MARK),
}));

vi.mock('@/features/board/actions', () => ({
  markAnswerHelpfulAction: vi.fn(),
  removeBeenThereAction: vi.fn(),
  tapBeenThereAction: vi.fn(),
}));

const OWN_BLOCKERS_MARK = 'OWN-BLOCKERS-SECTION';

const GRANTS_CARD = blockerIdEnding(1);
const HIRING_CARD = blockerIdEnding(2);
const GRANTS_HEADLINE = 'Grant decision is three months late';
const HIRING_HEADLINE = 'First engineering hire keeps falling through';
const GRANTS_ANSWER = 'Asked the programme officer for a call instead of waiting.';
const HIRING_ANSWER = 'Paid a contractor for a two-week trial before making an offer.';
const LUMEN_DESCRIPTION = 'Schedules home-care visits';

type Address = Readonly<Record<string, string | string[] | undefined>>;

/** Calls the page as Next.js does, with the search parameters of its address. */
function openPage(address: Address = {}): Promise<ReactElement> {
  return NetworkPage({ searchParams: Promise.resolve(address) });
}

/** The page's markup with the quotes and apostrophes React escapes turned back into text. */
async function renderPage(address: Address = {}): Promise<string> {
  return renderToStaticMarkup(await openPage(address))
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** Every element in what a page returned, before anything is rendered: the props as handed over. */
function elementsIn(node: ReactNode): ReactElement<{ readonly children?: ReactNode }>[] {
  return Children.toArray(node).flatMap((child) =>
    isValidElement<{ readonly children?: ReactNode }>(child)
      ? [child, ...elementsIn(child.props.children)]
      : [],
  );
}

describe('the network page', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let viewer: TestPerson;
  let mei: TestPerson;
  let newcomer: TestPerson;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;
  let coach: TestPerson;

  function signIn(person: TestPerson): void {
    ctx.connections.session.signIn(person.id);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);

    viewer = await insertFounder(ctx, await insertCompany(ctx), { fullName: 'Priya Raman' });
    newcomer = await insertFounder(ctx, await insertCompany(ctx));
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
    // Mei is on Volta's consent list, so the directory shows her (F6; Laura 20 Nov, L4).
    mei = await insertFounder(
      ctx,
      await insertCompany(ctx, { name: 'Lumen Health', description: LUMEN_DESCRIPTION }),
      { fullName: 'Mei Tanaka', saidYesToDirectory: true },
    );

    await postBlocker(ctx, mei, {
      id: GRANTS_CARD,
      topicId: TEST_TOPICS.grants.id,
      headline: GRANTS_HEADLINE,
      at: daysAgo(ctx, 3),
    });
    await postBlocker(ctx, mei, {
      id: HIRING_CARD,
      topicId: TEST_TOPICS.hiring.id,
      headline: HIRING_HEADLINE,
    });
    await insertBeenThereHistory(ctx, viewer, TEST_TOPICS.grants.id);

    for (const answer of [
      { topicId: TEST_TOPICS.grants.id, whatHelped: GRANTS_ANSWER },
      { topicId: TEST_TOPICS.hiring.id, whatHelped: HIRING_ANSWER },
    ]) {
      const solved = await postBlocker(ctx, mei, { topicId: answer.topicId, at: daysAgo(ctx, 30) });
      await closeBlocker(ctx, mei, solved.blockerId, {
        whatHelped: answer.whatHelped,
        shareWhatHelped: true,
        at: daysAgo(ctx, 5),
      });
    }
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(getMyOpenBlockersSection).mockClear();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('who gets the page', () => {
    it('sends a signed-out person to sign-in, and back to the exact address they asked for', async () => {
      const plain = await redirectTargetOf(openPage());
      const findHelp = await redirectTargetOf(openPage({ tab: 'find', topic: 'grants' }));

      expect(plain).toBe(`/sign-in?returnTo=${encodeURIComponent('/network')}`);
      expect(findHelp).toBe(
        `/sign-in?returnTo=${encodeURIComponent('/network?tab=find&topic=grants')}`,
      );
    });

    it('shows staff, a coach and a founder off the pilot list one notice and nothing of the feature', async () => {
      for (const person of [staff, coach, founderOffThePilot]) {
        signIn(person);

        const markup = await renderPage();

        expect(markup).toContain('role="status"');
        expect(markup).not.toContain(OWN_BLOCKERS_MARK);
        expect(markup).not.toContain('How can I help?');
        expect(markup).not.toContain(GRANTS_HEADLINE);
      }
      expect(getMyOpenBlockersSection).not.toHaveBeenCalled();
    });

    it('tells a founder off the pilot list that the network is not switched on for them', async () => {
      signIn(founderOffThePilot);

      expect(await renderPage()).toContain('The Founders Circle is not switched on for you yet.');
    });

    it('shows a founder the same one notice while the off switch is set', async () => {
      contexts.current = offCtx;
      offCtx.connections.session.signIn(viewer.id);

      const markup = await renderPage({ tab: 'find' });

      expect(markup).toContain('The Founders Circle is not available right now.');
      expect(markup).not.toContain(OWN_BLOCKERS_MARK);
      expect(markup).not.toContain(GRANTS_ANSWER);
      expect(getMyOpenBlockersSection).not.toHaveBeenCalled();
    });
  });

  describe('what sits where', () => {
    it('puts the title first, then the founder’s own blockers, then the tabs, then the board', async () => {
      signIn(viewer);

      const markup = await renderPage();

      const order = [
        '<h1',
        OWN_BLOCKERS_MARK,
        'aria-label="Founders Circle sections"',
        "You've been there",
      ].map((part) => markup.indexOf(part));
      expect(order.every((position) => position > -1)).toBe(true);
      expect(order).toEqual([...order].sort((left, right) => left - right));
      expect(markup).toMatch(/<h1[^>]*>Founders Circle<\/h1>/);
    });

    it('shows the founder’s own blockers above the tabs on every tab', async () => {
      signIn(viewer);

      for (const tab of ['help', 'find', 'directory']) {
        const markup = await renderPage({ tab });

        expect(markup.indexOf(OWN_BLOCKERS_MARK)).toBeGreaterThan(-1);
        expect(markup.indexOf(OWN_BLOCKERS_MARK)).toBeLessThan(markup.indexOf('<nav'));
      }
    });
  });

  describe('"How can I help?"', () => {
    it('is the tab that opens when the address names none, or one it does not know', async () => {
      signIn(viewer);

      for (const address of [{}, { tab: 'founders' }]) {
        const markup = await renderPage(address);

        expect(markup).toMatch(/<a[^>]*aria-current="page"[^>]*>How can I help\?/);
        expect(markup).toContain(GRANTS_HEADLINE);
        expect(markup).toContain(HIRING_HEADLINE);
      }
    });

    it('lists the blockers the founder has been through first, under "You\'ve been there"', async () => {
      signIn(viewer);

      const markup = await renderPage();

      const order = ["You've been there", GRANTS_HEADLINE, 'Newest first', HIRING_HEADLINE].map(
        (part) => markup.indexOf(part),
      );
      expect(order.every((position) => position > -1)).toBe(true);
      expect(order).toEqual([...order].sort((left, right) => left - right));
    });

    it('shows the size of that group on the tab, whichever tab is open', async () => {
      signIn(viewer);

      for (const tab of ['help', 'find', 'directory']) {
        expect(await renderPage({ tab })).toMatch(
          /How can I help\?<span[^>]*><span aria-hidden="true">1<\/span>/,
        );
      }
    });

    it('shows no number and no top group to a founder who has been through nothing', async () => {
      signIn(newcomer);

      const markup = await renderPage();

      expect(markup).not.toMatch(/How can I help\?<span/);
      expect(markup).not.toContain("You've been there");
      expect(markup).toContain(GRANTS_HEADLINE);
    });

    it('ignores a topic and search words in its address: its own search starts empty (30 Nov)', async () => {
      signIn(viewer);

      const markup = await renderPage({ topic: 'hiring', q: 'grant' });

      expect(markup).toContain(GRANTS_HEADLINE);
      expect(markup).toContain(HIRING_HEADLINE);
      expect(markup).toMatch(/<input[^>]*type="search"[^>]*value=""/);
      expect(markup).toContain('<option value="" selected="">All topics</option>');
      expect(markup).not.toContain('Showing');
    });
  });

  describe('Find help', () => {
    it('opens with an empty search box, every topic and every shared answer', async () => {
      signIn(viewer);

      const markup = await renderPage({ tab: 'find' });

      expect(markup).toMatch(/<a[^>]*aria-current="page"[^>]*>Find help/);
      expect(markup).toMatch(/<input[^>]*type="search"[^>]*value=""/);
      expect(markup).toContain('<option value="" selected="">All topics</option>');
      expect(markup).toContain(GRANTS_ANSWER);
      expect(markup).toContain(HIRING_ANSWER);
      expect(markup).not.toContain(GRANTS_HEADLINE);
    });

    it('has the topic of its address already picked, and lists that topic’s answers only', async () => {
      signIn(viewer);

      const markup = await renderPage({ tab: 'find', topic: 'grants' });

      expect(markup).toContain(
        '<option value="grants" selected="">Grants and non-dilutive funding</option>',
      );
      expect(markup).toMatch(/<input[^>]*type="search"[^>]*value=""/);
      expect(markup).toContain(GRANTS_ANSWER);
      expect(markup).not.toContain(HIRING_ANSWER);
    });

    it('ignores a topic that is not on the topic list, and free text given as one', async () => {
      signIn(viewer);

      for (const topic of ['no-such-topic', "Sales' or 1=1 --", '<script>alert(1)</script>']) {
        const markup = await renderPage({ tab: 'find', topic });

        expect(markup).toContain('<option value="" selected="">All topics</option>');
        expect(markup).toContain(GRANTS_ANSWER);
        expect(markup).toContain(HIRING_ANSWER);
        expect(markup).not.toContain('<script>');
      }
    });

    it('searches by the words of its address and shows them again in the box', async () => {
      signIn(viewer);

      const markup = await renderPage({ tab: 'find', q: 'contractor' });

      expect(markup).toMatch(/<input[^>]*type="search"[^>]*value="contractor"/);
      expect(markup).toContain(HIRING_ANSWER);
      expect(markup).not.toContain(GRANTS_ANSWER);
    });

    it('says that no answer matches when the search finds none', async () => {
      signIn(viewer);

      const markup = await renderPage({ tab: 'find', q: 'zebra' });

      expect(markup).toContain('No answers match');
      expect(markup).not.toContain(GRANTS_ANSWER);
    });

    it('gives every answer of another company "This helped", not pressed and with no number yet (F7)', async () => {
      signIn(viewer);

      const markup = await renderPage({ tab: 'find' });

      expect(markup.match(/<button[^>]*aria-pressed="false"[^>]*>/g)).toHaveLength(2);
      expect(markup).not.toContain('aria-pressed="true"');
      expect(markup).not.toContain('found this helpful');
    });

    it('shows Mei her own company’s answers with no "This helped" button (F7)', async () => {
      signIn(mei);

      const markup = await renderPage({ tab: 'find' });

      expect(markup).toContain(GRANTS_ANSWER);
      expect(markup).not.toContain('aria-pressed');
      expect(markup).not.toContain('This helped');
    });
  });

  describe('Founder directory', () => {
    it('lists the founders who are listed, by name and company, and nothing of the other tabs', async () => {
      signIn(viewer);

      const markup = await renderPage({ tab: 'directory' });

      expect(markup).toMatch(/<a[^>]*aria-current="page"[^>]*>Founder directory/);
      expect(markup).toContain('Mei Tanaka');
      expect(markup).toContain('Lumen Health');
      expect(markup).not.toContain('Priya Raman');
      expect(markup).not.toContain(GRANTS_HEADLINE);
      expect(markup).not.toContain(GRANTS_ANSWER);
    });

    it('hands the directory tab one entry per company, and nothing the company did not choose to show', async () => {
      signIn(viewer);

      const panel = elementsIn(await openPage({ tab: 'directory' })).find(
        (element) => element.type === FounderDirectoryPanel,
      );
      const markup = await renderPage({ tab: 'directory' });

      // Lumen Health has no directory profile in the OS (Preksha, 30 Nov: the company card).
      expect(panel?.props).toEqual({
        entries: [
          {
            companyName: 'Lumen Health',
            companyDescription: null,
            logoUrl: null,
            websiteUrl: null,
            founders: [{ fullName: 'Mei Tanaka', photoUrl: null }],
          },
        ],
      });
      expect(JSON.stringify(panel?.props)).not.toContain(LUMEN_DESCRIPTION);
      expect(JSON.stringify(panel?.props)).not.toContain(mei.id);
      expect(markup).not.toContain(LUMEN_DESCRIPTION);
    });
  });
});
