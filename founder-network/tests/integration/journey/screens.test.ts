/**
 * The journey on screen: the pages under `src/app` rendered for each person at three moments of
 * the journey, with EVERY feature real (CONTRACTS section 4; spec 07 A1.5; spec 08 P2; ASSUMPTIONS
 * B13, G15, I1; Laura 20 Nov, L2; privacy rules 2 and 4).
 *
 * The other journey files look at what each service returns. This one looks at what reaches the
 * page: each page is called as Next.js calls it and its result is rendered to markup, so a page
 * that hands a component the wrong part of a result, or lets words through to the wrong person,
 * fails here. Two things are replaced, because there is no Next.js request: the page guards are
 * rebuilt over the test context, and the address hook of the shell's menu gives a fixed address.
 * No feature, no component and no Server Action is replaced (none is called: nothing is pressed).
 */

import { randomUUID } from 'node:crypto';

import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as NavigationModule from 'next/navigation';

import DashboardPage from '@/app/(os)/dashboard/page';
import OsLayout from '@/app/(os)/layout';
import MonthlyUpdatePage from '@/app/(os)/monthly-update/page';
import MyBlockerPage from '@/app/(os)/network/blockers/[blockerId]/page';
import AddBlockerPage from '@/app/(os)/network/blockers/new/page';
import HelpBlockerPage from '@/app/(os)/network/board/[blockerId]/page';
import NetworkPage from '@/app/(os)/network/page';
import PastBlockersPage from '@/app/(os)/network/past/page';
import SettingsPage from '@/app/(os)/settings/page';
import StaffBlockerPage from '@/app/(os)/staff/blockers/[blockerId]/page';
import StaffDashboardPage from '@/app/(os)/staff/dashboard/page';
import EmailConfirmPage from '@/app/email/[action]/[token]/page';
import type * as PageModule from '@/app-context/page';
import type { AppContext } from '@/app-context/types';
import { setBlockerStatus } from '@/features/blockers';
import { answerDidYouTalk, recordBookingTap } from '@/features/help';

import { redirectTargetOf } from '../../support/context';
import { insertStartingTopics, TEST_TOPICS, type TestPerson } from '../../support/factories';

import {
  arriveAtHelpGiven,
  BOOKING_URL,
  BUYER_HEADLINE,
  createJourneyContext,
  emailsTo,
  found,
  pathOfLink,
  REPLY_TEXT,
  runJobNow,
  segmentsOfEmailLink,
  signedInAs,
  TYPED_TIMES,
  type HelpGiven,
  type JourneyContext,
} from './journey-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as AppContext | null,
}));

function currentContext(): AppContext {
  if (contexts.current === null) throw new Error('The test has not set its context yet.');
  return contexts.current;
}

vi.mock('@/app-context/page', async (importOriginal) => {
  const original = await importOriginal<typeof PageModule>();
  const { resolvePersonContext } = await import('@/app-context/current-person');
  const guards = original.createPageGuards(() => resolvePersonContext(currentContext()));
  return {
    ...original,
    ...guards,
    getRequestContext: () => Promise.resolve(currentContext()),
  };
});

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof NavigationModule>()),
  usePathname: (): string => '/network',
}));

const WHAT_HELPED = 'A one-page summary for their procurement lead, sent before the call.';
const NOT_FOR_YOUR_ACCOUNT = 'This is not available for your account.';
const WORDS_ARE_MISSING = 'The words of this message are missing.';
/** Every word a helper wrote. */
const EVERY_HELPERS_WORDS = [REPLY_TEXT, ...TYPED_TIMES, BOOKING_URL];

/** What Next.js throws for `notFound()`. */
const NOT_FOUND_SIGNAL = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

