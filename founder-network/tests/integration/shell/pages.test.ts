/**
 * STAND-IN. The stand-in Founder OS's own pages and layout, called as Next.js calls them and
 * rendered to markup, against a real (in-memory) database (ASSUMPTIONS J1, J3; connections C3,
 * C4, C9 as their host; CONTRACTS, section 4; spec 08 H6, H7; spec 07 A1.5).
 *
 * What is checked is the seam: which of the Founders Circle's parts each page places, when it
 * leaves them out, and what it hands them. Three things are replaced. The page guards are
 * rebuilt over the test context (there is no Next.js request). Every feature is a marker
 * (CONTRACTS, section 0, rule 3): whether a part exists is that feature's answer, and its
 * builder tests what it shows. The shell's Server Actions are not called here
 * (`actions.test.ts` does that).
 */

import { createElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as NavigationModule from 'next/navigation';

import OsNotFound from '@/app/(os)/not-found';
import DashboardPage from '@/app/(os)/dashboard/page';
import OsError from '@/app/(os)/error';
import RootError from '@/app/error';
import OsLayout from '@/app/(os)/layout';
import MonthlyUpdatePage from '@/app/(os)/monthly-update/page';
import SettingsPage from '@/app/(os)/settings/page';
import RootNotFound from '@/app/not-found';
import RootPage from '@/app/page';
import SignInPage from '@/app/sign-in/page';
import { asService } from '@/app-context/database';
import type * as PageModule from '@/app-context/page';
import {
  getBlockersFormSection,
  getNetworkDashboardCard,
  type BlockersFormView,
  type NetworkDashboardCardView,
} from '@/features/blockers';
import { getNetworkMenuItem, type NetworkMenuItemView } from '@/features/board';
import { getNetworkSettingsSection, type NetworkSettingsSectionView } from '@/features/settings';
import { ensureSeeded } from '@/prototype/seed';
import { EMPTY_UPDATE_ANSWERS } from '@/shell/schemas';
import { saveUpdateDraft } from '@/shell/service';

import {
  createTestContext,
  personContext,
  redirectTargetOf,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

/** What the replaced guards and hooks read. Set per test. */
const harness = vi.hoisted(() => ({
  ctx: null as TestContext | null,
  pathname: '/dashboard',
}));

function currentContext(): TestContext {
  if (harness.ctx === null) throw new Error('The test has not chosen a context yet.');
  return harness.ctx;
}

vi.mock('@/app-context/page', async (importOriginal) => {
  const original = await importOriginal<typeof PageModule>();
  const { resolvePersonContext } = await import('@/app-context/current-person');
  const guards = original.createPageGuards(() => resolvePersonContext(currentContext()));
  return {
    ...original,
    getPersonContext: guards.getPersonContext,
    requirePerson: guards.requirePerson,
    getRequestContext: () => Promise.resolve(currentContext()),
  };
});

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof NavigationModule>()),
  usePathname: (): string => harness.pathname,
}));

vi.mock('@/shell/actions', () => ({
  saveUpdateDraftAction: vi.fn(),
  signInFromForm: vi.fn(),
  signOutFromForm: vi.fn(),
}));

vi.mock('@/features/board', () => ({
  getNetworkMenuItem: vi.fn(),
  NetworkMenuItem: ({ item }: { item: NetworkMenuItemView }): ReactElement =>
    createElement('span', { 'data-part': 'network-menu-item' }, `MENU-ITEM ${item.beenThereCount}`),
}));

vi.mock('@/features/blockers', () => ({
  getBlockersFormSection: vi.fn(),
  getNetworkDashboardCard: vi.fn(),
  NetworkDashboardCard: ({ card }: { card: NetworkDashboardCardView }): ReactElement =>
    createElement('div', { 'data-part': 'network-card' }, `NETWORK-CARD ${card.beenThereCount}`),
  // Markers, not buttons: whatever `<form>` or button shows up in the markup was rendered by the
  // host, which must render no form and no submitting button of its own (C3).
  BlockerQuestion: (): ReactElement =>
    createElement('div', { 'data-part': 'blocker-question' }, 'BLOCKER-QUESTION'),
  BlockersNextButton: (): ReactElement =>
    createElement('span', { 'data-part': 'next-button' }, 'NEXT-BUTTON'),
  // A plain wrapper, not a form, for the same reason.
  BlockersFormSection: ({
    view,
    children,
  }: {
    view: BlockersFormView;
    children: ReactNode;
  }): ReactElement =>
    createElement(
      'div',
      { 'data-part': 'blockers-form', 'data-month': view.updateMonth },
      children,
    ),
}));

