/**
 * STAND-IN. The stand-in Founder OS's pages with the REAL parts of the Founders Circle placed in
 * them, on the real seed (connections C3, C4, C9 as their host; ASSUMPTIONS J1 to J4; Laura
 * 20 Nov, L1; `README.md`, "A five-minute walk through the main flow").
 *
 * `pages.test.ts` replaces every feature with a marker, so it shows what the host hands over and
 * nothing of how the real part sits in the page. This file replaces no feature and no seed. It
 * settles what the markers cannot:
 * - the one `<form>` of the monthly update is the blocker section's, the host's questions and its
 *   "Save" are inside it, the blocker question sits where the host put it, and the only button
 *   that submits it is the section's own "Next";
 * - the menu row, the dashboard card and the settings section are there for a founder who has
 *   the network and gone for one who has not, by the features' own answers;
 * - an update saved by the blockers feature's ONE final save is what the host then shows;
 * - the made-up people the README's walk through names are in the seed, where it says they are.
 *
 * Only the seam is asserted, never another feature's wording beyond the two button labels the
 * change set fixes ("Next", "Submit"). Three things are replaced, as in `pages.test.ts`: the page
 * guards are rebuilt over the test context (there is no Next.js request), the address hook gives
 * a fixed address, and the shell's own Server Actions are not called.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as NavigationModule from 'next/navigation';

import DashboardPage from '@/app/(os)/dashboard/page';
import OsLayout from '@/app/(os)/layout';
import MonthlyUpdatePage from '@/app/(os)/monthly-update/page';
import SettingsPage from '@/app/(os)/settings/page';
import type * as PageModule from '@/app-context/page';
import type { CurrentPerson } from '@/app-context/types';
import {
  getBlockersFormSection,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  submitUpdateWithBlockers,
} from '@/features/blockers';
import { getHelpBoard } from '@/features/board';
import { getRepliesAndOffers } from '@/features/help';
import { atlanticMonthOf } from '@/features/matching';
import { getNetworkSettingsSection } from '@/features/settings';
import { getMonthlyUpdateState, getSignInPage, signInAsMadeUpPerson } from '@/shell/service';
import type { SignInPageView, SignInPerson } from '@/shell/types';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { insertCompany, insertFounder } from '../../support/factories';

/** What the replaced guards read. Set per test. */
const harness = vi.hoisted(() => ({ ctx: null as TestContext | null }));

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
  usePathname: (): string => '/dashboard',
}));

vi.mock('@/shell/actions', () => ({
  saveUpdateDraftAction: vi.fn(),
  signInFromForm: vi.fn(),
  signOutFromForm: vi.fn(),
}));

/** Markup with the quotes and apostrophes React escapes turned back into text. */
function toMarkup(element: ReactElement): string {
  return renderToStaticMarkup(element)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** How many times `part` is in `markup`. */
function countOf(markup: string, part: string): number {
  return markup.split(part).length - 1;
}

/** The text of every `<button>` in `markup`, with what kind of button it is. */
function buttonsOf(markup: string): { readonly type: string; readonly label: string }[] {
  return Array.from(markup.matchAll(/<button([^>]*)>(.*?)<\/button>/g), (match) => ({
    type: /type="([^"]*)"/.exec(match[1] ?? '')?.[1] ?? 'submit',
    label: (match[2] ?? '').replace(/<[^>]*>/g, '').trim(),
  }));
}