/** A page's markup with the quotes and apostrophes React escapes turned back into text. */
async function render(page: Promise<ReactElement>): Promise<string> {
  return renderToStaticMarkup(await page)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

function ownBlockerPage(blockerId: string): Promise<ReactElement> {
  return MyBlockerPage({ params: Promise.resolve({ blockerId }) });
}

function helpPage(blockerId: string): Promise<ReactElement> {
  return HelpBlockerPage({ params: Promise.resolve({ blockerId }) });
}

function staffBlockerPage(blockerId: string): Promise<ReactElement> {
  return StaffBlockerPage({ params: Promise.resolve({ blockerId }) });
}

function networkPage(query: Record<string, string> = {}): Promise<ReactElement> {
  return NetworkPage({ searchParams: Promise.resolve(query) });
}

describe('the journey on screen, with every feature real', () => {
  let ctx: JourneyContext;
  let world: HelpGiven;

  function signIn(person: TestPerson): void {
    ctx.connections.session.signIn(person.id);
  }

  /** The asker books a time, says the call helped and closes the blocker with a shared line. */
  async function closeAsSolvedWithHelp(): Promise<void> {
    const asAsker = await signedInAs(ctx, world.asker);
    ctx.clock.set('2026-11-06T10:00:00.000Z');
    const booked = await recordBookingTap(asAsker, { offerId: world.offerId });
    ctx.clock.set('2026-11-11T10:00:00.000Z');
    const talked = await answerDidYouTalk(asAsker, {
      offerId: world.offerId,
      answer: 'yes_it_helped',
    });
    const closed = await setBlockerStatus(asAsker, {
      blockerId: world.blockerId,
      status: 'solved_with_help',
      tapId: randomUUID(),
      outcome: {
        helpedByPersonId: world.secondHelper.id,
        whatHelped: WHAT_HELPED,
        shareWhatHelped: true,
      },
    });
    expect([booked.ok, talked.ok, closed.ok]).toEqual([true, true, true]);
  }

  beforeEach(async () => {
    ctx = await createJourneyContext();
    contexts.current = ctx;
    await insertStartingTopics(ctx);
    world = await arriveAtHelpGiven(ctx);
  });

  afterEach(async () => {
    ctx.connections.session.signOut();
    contexts.current = null;
    await ctx.db.close();
  });

  it("shows the reply and the call offer in full on the asker's own blocker page, and only who and when to a co-founder", async () => {
    const { blockerId, firstHelper, secondHelper } = world;

    signIn(world.asker);
    const askersPage = await render(ownBlockerPage(blockerId));
    for (const shown of [BUYER_HEADLINE, firstHelper.fullName, secondHelper.fullName]) {
      expect(askersPage).toContain(shown);
    }
    // The booking link sits behind "Book a time"; the times are buttons of their own.
    for (const words of [REPLY_TEXT, ...TYPED_TIMES, 'Book a time']) {
      expect(askersPage).toContain(words);
    }
    // L2, CONTRACTS position 30: the asker is told who else reads a reply.
    expect(askersPage).not.toContain('Shown only to the founder who asked');

    signIn(world.coFounder);
    const coFoundersPage = await render(ownBlockerPage(blockerId));
    for (const shown of [BUYER_HEADLINE, firstHelper.fullName, secondHelper.fullName]) {
      expect(coFoundersPage).toContain(shown);
    }
    for (const words of EVERY_HELPERS_WORDS) expect(coFoundersPage).not.toContain(words);

    // An unrelated founder: not found. A helper asking for the asker's page: not found either.
    for (const stranger of [world.outsider, firstHelper]) {
      signIn(stranger);
      await expect(ownBlockerPage(blockerId)).rejects.toMatchObject(NOT_FOUND_SIGNAL);
    }
    // Staff and a coach have no founder pages: the one notice, and nothing of the blocker.
    for (const notAFounder of [world.staff, world.coach]) {
      signIn(notAFounder);
      const refused = await render(ownBlockerPage(blockerId));
      expect(refused).toContain(NOT_FOR_YOUR_ACCOUNT);
      expect(refused).not.toContain(BUYER_HEADLINE);
    }
  });

  it("shows each helper their own words on the help page, and sends the asker's company to its own page", async () => {
    const { blockerId, asker, firstHelper, secondHelper } = world;

    signIn(firstHelper);
    const firstHelpersPage = await render(helpPage(blockerId));
    expect(firstHelpersPage).toContain(BUYER_HEADLINE);
    expect(firstHelpersPage).toContain(REPLY_TEXT);
    // The helper is told when their own words go (spec 08 P2; G5).
    expect(firstHelpersPage).toContain(
      'Deleted from the OS 30 days after this blocker closes. Backup copies are gone within 7 days after that.',
    );
    for (const hidden of [...TYPED_TIMES, BOOKING_URL, asker.fullName, world.askerCompany.name]) {
      expect(firstHelpersPage).not.toContain(hidden);
    }

    signIn(secondHelper);
    const secondHelpersPage = await render(helpPage(blockerId));
    for (const own of [...TYPED_TIMES, BOOKING_URL]) expect(secondHelpersPage).toContain(own);
    for (const hidden of [REPLY_TEXT, asker.fullName, world.askerCompany.name]) {
      expect(secondHelpersPage).not.toContain(hidden);
    }

    for (const ownCompany of [asker, world.coFounder]) {
      signIn(ownCompany);
      expect(await redirectTargetOf(helpPage(blockerId))).toBe(`/network/blockers/${blockerId}`);
    }
    signIn(world.outsider);
    await expect(helpPage('not-a-blocker-id')).rejects.toMatchObject(NOT_FOUND_SIGNAL);
  });

  it('keeps the words off the dashboard for staff and a coach alike, and shows them to staff on the blocker’s own page only', async () => {
    const { blockerId, asker, firstHelper } = world;

    signIn(world.coach);
    const coachDashboard = await render(StaffDashboardPage());
    for (const shown of [BUYER_HEADLINE, asker.fullName, firstHelper.fullName]) {
      expect(coachDashboard).toContain(shown);
    }
    for (const words of EVERY_HELPERS_WORDS) expect(coachDashboard).not.toContain(words);
    // A coach is given no way to the blocker's page, and the page refuses one who types it.
    expect(coachDashboard).not.toContain(`/staff/blockers/${blockerId}`);
    const coachOnBlockerPage = await render(staffBlockerPage(blockerId));
    expect(coachOnBlockerPage).toContain(NOT_FOR_YOUR_ACCOUNT);
    for (const hidden of [BUYER_HEADLINE, asker.fullName, ...EVERY_HELPERS_WORDS]) {
      expect(coachOnBlockerPage).not.toContain(hidden);
    }

    signIn(world.staff);
    const staffDashboard = await render(StaffDashboardPage());
    expect(staffDashboard).toContain(`/staff/blockers/${blockerId}`);
    for (const words of EVERY_HELPERS_WORDS) expect(staffDashboard).not.toContain(words);
    const staffOnBlockerPage = await render(staffBlockerPage(blockerId));
    for (const shown of [BUYER_HEADLINE, asker.fullName, REPLY_TEXT, BOOKING_URL, ...TYPED_TIMES]) {
      expect(staffOnBlockerPage).toContain(shown);
    }
    await expect(staffBlockerPage('8f2d1c5e-3a47-4b0d-9e61-7c4a2b9d0f13')).rejects.toMatchObject(
      NOT_FOUND_SIGNAL,
    );

    // A founder who types either staff address: the notice.
    signIn(firstHelper);
    for (const refused of [
      await render(StaffDashboardPage()),
      await render(staffBlockerPage(blockerId)),
    ]) {
      expect(refused).toContain(NOT_FOR_YOUR_ACCOUNT);
      expect(refused).not.toContain(BUYER_HEADLINE);
    }
  });

  it('shows the network page, the dashboard, the forms and Settings to the founders in the journey without a name that was not shared', async () => {
    const { blockerId, asker, outsider } = world;

    // Another founder: the card on the board, by topic, with no name.
    signIn(outsider);
    const board = await render(networkPage());
    expect(board).toContain(BUYER_HEADLINE);
    expect(board).toContain(`/network/board/${blockerId}`);
    expect(board).toContain(TEST_TOPICS.b2bEnterprise.specificName);
    for (const hidden of [asker.fullName, world.askerCompany.name, REPLY_TEXT]) {
      expect(board).not.toContain(hidden);
    }
    for (const tab of ['find', 'directory']) {
      expect(await render(networkPage({ tab }))).not.toContain(asker.fullName);
    }
    expect(await render(AddBlockerPage())).toContain('Next');
    expect(await render(PastBlockersPage())).not.toContain(BUYER_HEADLINE);

    // The asker: their own card with where it stands, on the network page and the dashboard.
    signIn(asker);
    const askersNetworkPage = await render(networkPage());
    expect(askersNetworkPage).toContain(BUYER_HEADLINE);
    expect(askersNetworkPage).toContain(`/network/blockers/${blockerId}`);
    const dashboard = await render(DashboardPage());
    expect(dashboard).toContain(BUYER_HEADLINE);
    expect(await render(SettingsPage())).toContain('founder-network');
    // The month's update is in, so the form shows what was sent (J3).
    expect(await render(MonthlyUpdatePage())).toContain('Two pilots signed.');
    const shell = await render(OsLayout({ children: null }));
    expect(shell).toContain('href="/network"');

    // The "Not this time" link of the email the first helper was sent: spent by their reply.
    const ask = found(emailsTo(ctx, world.firstHelper)[0], 'the ask email');
    const { action, token } = segmentsOfEmailLink(pathOfLink(ask.textBody, 'Not this time'));
    ctx.connections.session.signOut();
    const confirm = await render(
      EmailConfirmPage({
        params: Promise.resolve({ action, token }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(confirm).not.toContain('<button');
    for (const hidden of [asker.fullName, world.firstHelper.fullName, REPLY_TEXT]) {
      expect(confirm).not.toContain(hidden);
    }
  });

  it('shows the shared answer in Find help and on a past blocker once solved, and "Deleted on" where the words were, never "missing"', async () => {
    const { blockerId, asker, firstHelper, secondHelper, outsider } = world;
    await closeAsSolvedWithHelp();

    signIn(outsider);
    const findHelp = await render(
      networkPage({ tab: 'find', topic: TEST_TOPICS.b2bEnterprise.id }),
    );
    expect(findHelp).toContain(WHAT_HELPED);
    for (const hidden of [asker.fullName, world.askerCompany.name, secondHelper.fullName]) {
      expect(findHelp).not.toContain(hidden);
    }
    expect(await render(networkPage())).not.toContain(BUYER_HEADLINE);

    signIn(asker);
    const past = await render(PastBlockersPage());
    for (const shown of [BUYER_HEADLINE, WHAT_HELPED, secondHelper.fullName]) {
      expect(past).toContain(shown);
    }
    // B13: a closed blocker shows how it ended and no conversation.
    const closedPage = await render(ownBlockerPage(blockerId));
    expect(closedPage).toContain(WHAT_HELPED);
    for (const words of EVERY_HELPERS_WORDS) expect(closedPage).not.toContain(words);

    // Thirty days after the close, the clean-up runs.
    ctx.clock.set('2026-12-11T10:00:00.000Z');
    expect(await runJobNow(ctx, 'reply_text_cleanup')).toEqual({
      replyTextsDeleted: 1,
      callOfferDetailsDeleted: 1,
    });

    signIn(world.staff);
    const staffPage = await render(staffBlockerPage(blockerId));
    signIn(firstHelper);
    const firstHelpersPage = await render(helpPage(blockerId));
    signIn(secondHelper);
    const secondHelpersPage = await render(helpPage(blockerId));
    for (const screen of [staffPage, firstHelpersPage, secondHelpersPage]) {
      expect(screen).toContain('Deleted on 11 Dec 2026.');
      expect(screen).not.toContain(WORDS_ARE_MISSING);
      for (const words of EVERY_HELPERS_WORDS) expect(screen).not.toContain(words);
    }
    // The facts are kept: staff still see who replied and who offered the call.
    for (const kept of [firstHelper.fullName, secondHelper.fullName, BUYER_HEADLINE]) {
      expect(staffPage).toContain(kept);
    }
  });
});