vi.mock('@/features/settings', () => ({
  getNetworkSettingsSection: vi.fn(),
  NetworkSettingsSection: ({ view }: { view: NetworkSettingsSectionView }): ReactElement =>
    createElement(
      'section',
      { id: 'founder-network' },
      `SETTINGS-SECTION ${view.settings.contact.email}`,
    ),
}));

// The rest of the matching feature is not loaded, but the month IS its real rule: a double that
// read the month in UTC could not tell the Atlantic month from the UTC one (CONTRACTS, position
// 10; E2).
vi.mock('@/features/matching', async () => {
  const { atlanticMonthOf } = await import('@/features/matching/calendar');
  return { atlanticMonthOf };
});

vi.mock('@/prototype/seed', () => ({ ensureSeeded: vi.fn() }));

/** The month `TEST_NOW` falls in. */
const THIS_MONTH = '2026-11';

const MENU_ITEM: NetworkMenuItemView = { href: '/network', beenThereCount: 3 };

const DASHBOARD_CARD: NetworkDashboardCardView = {
  beenThereCount: 2,
  openBlockers: [],
  didYouTalkQuestions: [],
};

const BLOCKERS_FORM: BlockersFormView = {
  updateMonth: THIS_MONTH,
  openBlockers: [],
  slots: { openCount: 0, maxOpen: 4, remaining: 4 },
};

function settingsSectionFor(email: string): NetworkSettingsSectionView {
  return {
    settings: {
      switches: {
        isDigestOn: true,
        isRepliesPartOn: true,
        isAsksPartOn: true,
        isThanksPartOn: true,
        isStatusPartOn: true,
      },
      contact: { email, slackMemberId: null, bookingUrl: null, videoUrl: null },
      directory: { choice: 'none', isOnConsentList: false, isListed: false },
    },
    beenThere: [],
    isSlackLinkAvailable: false,
  };
}