describe("the stand-in Founder OS with the Founders Circle's real parts", () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let people: SignInPageView;

  function founderNamed(fullName: string): { company: string; person: SignInPerson } {
    for (const company of people.companies) {
      const person = company.founders.find((founder) => founder.fullName === fullName);
      if (person !== undefined) return { company: company.companyName, person };
    }
    throw new Error(`The seed has no founder named ${fullName}.`);
  }

  function signIn(personId: string, context: TestContext = ctx): void {
    harness.ctx = context;
    context.connections.session.signIn(personId);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    // The first visit to `/sign-in` is what fills an empty prototype (J1): no seed is run here.
    people = await getSignInPage(ctx);
  });

  beforeEach(() => {
    harness.ctx = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('the made-up people of the README’s walk through (J2)', () => {
    it('fills an empty prototype on the first visit to the sign-in page', () => {
      const founders = people.companies.flatMap((company) => company.founders);

      expect(founders).toHaveLength(25);
      expect(people.companies).toHaveLength(22);
      expect(people.staff).toHaveLength(1);
      expect(people.coaches).toHaveLength(1);
    });

    it.each([
      ['Tomasz Nowak', 'Crewlight'],
      ['Leila Rahimi', 'Ferrybill'],
      ['Sofia Martel', 'Loomstack'],
      ['Ewan Reid', 'Haulsight'],
      ['Kiran Desai', 'Claimsmith AI'],
      ['Imani Brooks', 'Quietwell'],
      ['Josie Langille', 'Bramblecove'],
    ])('lists %s under %s', (fullName, companyName) => {
      expect(founderNamed(fullName).company).toBe(companyName);
    });

    it('has Odette Marsh as the member of Volta staff and Corwin Hale as the coach', () => {
      expect(people.staff.map((person) => person.fullName)).toEqual(['Odette Marsh']);
      expect(people.coaches.map((person) => person.fullName)).toEqual(['Corwin Hale']);
    });

    it('has Josie Langille as the one founder who is not on the pilot list', () => {
      const offThePilot = people.companies
        .flatMap((company) => company.founders)
        .filter((founder) => !founder.hasNetwork);

      expect(offThePilot.map((founder) => founder.fullName)).toEqual(['Josie Langille']);
    });

    it('can sign in every seeded person: each id passes the sign-in form’s own check', async () => {
      const everyone = [
        ...people.companies.flatMap((company) => company.founders),
        ...people.staff,
        ...people.coaches,
      ];
      const signedInAs: string[] = [];
      const session = {
        signInAs: (personId: string): Promise<void> => {
          signedInAs.push(personId);
          return Promise.resolve();
        },
      };

      for (const person of everyone) {
        const result = await signInAsMadeUpPerson(ctx, session, {
          personId: person.personId,
          returnTo: undefined,
        });
        expect(result).toEqual({ ok: true, value: { redirectTo: '/dashboard' } });
      }
      expect(signedInAs).toEqual(everyone.map((person) => person.personId));
    });
  });

  describe('what the README’s walk through says each person sees (J4)', () => {
    async function as(fullName: string): Promise<TestContext & { person: CurrentPerson }> {
      return personContext(ctx, founderNamed(fullName).person.personId);
    }

    it('step 1: Tomasz Nowak has an open blocker that comes back on the monthly form', async () => {
      const tomasz = await as('Tomasz Nowak');

      const form = await getBlockersFormSection(tomasz, {
        updateMonth: atlanticMonthOf(ctx.clock.now()),
      });

      expect(form?.openBlockers.length).toBeGreaterThan(0);
      expect(await getNetworkDashboardCard(tomasz)).not.toBeNull();
    });

    it('step 3: one of his blockers shows two shared answers and a reply from Leila Rahimi', async () => {
      const tomasz = await as('Tomasz Nowak');

      const { cards } = await getMyOpenBlockersSection(tomasz);
      const withAnswers = cards.filter((card) => card.bestAnswers.length === 2);
      const help = await Promise.all(
        withAnswers.map((card) => getRepliesAndOffers(tomasz, { blockerId: card.blockerId })),
      );

      const helpers = help.flatMap((result) =>
        result.ok && result.value.viewer === 'asker'
          ? result.value.replies.map((reply) => reply.helper.fullName)
          : [],
      );
      expect(withAnswers).toHaveLength(1);
      expect(helpers).toEqual(['Leila Rahimi']);
    });

    it('step 4: Sofia Martel has blockers she has been through at the top of her board', async () => {
      const board = await getHelpBoard(await as('Sofia Martel'));

      expect(board.beenThere.length).toBeGreaterThan(0);
      expect(board.rest.length).toBeGreaterThan(0);
    });

    it('Ewan Reid has a blocker shared without a name, with a call offer from Kiran Desai', async () => {
      const ewan = await as('Ewan Reid');

      const { cards } = await getMyOpenBlockersSection(ewan);
      const unnamed = cards.filter((card) => card.sharingChoice === 'without_name');
      const help = await Promise.all(
        unnamed.map((card) => getRepliesAndOffers(ewan, { blockerId: card.blockerId })),
      );

      const callers = help.flatMap((result) =>
        result.ok && result.value.viewer === 'asker'
          ? result.value.callOffers.map((offer) => offer.helper.fullName)
          : [],
      );
      expect(callers).toEqual(['Kiran Desai']);
    });

    it('Imani Brooks has an Only Volta blocker that is on no other founder’s board', async () => {
      const { cards } = await getMyOpenBlockersSection(await as('Imani Brooks'));
      const onlyVolta = cards.filter((card) => card.sharingChoice === 'volta_only');
      const board = await getHelpBoard(await as('Sofia Martel'));

      const onTheBoard = [...board.beenThere, ...board.rest].map((card) => card.blockerId);
      expect(onlyVolta.length).toBeGreaterThan(0);
      for (const card of onlyVolta) expect(onTheBoard).not.toContain(card.blockerId);
    });

    it('the directory switch starts on for a founder on Volta’s consent list and off for one who is not', async () => {
      const founders = people.companies
        .flatMap((company) => company.founders)
        .filter((founder) => founder.hasNetwork);
      const sections = await Promise.all(
        founders.map(async (founder) =>
          getNetworkSettingsSection(await personContext(ctx, founder.personId)),
        ),
      );

      const untouched = sections.flatMap((section) =>
        section !== null && section.settings.directory.choice === 'none'
          ? [section.settings.directory]
          : [],
      );
      expect(untouched.some((directory) => directory.isOnConsentList)).toBe(true);
      expect(untouched.some((directory) => !directory.isOnConsentList)).toBe(true);
      for (const directory of untouched) {
        expect(directory.isListed).toBe(directory.isOnConsentList);
      }
    });
  });

  describe('the menu row (C4)', () => {
    async function renderShell(): Promise<string> {
      return toMarkup(await OsLayout({ children: createElement('p', null, 'THE-PAGE') }));
    }

    it('shows a founder with the network one link to it, with no link inside the link', async () => {
      signIn(founderNamed('Tomasz Nowak').person.personId);

      const markup = await renderShell();

      const row = /<a[^>]*href="\/network"[^>]*>(.*?)<\/a>/.exec(markup);
      expect(row?.[1]).toContain('Founders Circle');
      expect(row?.[1]).not.toContain('<a');
      expect(countOf(markup, 'href="/network"')).toBe(1);
    });

    it('shows no row to the founder off the pilot list, to staff, or while the off switch is set', async () => {
      signIn(founderNamed('Josie Langille').person.personId);
      const offThePilot = await renderShell();
      signIn(people.staff[0]?.personId ?? '');
      const staff = await renderShell();
      signIn(founderNamed('Tomasz Nowak').person.personId, offCtx);
      const switchedOff = await renderShell();

      for (const markup of [offThePilot, staff, switchedOff]) {
        expect(markup).not.toContain('href="/network"');
        expect(markup).toContain('THE-PAGE');
      }
    });
  });

  describe('the dashboard card (C4)', () => {
    it('places the card for a founder with the network, and nothing of ours for one without', async () => {
      signIn(founderNamed('Tomasz Nowak').person.personId);
      const withNetwork = toMarkup(await DashboardPage());
      signIn(founderNamed('Josie Langille').person.personId);
      const offThePilot = toMarkup(await DashboardPage());
      signIn(founderNamed('Tomasz Nowak').person.personId, offCtx);
      const switchedOff = toMarkup(await DashboardPage());

      expect(withNetwork).toContain('href="/network');
      for (const markup of [offThePilot, switchedOff]) {
        expect(markup).not.toContain('href="/network');
        expect(markup).toContain('Write the update');
      }
    });
  });

  describe('the monthly form (C3; L1)', () => {
    it('has ONE form, the blocker section’s, with the host’s questions and Save inside it', async () => {
      signIn(founderNamed('Tomasz Nowak').person.personId);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(countOf(markup, '<form')).toBe(1);
      const form = markup.slice(markup.indexOf('<form'), markup.indexOf('</form>'));
      expect(form).toMatch(/<textarea[^>]*name="traction"/);
      expect(form).toMatch(/<textarea[^>]*name="volta_help"/);
      expect(buttonsOf(form)).toContainEqual({ type: 'button', label: 'Save' });
      // The blocker question takes the place of the OS's own blocker box, between the two.
      expect(form.indexOf('Anything new?')).toBeGreaterThan(form.indexOf('name="traction"'));
      expect(form.indexOf('Anything new?')).toBeLessThan(form.indexOf('name="volta_help"'));
      expect(form).not.toContain('name="biggest_blocker"');
    });

    it('leaves the form’s only submitting button to the blocker section: "Next", even with no new blocker', async () => {
      signIn(founderNamed('Tomasz Nowak').person.personId);

      const markup = toMarkup(await MonthlyUpdatePage());

      const submitting = buttonsOf(markup).filter((button) => button.type === 'submit');
      expect(submitting).toEqual([{ type: 'submit', label: 'Next' }]);
      expect(buttonsOf(markup).filter((button) => button.label === 'Save')).toHaveLength(1);
      expect(buttonsOf(markup).map((button) => button.label)).not.toContain('Submit');
    });

    it('gives no control a name that belongs to the blocker section', async () => {
      signIn(founderNamed('Tomasz Nowak').person.personId);

      const markup = toMarkup(await MonthlyUpdatePage());

      const names = Array.from(markup.matchAll(/ name="([^"]*)"/g), (match) => match[1]);
      expect(names).toEqual([
        'mrr_cad',
        'paying_customers',
        'traction',
        'volta_help',
        'coaching_interest',
      ]);
    });

    it("shows the founder off the pilot list the OS's own form: its blocker box, Save and its own Submit", async () => {
      signIn(founderNamed('Josie Langille').person.personId);

      const markup = toMarkup(await MonthlyUpdatePage());

      expect(buttonsOf(markup)).toEqual([
        { type: 'button', label: 'Save' },
        { type: 'button', label: 'Submit' },
      ]);
      expect(markup).toMatch(/<textarea[^>]*name="biggest_blocker"/);
      expect(markup).not.toContain('Anything new?');
    });
  });

  describe('the one final save, seen from the host (C3; spec 08 S6)', () => {
    it('shows both co-founders the update the blockers feature saved, with the host’s answers', async () => {
      const company = await insertCompany(ctx, { name: 'Alder Analytics' });
      const founder = await insertFounder(ctx, company, { fullName: 'Mei Tanaka' });
      const coFounder = await insertFounder(ctx, company, { fullName: 'Noor Haddad' });
      const asFounder = await personContext(ctx, founder.id);
      const month = atlanticMonthOf(ctx.clock.now());

      const before = await getMonthlyUpdateState(asFounder);
      const saved = await submitUpdateWithBlockers(asFounder, {
        updateMonth: month,
        updateAnswers: { traction: 'We signed a pilot.', volta_help: 'A second pilot.' },
        statusTaps: [],
        newBlockers: [],
      });
      const mine = await getMonthlyUpdateState(asFounder);
      const theirs = await getMonthlyUpdateState(await personContext(ctx, coFounder.id));

      expect(before).toMatchObject({ kind: 'open', month });
      expect(saved.ok).toBe(true);
      expect(mine).toMatchObject({
        kind: 'submitted',
        month,
        answers: { traction: 'We signed a pilot.', volta_help: 'A second pilot.' },
        wasSubmittedByMe: true,
        canOpenNetwork: true,
      });
      expect(theirs).toMatchObject({
        kind: 'submitted',
        answers: { traction: 'We signed a pilot.', volta_help: 'A second pilot.' },
        submittedByName: 'Mei Tanaka',
        wasSubmittedByMe: false,
      });
    });
  });

  describe('the settings section (C9)', () => {
    it('places the section once, at the address the weekly email links to', async () => {
      signIn(founderNamed('Tomasz Nowak').person.personId);

      const markup = toMarkup(await SettingsPage());

      expect(countOf(markup, 'id="founder-network"')).toBe(1);
      expect(markup.indexOf('Your account')).toBeLessThan(markup.indexOf('id="founder-network"'));
    });

    it('places no section for the founder off the pilot list, for staff, or while the off switch is set', async () => {
      signIn(founderNamed('Josie Langille').person.personId);
      const offThePilot = toMarkup(await SettingsPage());
      signIn(people.staff[0]?.personId ?? '');
      const staff = toMarkup(await SettingsPage());
      signIn(founderNamed('Tomasz Nowak').person.personId, offCtx);
      const switchedOff = toMarkup(await SettingsPage());

      for (const markup of [offThePilot, staff, switchedOff]) {
        expect(markup).not.toContain('id="founder-network"');
        expect(markup).toContain('Your account');
      }
    });
  });
});
