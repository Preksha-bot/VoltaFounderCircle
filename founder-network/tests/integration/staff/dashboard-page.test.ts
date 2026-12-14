/**
 * The dashboard page itself, `/staff/dashboard`, against a real (in-memory) database: who gets
 * it, who gets the "New topics" and "Subtopic pile" sections, the pilot list and the links to a
 * blocker's page with it, and what it never shows (F14; connection C7; spec 01 L-3, L-5; spec 07
 * A1.5; CONTRACTS section 0 rule 7 and section 4; ASSUMPTIONS I1, I3, I6, D5, D6; Laura 20 Nov,
 * L2, L5; Laura's main list, 30 Nov; the search above the table and the pilot list, 11 Dec).
 *
 * The page is called as Next.js calls it and its result is rendered to markup. Three things are
 * replaced: the page guard is rebuilt over the test context (there is no Next.js request), the
 * feature's Server Actions are markers (`actions.test.ts` runs them), and the features the
 * staff service imports for the flag check and for a blocker's page (CONTRACTS section 0, rule
 * 3). The staff feature's own services and components, and the topics feature, are the real
 * ones.
 */

import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import StaffDashboardPage from '@/app/(os)/staff/dashboard/page';
import type * as PageModule from '@/app-context/page';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  sendReply,
  type TestPerson,
} from '../../support/factories';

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
  return { ...original, requireStaffOrCoach: guards.requireStaffOrCoach };
});

vi.mock('@/features/staff/actions', () => ({
  setPilotMembershipAction: vi.fn(),
  listAddedTopicAction: vi.fn(),
  renameAddedTopicAction: vi.fn(),
  mergeAddedTopicAction: vi.fn(),
}));
vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

const PAGE_TITLE = 'Blockers and outcomes';
const HEADLINE = 'Enterprise buyer has gone quiet';
const ONLY_VOLTA_HEADLINE = 'Co-founder wants to leave';
/** A subtopic a founder typed under Sales, a topic of the main list: it waits in the pile. */
const NEW_TOPIC_HEADLINE = 'No US distributor will take our calls';
const NEW_TOPIC_NAME = 'Selling into the US';
/** A topic a founder typed that is no topic of the main list: a new topic, for Laura. */
const TYPED_TOPIC_HEADLINE = 'Hospital tender closed before we heard';
const TYPED_TOPIC_NAME = 'Hospital procurement';

/**
 * I6: the tiles that count blockers, by the value of their choice in the "Show" list. A tile and
 * its choice carry the same name.
 */
const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  open: 'Open blockers',
  open_too_long: 'Open 30 days or more',
  open_without_help: 'Shared, no reply or call offer yet',
  closed: 'Closed blockers',
  solved: 'Solved',
  solved_with_help: "Solved with a founder's help",
  no_longer_priority: 'No longer a priority',
};

/** The number on the tile named `label`, as text. */
function tileNumber(markup: string, label: string): string | undefined {
  return new RegExp(`>${label}</p><p[^>]*>(\\d+)</p>`).exec(markup)?.[1];
}

/** The words of the "Show" list's choice whose value is `category`. */
function showChoice(markup: string, category: string): string | undefined {
  return new RegExp(`<option value="${category}"[^>]*>([^<]*)</option>`).exec(markup)?.[1];
}

/** The markup of the page from the `<h2>` named `from` to the one named `to`. */
function sectionBetween(markup: string, from: string, to: string): string {
  const start = markup.indexOf(`>${from}</h2>`);
  const end = markup.indexOf(`>${to}</h2>`);
  if (start === -1 || end === -1) throw new Error(`The page has no "${from}" section.`);
  return markup.slice(start, end);
}