/** Markup with the quotes and apostrophes React escapes turned back into text. */
function toMarkup(element: ReactElement): string {
  return renderToStaticMarkup(element)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

type Address = Record<string, string | string[] | undefined>;

describe("the stand-in Founder OS's pages", () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let company: TestCompany;
  let founder: TestPerson;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;
  let coach: TestPerson;

  function signIn(person: TestPerson, context: TestContext = ctx): void {
    harness.ctx = context;
    context.connections.session.signIn(person.id);
  }

  async function submitUpdate(answers: Record<string, string>): Promise<void> {
    await asService(ctx, (sql) =>
      sql.query(
        `insert into os.monthly_updates (company_id, month, answers, submitted_at, submitted_by)
         values ($1, $2, $3::jsonb, $4, $5)`,
        [company.id, THIS_MONTH, JSON.stringify(answers), TEST_NOW, founder.id],
      ),
    );
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    company = await insertCompany(ctx, { name: 'Alder Analytics' });
    founder = await insertFounder(ctx, company, { fullName: 'Mei Tanaka' });
    founderOffThePilot = await insertFounder(ctx, company, {
      fullName: 'Noor Haddad',
      onPilotList: false,
    });
    staff = await insertStaff(ctx, 'Quinn Mercer');
    coach = await insertCoach(ctx, 'Priya Raman');
  });

  beforeEach(async () => {
    harness.ctx = ctx;
    harness.pathname = '/dashboard';
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(getNetworkMenuItem).mockReset().mockResolvedValue(null);
    vi.mocked(getNetworkDashboardCard).mockReset().mockResolvedValue(null);
    vi.mocked(getBlockersFormSection).mockReset().mockResolvedValue(null);
    vi.mocked(getNetworkSettingsSection).mockReset().mockResolvedValue(null);
    vi.mocked(ensureSeeded).mockReset().mockResolvedValue(undefined);
    await asService(ctx, async (sql) => {
      await sql.query(`delete from os.monthly_update_drafts`);
      await sql.query(`delete from os.monthly_updates`);
    });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('the address /', () => {
    it('goes to the dashboard', async () => {
      const target = await redirectTargetOf(Promise.resolve().then(() => RootPage()));

      expect(target).toBe('/dashboard');
    });
  });

  describe('the shell around every page (C4, C7)', () => {
    async function renderShell(): Promise<string> {
      return toMarkup(await OsLayout({ children: createElement('p', null, 'THE-PAGE') }));
    }

    it('renders the page bare when nobody is signed in, and asks the board for nothing', async () => {
      const markup = await renderShell();

      expect(markup).toBe('<main><p>THE-PAGE</p></main>');
      expect(getNetworkMenuItem).not.toHaveBeenCalled();
    });

    it("places the board's menu item inside its own link when the board gives one", async () => {
      signIn(founder);
      vi.mocked(getNetworkMenuItem).mockResolvedValue(MENU_ITEM);

      const markup = await renderShell();

      expect(markup).toMatch(
        /<a[^>]*href="\/network"[^>]*>.*<span data-part="network-menu-item">MENU-ITEM 3<\/span>.*?<\/a>/,
      );
      expect(markup).toContain('THE-PAGE');
    });

    it('shows nothing of the Founders Circle in the menu when the board gives no item', async () => {
      signIn(founderOffThePilot);

      const markup = await renderShell();

      expect(markup).not.toContain('network-menu-item');
      expect(markup).not.toContain('href="/network"');
      expect(markup).toContain('Your updates');
    });

    it("names the signed-in person and their company, and offers 'Sign out'", async () => {
      signIn(founder);

      const markup = await renderShell();

      expect(markup).toContain('Mei Tanaka');
      expect(markup).toContain('Alder Analytics');
      expect(markup).toMatch(/<button[^>]*type="submit"[^>]*>.*?Sign out<\/button>/);
    });

    it('lists no tool pages and says nothing of a prototype: the menu looks as in production', async () => {
      signIn(founder);

      const markup = await renderShell();

      expect(markup).not.toMatch(/prototype|stand-in/i);
      expect(markup).not.toContain('href="/prototype/');
    });

    it.each([
      ['a member of Volta staff', () => staff],
      ['a coach', () => coach],
    ] as const)('shows %s the Staff dashboard link', async (_who, person) => {
      signIn(person());

      const markup = await renderShell();

      expect(markup).toMatch(/<a[^>]*href="\/staff\/dashboard"[^>]*>.*?Staff dashboard/);
    });

    it('shows a founder no Staff dashboard link', async () => {
      signIn(founder);

      expect(await renderShell()).not.toContain('/staff/dashboard');
    });

    it('hides the Staff dashboard link while the off switch is set', async () => {
      signIn(staff, offCtx);

      expect(await renderShell()).not.toContain('/staff/dashboard');
    });

    it('marks the open page in the menu and names it in the top bar', async () => {
      signIn(founder);
      harness.pathname = '/monthly-update';

      const markup = await renderShell();

      expect(markup).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/monthly-update"/);
      expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
      expect(markup).toContain('Monthly update');
    });

    it('marks the Staff dashboard row on a blocker’s own staff page (L2)', async () => {
      signIn(staff);
      harness.pathname = '/staff/blockers/0b6f6f0e-0000-4000-8000-000000000001';

      const markup = await renderShell();

      expect(markup).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/staff\/dashboard"/);
      expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    });

    it("keeps the Founder OS's other pages as rows that lead nowhere", async () => {
      signIn(founder);

      const markup = await renderShell();

      expect(markup).toContain('Sales Funnels');
      expect(markup).not.toMatch(/<a[^>]*>(?:(?!<\/a>).)*Sales Funnels/);
    });
  });

  describe('/sign-in (J1)', () => {
    async function renderSignIn(address: Address = {}): Promise<string> {
      return toMarkup(await SignInPage({ searchParams: Promise.resolve(address) }));
    }

    it('fills an empty prototype before it lists anyone', async () => {
      await renderSignIn();

      expect(ensureSeeded).toHaveBeenCalledWith(ctx);
    });

    it('lists founders under their company, then Volta staff, then coaches, each as a button', async () => {
      const markup = await renderSignIn();

      expect(markup.indexOf('Founders')).toBeLessThan(markup.indexOf('Volta staff'));
      expect(markup.indexOf('Volta staff')).toBeLessThan(markup.indexOf('Coaches'));
      expect(markup).toContain('Alder Analytics');
      for (const person of [founder, founderOffThePilot, staff, coach]) {
        expect(markup).toMatch(
          new RegExp(`<button(?=[^>]*name="personId")(?=[^>]*value="${person.id}")[^>]*>`),
        );
      }
    });

    it('marks the founder who is not on the pilot list', async () => {
      const markup = await renderSignIn();

      expect(markup.match(/Not on the pilot list/g)).toHaveLength(1);
    });

    it('carries the page to land on, and only a page of this site', async () => {
      const named = await renderSignIn({ returnTo: '/network?tab=find' });
      const elsewhere = await renderSignIn({ returnTo: 'https://elsewhere.example/steal' });

      expect(named).toContain('name="returnTo" value="/network?tab=find"');
      expect(elsewhere).toContain('name="returnTo" value="/dashboard"');
      expect(elsewhere).not.toContain('elsewhere.example');
    });

    it('says so when the last pick could not be signed in', async () => {
      const markup = await renderSignIn({ failed: '1' });

      expect(markup).toContain('role="alert"');
      expect(markup).toContain('That person could not be signed in.');
    });

    it('tells somebody already signed in who they are, with a way to carry on', async () => {
      signIn(founder);

      const markup = await renderSignIn({ returnTo: '/settings' });

      expect(markup).toContain('You are signed in as Mei Tanaka.');
      expect(markup).toMatch(/<a[^>]*href="\/settings"[^>]*>Continue<\/a>/);
    });

    it('shows no email address', async () => {
      const markup = await renderSignIn();

      expect(markup).not.toContain(founder.email);
      expect(markup).not.toContain(staff.email);
    });
  });

  describe('/dashboard (C4)', () => {
    it('sends a signed-out person to sign-in and back', async () => {
      expect(await redirectTargetOf(DashboardPage())).toBe('/sign-in?returnTo=%2Fdashboard');
    });

    it("places the Founders Circle's card when the blockers feature gives one", async () => {
      signIn(founder);
      vi.mocked(getNetworkDashboardCard).mockResolvedValue(DASHBOARD_CARD);

      const markup = toMarkup(await DashboardPage());

      expect(markup).toContain('<div data-part="network-card">NETWORK-CARD 2</div>');
      expect(markup).toContain('Your update for November 2026 is not in yet.');
    });

    it('shows nothing of the Founders Circle when the blockers feature gives no card', async () => {
      signIn(founderOffThePilot);

      const markup = toMarkup(await DashboardPage());

      expect(markup).not.toContain('network-card');
      expect(markup).toContain('<h1');
    });

    it('opens for a founder while the off switch is set: the page is the OS’s own', async () => {
      signIn(founder, offCtx);

      const markup = toMarkup(await DashboardPage());

      expect(markup).toContain('Write the update');
      expect(markup).not.toContain('network-card');
    });

    it('opens for Volta staff, who have no update to write', async () => {
      signIn(staff);

      const markup = toMarkup(await DashboardPage());

      expect(markup).toContain('You are signed in for Volta.');
      expect(markup).not.toContain('Write the update');
    });
  });

  describe('/monthly-update (C3, J3)', () => {
    it('sends a signed-out person to sign-in and back', async () => {
      expect(await redirectTargetOf(MonthlyUpdatePage())).toBe(
        '/sign-in?returnTo=%2Fmonthly-update',
      );
    });

    it("hands the blocker section this month and the form's own questions", async () => {
      signIn(founder);
      vi.mocked(getBlockersFormSection).mockResolvedValue(BLOCKERS_FORM);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(vi.mocked(getBlockersFormSection).mock.calls).toHaveLength(1);
      expect(vi.mocked(getBlockersFormSection).mock.calls[0]?.[1]).toEqual({
        updateMonth: THIS_MONTH,
      });
      const section = markup.slice(markup.indexOf('data-part="blockers-form"'));
      expect(markup).toContain('data-month="2026-11"');
      expect(section).toMatch(/<input[^>]*name="mrr_cad"/);
      expect(section).toMatch(/<input[^>]*name="paying_customers"/);
      expect(section).toMatch(/<textarea[^>]*name="traction"/);
      expect(section).toMatch(/<textarea[^>]*name="volta_help"/);
      expect(section).toMatch(/<input[^>]*name="coaching_interest"/);
    });

    it('lays the form out as the OS does, with the blocker question and Next in place of its own', async () => {
      signIn(founder);
      vi.mocked(getBlockersFormSection).mockResolvedValue(BLOCKERS_FORM);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(markup).toContain('Monthly Update — Alder Analytics');
      expect(markup).toContain('Residency Check-In');
      expect(markup.match(/Changes to your team or funding\?/g)).toHaveLength(2);
      const order = [
        'name="traction"',
        'BLOCKER-QUESTION',
        'name="volta_help"',
        'Save',
        'NEXT-BUTTON',
      ];
      const places = order.map((part) => markup.indexOf(part));
      expect(places.every((place) => place >= 0)).toBe(true);
      expect([...places].sort((a, b) => a - b)).toEqual(places);
      expect(markup).not.toContain('name="biggest_blocker"');
      expect(markup).not.toMatch(/prototype|stand-in/i);
    });

    it('puts no form and no submit button of its own inside the blocker section', async () => {
      signIn(founder);
      vi.mocked(getBlockersFormSection).mockResolvedValue(BLOCKERS_FORM);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(markup).not.toContain('<form');
      const buttons = markup.match(/<button[^>]*>/g) ?? [];
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) expect(button).toContain('type="button"');
      expect(markup).not.toMatch(/name="network-/);
    });

    it('labels no button of its own "Next", "Back" or "Submit" (L1)', async () => {
      signIn(founder);
      vi.mocked(getBlockersFormSection).mockResolvedValue(BLOCKERS_FORM);

      const markup = toMarkup(await MonthlyUpdatePage());

      const labels = Array.from(markup.matchAll(/<button[^>]*>(.*?)<\/button>/g), (match) =>
        (match[1] ?? '').replace(/<[^>]*>/g, '').trim(),
      );
      expect(labels).toEqual(['Save']);
    });

    it('fills the questions from the saved draft', async () => {
      signIn(founder);
      vi.mocked(getBlockersFormSection).mockResolvedValue(BLOCKERS_FORM);
      await saveUpdateDraft(await personContext(ctx, founder.id), {
        answers: {
          ...EMPTY_UPDATE_ANSWERS,
          mrr_cad: '5000',
          traction: 'We signed a pilot.',
          coaching_interest: 'yes',
        },
      });

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(markup).toMatch(/<textarea[^>]*name="traction"[^>]*>We signed a pilot\.<\/textarea>/);
      expect(markup).toMatch(/<input[^>]*name="mrr_cad"[^>]*value="5000"/);
      expect(markup).toMatch(/<input[^>]*name="coaching_interest"[^>]*checked/);
      expect(markup).toContain('Last saved on');
    });

    it("shows the OS's own form, with its plain blocker box and its own Submit, when the feature gives none", async () => {
      signIn(founderOffThePilot);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(markup).not.toContain('blockers-form');
      expect(markup).toMatch(/<textarea[^>]*name="biggest_blocker"/);
      expect(markup).toContain('Tell us about the blocker that matters most right now...');
      const labels = Array.from(markup.matchAll(/<button[^>]*>(.*?)<\/button>/g), (match) =>
        (match[1] ?? '').replace(/<[^>]*>/g, '').trim(),
      );
      expect(labels).toEqual(['Save', 'Submit']);
      expect(markup).not.toContain('type="submit"');
      expect(markup).not.toMatch(/prototype|stand-in/i);
    });

    it('shows what was submitted, and no form, once the month’s update is in', async () => {
      signIn(founder);
      vi.mocked(getBlockersFormSection).mockResolvedValue(BLOCKERS_FORM);
      await submitUpdate({ traction: 'A pilot signed', coaching_interest: 'yes' });

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(getBlockersFormSection).not.toHaveBeenCalled();
      expect(markup).not.toContain('<textarea');
      expect(markup).not.toContain('blockers-form');
      expect(markup).toContain('You submitted it on');
      expect(markup).toContain('A pilot signed');
      expect(markup).toContain('No answer');
      expect(markup).toContain('Interested in receiving coaching toward $1M in 18 months or less?');
      expect(markup).toMatch(/coaching toward \$1M in 18 months or less\?<\/p><p[^>]*>Yes</);
      // The OS's own blocker box was not on this form: the blocker section took its place.
      expect(markup).not.toContain('What is the biggest thing standing in your way?');
      expect(markup).toContain('href="/network"');
    });

    it('offers a co-founder off the pilot list no link to the network after the update is in', async () => {
      await submitUpdate({ traction: 'A pilot signed', volta_help: 'More' });
      signIn(founderOffThePilot);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(markup).toContain('Submitted by Mei Tanaka on');
      expect(markup).not.toContain('href="/network"');
    });

    it('tells Volta staff there is no update to write, and asks the feature for nothing', async () => {
      signIn(staff);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(markup).toContain('The monthly update is for founders');
      expect(markup).not.toContain('<textarea');
      expect(getBlockersFormSection).not.toHaveBeenCalled();
    });
  });

  describe('/settings (C9)', () => {
    it('sends a signed-out person to sign-in and back to our section of the page', async () => {
      expect(await redirectTargetOf(SettingsPage())).toBe(
        `/sign-in?returnTo=${encodeURIComponent('/settings#founder-network')}`,
      );
    });

    it("places the Founders Circle's section under the person's own account", async () => {
      signIn(founder);
      vi.mocked(getNetworkSettingsSection).mockResolvedValue(settingsSectionFor(founder.email));

      const markup = toMarkup(await SettingsPage());

      expect(markup).toContain(
        `<section id="founder-network">SETTINGS-SECTION ${founder.email}</section>`,
      );
      expect(markup.indexOf('Your account')).toBeLessThan(markup.indexOf('SETTINGS-SECTION'));
      expect(markup).toContain('Alder Analytics');
    });

    it('shows nothing of the Founders Circle when the settings feature gives no section', async () => {
      signIn(staff);

      const markup = toMarkup(await SettingsPage());

      expect(markup).not.toContain('founder-network');
      expect(markup).toContain('Quinn Mercer');
      expect(markup).toContain(staff.email);
    });
  });

  describe('not found, and an unexpected failure', () => {
    it('shows the not-found message on a page of its own outside the shell', () => {
      const markup = toMarkup(RootNotFound());

      expect(markup).toMatch(/^<main>/);
      expect(markup).toContain('This page could not be found');
      expect(markup).toContain('href="/dashboard"');
    });

    it('shows the same message without a second main inside the shell', () => {
      const markup = toMarkup(OsNotFound());

      expect(markup).not.toContain('<main');
      expect(markup).toContain('This page could not be found');
    });

    it('shows a plain sentence for a failure, and nothing of the error itself', () => {
      const error = new Error('a founder’s own words must never be shown here');

      const markup = toMarkup(createElement(OsError, { error, retry: () => undefined }));

      expect(markup).toContain('role="alert"');
      expect(markup).toContain('Try again');
      expect(markup).not.toContain('own words');
    });

    it('shows the same sentence, in a main of its own, for a failure outside the shell', () => {
      // The no-login Confirm pages, /sign-in and the prototype's pages have no shell around them.
      const error = new Error('a founder’s own words must never be shown here');

      const markup = toMarkup(createElement(RootError, { error, retry: () => undefined }));

      expect(markup).toMatch(/^<main>/);
      expect(markup).toContain('role="alert"');
      expect(markup).toContain('Try again');
      expect(markup).not.toContain('own words');
    });
  });
});