/** The page's markup with the quotes and apostrophes React escapes turned back into text. */
async function renderPage(): Promise<string> {
  const page: ReactElement = await StaffDashboardPage();
  return renderToStaticMarkup(page)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

describe('the staff dashboard page', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;
  let asker: TestPerson;
  let helper: TestPerson;
  let replyWords: string;
  let blockerId: string;
  let newTopicBlockerId: string;
  let typedTopicBlockerId: string;

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
    asker = await insertFounder(ctx, await insertCompany(ctx, { name: 'Brightwater AI' }), {
      fullName: 'Mei Tanaka',
    });
    helper = await insertFounder(ctx, await insertCompany(ctx, { name: 'Tidewrack Labs' }), {
      fullName: 'Sam Oduya',
    });
    ({ blockerId } = await postBlocker(ctx, asker, {
      headline: HEADLINE,
      sharingChoice: 'without_name',
    }));
    ({ blockerId: newTopicBlockerId } = await postBlocker(ctx, helper, {
      headline: NEW_TOPIC_HEADLINE,
      newTopic: { broadName: 'Sales', specificName: NEW_TOPIC_NAME },
    }));
    ({ blockerId: typedTopicBlockerId } = await postBlocker(ctx, asker, {
      headline: TYPED_TOPIC_HEADLINE,
      // 30 Nov: typed with no subtopic of its own, so it is its own subtopic.
      newTopic: { broadName: TYPED_TOPIC_NAME, specificName: TYPED_TOPIC_NAME },
    }));
    await postBlocker(ctx, asker, {
      headline: ONLY_VOLTA_HEADLINE,
      sharingChoice: 'volta_only',
    });
    replyWords = 'We sent a one-page summary to their finance lead.';
    await sendReply(ctx, helper, blockerId, replyWords);
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('sends a signed-out visitor to sign-in, and back to this page afterwards', async () => {
    const target = await redirectTargetOf(StaffDashboardPage());

    expect(target).toBe('/sign-in?returnTo=%2Fstaff%2Fdashboard');
  });

  it('shows a founder the one notice and nothing of the dashboard', async () => {
    ctx.connections.session.signIn(asker.id);

    const markup = await renderPage();

    expect(markup).toContain('This is not available for your account.');
    expect(markup).not.toContain(PAGE_TITLE);
    expect(markup).not.toContain(HEADLINE);
    expect(markup).not.toContain('Pilot list');
  });

  it('shows staff the one notice while the off switch is set', async () => {
    offCtx.connections.session.signIn(staff.id);
    contexts.current = offCtx;

    const markup = await renderPage();

    expect(markup).toContain('The Founders Circle is not available right now.');
    expect(markup).not.toContain(PAGE_TITLE);
    expect(markup).not.toContain(HEADLINE);
  });

  it('shows a coach the whole programme, Only Volta blockers included, and no pilot list', async () => {
    ctx.connections.session.signIn(coach.id);

    const markup = await renderPage();

    expect(markup).toMatch(new RegExp(`<h1[^>]*>${PAGE_TITLE}</h1>`));
    expect(markup).toContain(HEADLINE);
    expect(markup).toContain(ONLY_VOLTA_HEADLINE);
    expect(markup).toContain('Mei Tanaka, Brightwater AI');
    expect(markup).toContain('Reply from Sam Oduya (Tidewrack Labs), ');
    expect(markup).not.toContain('Pilot list');
    expect(markup).not.toContain('<button');
  });

  it('shows a coach the waiting topics read-only: no topic section of staff, no form, no link to a blocker', async () => {
    ctx.connections.session.signIn(coach.id);

    const markup = await renderPage();

    expect(markup).toMatch(/<h2[^>]*>Topics waiting for the list<\/h2>/);
    expect(markup).toContain(NEW_TOPIC_NAME);
    expect(markup).toContain(TYPED_TOPIC_NAME);
    expect(markup).not.toContain('New topics');
    expect(markup).not.toContain('Subtopic pile');
    expect(markup).not.toContain('Add to the list');
    expect(markup).not.toContain('Came from the blocker');
    expect(markup).not.toContain('<form');
    expect(markup).not.toContain('Pick a topic');
    // I6: the one list on a coach's page is the "Show" list above the table of blockers.
    expect(markup.match(/<select/g)).toHaveLength(1);
    expect(markup).not.toContain('/staff/blockers/');
  });

  it('gives a coach and staff the search above the table, each choice with its tile’s number (I6)', async () => {
    ctx.connections.session.signIn(coach.id);
    const forCoach = await renderPage();
    ctx.connections.session.signIn(staff.id);
    const forStaff = await renderPage();

    for (const markup of [forCoach, forStaff]) {
      expect(markup).toContain('>Show</label>');
      expect(markup).toContain('>Search blockers</label>');
      expect(showChoice(markup, 'all')).toBe('All blockers (4)');
      for (const [category, label] of Object.entries(CATEGORY_LABELS)) {
        const onTile = tileNumber(markup, label);

        expect(onTile).toBeDefined();
        expect(showChoice(markup, category)).toBe(`${label} (${onTile})`);
      }
      expect(markup).toContain('<div role="status"><p');
      expect(markup).toContain('>4 blockers</p>');
    }
    expect(showChoice(forCoach, 'open')).toBe('Open blockers (4)');
    expect(showChoice(forCoach, 'closed')).toBe('Closed blockers (0)');
  });

  it('gives staff one search box above the pilot list, and a coach none (I6)', async () => {
    ctx.connections.session.signIn(staff.id);
    const forStaff = await renderPage();
    ctx.connections.session.signIn(coach.id);
    const forCoach = await renderPage();

    expect(forStaff).toContain('>Search founders and companies</label>');
    expect(forStaff).toContain('>2 founders</p>');
    expect(forCoach).not.toContain('Search founders and companies');
  });

  it('links each row to the blocker’s own page for staff (L2)', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).toContain(`<a href="/staff/blockers/${blockerId}">${HEADLINE}</a>`);
  });

  it('shows staff a typed topic under "New topics", with the blocker it came from and its three actions (L5; 30 Nov)', async () => {
    ctx.connections.session.signIn(staff.id);

    const section = sectionBetween(await renderPage(), 'New topics', 'Subtopic pile');

    expect(section).toContain(TYPED_TOPIC_NAME);
    expect(section).not.toContain(`${TYPED_TOPIC_NAME} › `);
    expect(section).toContain(
      `<a href="/staff/blockers/${typedTopicBlockerId}">${TYPED_TOPIC_HEADLINE}</a>`,
    );
    expect(section).toContain(`aria-label="Add to the list: ${TYPED_TOPIC_NAME}"`);
    expect(section).toContain(`<form aria-label="Rename ${TYPED_TOPIC_NAME}"`);
    expect(section).toContain(`<form aria-label="Merge ${TYPED_TOPIC_NAME} into another topic"`);
    expect(section).not.toContain(NEW_TOPIC_NAME);
  });

  it('shows staff a subtopic typed under a main-list topic in the "Subtopic pile", under that topic (30 Nov)', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();
    const section = sectionBetween(markup, 'Subtopic pile', 'Changes to topics');

    expect(markup).not.toContain('Topics waiting for the list');
    expect(section).toMatch(/<h3[^>]*>Sales<\/h3>/);
    expect(section).toContain('Came from the blocker');
    expect(section).toContain(
      `<a href="/staff/blockers/${newTopicBlockerId}">${NEW_TOPIC_HEADLINE}</a>`,
    );
    expect(section).toContain('1 blocker under it');
    expect(section).toContain(`aria-label="Add to the list: Sales › ${NEW_TOPIC_NAME}"`);
    expect(section).toContain(`<form aria-label="Rename Sales › ${NEW_TOPIC_NAME}"`);
    expect(section).toMatch(new RegExp(`name="specificName"[^>]*value="${NEW_TOPIC_NAME}"`));
    expect(section).toContain(
      `<form aria-label="Merge Sales › ${NEW_TOPIC_NAME} into another topic"`,
    );
    expect(section).toContain('<option value="first-customer">First paying customer</option>');
    expect(section).not.toContain(`>${TYPED_TOPIC_NAME}</option>`);
    expect(section).toContain('Merging moves every blocker under this topic (1 now)');
    expect(section).not.toContain(TYPED_TOPIC_HEADLINE);
    expect(markup).toContain('No topic has been added to the list, renamed or merged yet.');
  });

  it('shows staff the same dashboard with the pilot list under it', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).toContain(HEADLINE);
    expect(markup).toContain(ONLY_VOLTA_HEADLINE);
    expect(markup).toMatch(/<h2[^>]*>Pilot list<\/h2>/);
    expect(markup).toContain('aria-label="Remove Mei Tanaka from the pilot list"');
    expect(markup).toContain('aria-label="Remove Sam Oduya from the pilot list"');
  });

  it('never shows what a founder wrote in a reply, to staff or to a coach (privacy rule 4)', async () => {
    ctx.connections.session.signIn(staff.id);
    const forStaff = await renderPage();
    ctx.connections.session.signIn(coach.id);
    const forCoach = await renderPage();

    expect(forStaff).not.toContain(replyWords);
    expect(forStaff).not.toContain('one-page summary');
    expect(forCoach).not.toContain(replyWords);
    expect(forCoach).not.toContain('one-page summary');
  });
});
