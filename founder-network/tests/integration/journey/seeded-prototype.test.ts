/**
 * The seeded prototype, left running: the made-up dataset as `npm run db:reset` leaves it, the
 * five jobs run on their timetable for nine weeks, and every page opened by every made-up
 * person, with EVERY feature real (ASSUMPTIONS E1 to E9, I3, J2, J4; spec 07 A3.6, A3.7, A4.4;
 * Laura 20 Nov, L3; privacy rules 1, 2 and 4).
 *
 * The other journey files follow one blocker. This one asks whether the rules still hold when 25
 * founders, their history and the jobs meet: it states each rule as something that must be true
 * of EVERYTHING the run stored and sent, and checks all of it.
 *
 * Replaced, because there is no Next.js request: the page guards (rebuilt over the test context)
 * and the address hook of the shell's menu. No feature and no Server Action is replaced.
 */

import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as NavigationModule from 'next/navigation';

import DashboardPage from '@/app/(os)/dashboard/page';
import OsLayout from '@/app/(os)/layout';
import MonthlyUpdatePage from '@/app/(os)/monthly-update/page';
import MyBlockerPage from '@/app/(os)/network/blockers/[blockerId]/page';
import AddBlockerPage from '@/app/(os)/network/blockers/new/page';
import HelpBlockerPage from '@/app/(os)/network/board/[blockerId]/page';
import HelpGivenPage from '@/app/(os)/network/help-given/page';
import NetworkPage from '@/app/(os)/network/page';
import PastBlockersPage from '@/app/(os)/network/past/page';
import SettingsPage from '@/app/(os)/settings/page';
import StaffBlockerPage from '@/app/(os)/staff/blockers/[blockerId]/page';
import StaffDashboardPage from '@/app/(os)/staff/dashboard/page';
import type * as PageModule from '@/app-context/page';
import type { AppContext } from '@/app-context/types';
import { runJob, type JobName } from '@/features/jobs';
import { atlanticMonthOf } from '@/features/matching';
import { MS_PER_DAY } from '@/lib/clock';
import { ensureSeeded } from '@/prototype/seed';

import { asServiceInTest } from '../../support/database';

import { createJourneyContext, type JourneyContext } from './journey-fixtures';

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

/** The first Tuesday 13:00 UTC of the run (H8), and how many weekly runs follow it. */
const FIRST_RUN = '2026-11-03T13:00:00.000Z';
const WEEKS = 9;
const DAYS_PER_WEEK = 7;

interface SeededPerson {
  readonly id: string;
  readonly fullName: string;
  readonly role: 'founder' | 'coach' | 'staff';
  readonly companyId: string | null;
  readonly companyName: string | null;
  /** I3: a founder on the pilot list. Always false for staff and a coach, who need no row. */
  readonly isOnPilotList: boolean;
}

interface StoredBlocker {
  readonly id: string;
  readonly companyId: string;
  readonly founderId: string;
  readonly sharingChoice: 'with_name' | 'without_name' | 'volta_only';
  readonly status: string;
  readonly headline: string;
}

interface StoredAsk {
  readonly blockerId: string;
  readonly helperId: string;
  readonly week: string;
  readonly askedAt: string;
}

/** How a page ended for one person. */
type PageEnd = 'rendered' | 'not_found' | 'redirected';

/** Calls a page as Next.js does and says how it ended. Anything else it throws is a failure. */
async function open(page: () => Promise<ReactElement>): Promise<PageEnd> {
  try {
    renderToStaticMarkup(await page());
    return 'rendered';
  } catch (error) {
    const digest =
      typeof error === 'object' && error !== null && 'digest' in error ? error.digest : undefined;
    if (typeof digest === 'string' && digest.startsWith('NEXT_HTTP_ERROR_FALLBACK;404')) {
      return 'not_found';
    }
    if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT;')) return 'redirected';
    throw error;
  }
}

/** Counts the entries of each key. */
function countBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
  return counts;
}

describe('the seeded prototype, with the jobs run for nine weeks', () => {
  let ctx: JourneyContext;
  let people: SeededPerson[];
  let blockers: StoredBlocker[];
  let asks: StoredAsk[];
  /** The status and the counts of every job run, in the order they ran. */
  const runs: { jobName: string; status: string; counts: Readonly<Record<string, number>> }[] = [];

  async function run(jobName: JobName): Promise<void> {
    const report = await runJob(ctx, { jobName });
    if (report.kind !== 'ran') throw new Error(`The job ${jobName} was skipped.`);
    runs.push({ jobName, status: report.run.status, counts: report.run.counts });
  }

  beforeAll(async () => {
    ctx = await createJourneyContext({ now: '2026-11-02T12:00:00.000Z' });
    contexts.current = ctx;
    await ensureSeeded(ctx);

    const firstRun = new Date(FIRST_RUN).getTime();
    for (let week = 0; week < WEEKS; week += 1) {
      // Monday 13:00 UTC, the day before the weekly email: the weekly summary for Volta (I7).
      ctx.clock.set(new Date(firstRun + (week * DAYS_PER_WEEK - 1) * MS_PER_DAY));
      await run('staff_weekly_summary');
      // Tuesday 13:00 UTC: the weekly email. The next morning, 07:00 UTC: the three daily jobs.
      ctx.clock.set(new Date(firstRun + week * DAYS_PER_WEEK * MS_PER_DAY));
      await run('weekly_digest');
      ctx.clock.advance(18 / 24);
      await run('reply_text_cleanup');
      await run('flag_check');
      await run('blocker_cleanup');
    }

    people = await asServiceInTest(ctx.db, (sql) =>
      sql.query<SeededPerson>(
        `select p.id, p.full_name as "fullName", p.role, p.company_id as "companyId",
                c.name as "companyName",
                exists (select 1 from network.pilot_list l where l.person_id = p.id)
                  as "isOnPilotList"
         from os.people p
         left join os.companies c on c.id = p.company_id
         order by p.role, p.full_name`,
      ),
    );
    blockers = await asServiceInTest(ctx.db, (sql) =>
      sql.query<StoredBlocker>(
        `select b.id, b.company_id as "companyId", b.founder_id as "founderId",
                b.sharing_choice as "sharingChoice", b.status, b.headline
         from network.blockers b
         order by b.posted_at, b.id`,
      ),
    );
    asks = await asServiceInTest(ctx.db, (sql) =>
      sql.query<StoredAsk>(
        `select a.blocker_id as "blockerId", a.helper_id as "helperId", a.week,
                a.asked_at::text as "askedAt"
         from network.asks a
         order by a.asked_at, a.id`,
      ),
    );
  }, 240_000);

  afterAll(async () => {
    contexts.current = null;
    await ctx.db.close();
  });

  it('finishes every run of every job, and hands over every email it set out to send', () => {
    expect(runs).toHaveLength(WEEKS * 5);
    expect(runs.filter((each) => each.status !== 'succeeded')).toEqual([]);
    // I7: every Monday's run sent that week's summary to Volta.
    expect(
      runs.filter(
        (each) => each.jobName === 'staff_weekly_summary' && each.counts.summariesSent !== 1,
      ),
    ).toEqual([]);
    // B19: nothing in the made-up data closed 6 months ago, so the clean-up deletes no blocker.
    expect(
      runs.filter(
        (each) => each.jobName === 'blocker_cleanup' && each.counts.blockersDeleted !== 0,
      ),
    ).toEqual([]);
    expect(
      runs.filter((each) => (each.counts.failed ?? 0) + (each.counts.emailsFailed ?? 0) > 0),
    ).toEqual([]);
    // The run did something: founders were asked, and emails went out.
    expect(asks.length).toBeGreaterThan(0);
    expect(ctx.connections.email.sent.length).toBeGreaterThan(asks.length / 2);
  });

  it('sends the weekly summary to people with the staff role only, one week after another (I7)', () => {
    const peopleById = new Map(people.map((person) => [person.id, person]));
    const summaries = ctx.connections.email.sent.filter(
      (email) => email.kind === 'staff_weekly_summary',
    );

    expect(summaries.length).toBeGreaterThanOrEqual(WEEKS);
    for (const email of summaries) {
      const recipient = email.toPersonId === null ? undefined : peopleById.get(email.toPersonId);
      expect(recipient?.role).toBe('staff');
    }
    expect(new Set(summaries.map((email) => email.subject)).size).toBe(WEEKS);
  });

  it('never sends one person two weekly emails in one week (spec 07 A4.4)', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ personId: string; week: string }>(
        `select d.person_id as "personId", d.week from network.digests_sent d`,
      ),
    );
    const perPersonAndWeek = countBy(rows, (row) => `${row.personId} ${row.week}`);
    expect([...perPersonAndWeek.values()].filter((count) => count > 1)).toEqual([]);
    const weeklyEmails = ctx.connections.email.sent.filter(
      (email) => email.kind === 'weekly_digest',
    );
    expect(weeklyEmails).toHaveLength(rows.length);
  });

  it('keeps the three numbers of the asks: one per blocker per run, two per blocker and two per helper a calendar month (L3)', () => {
    const perBlockerAndWeek = countBy(asks, (ask) => `${ask.blockerId} ${ask.week}`);
    const perBlockerAndMonth = countBy(
      asks,
      (ask) => `${ask.blockerId} ${atlanticMonthOf(new Date(ask.askedAt))}`,
    );
    const perHelperAndMonth = countBy(
      asks,
      (ask) => `${ask.helperId} ${atlanticMonthOf(new Date(ask.askedAt))}`,
    );
    const perBlockerAndHelper = countBy(asks, (ask) => `${ask.blockerId} ${ask.helperId}`);

    expect(Math.max(...perBlockerAndWeek.values())).toBe(1);
    expect(Math.max(...perBlockerAndMonth.values())).toBeLessThanOrEqual(2);
    expect(Math.max(...perHelperAndMonth.values())).toBeLessThanOrEqual(2);
    expect(Math.max(...perBlockerAndHelper.values())).toBe(1);
    // Over nine weeks and three months the caps were reached, not merely never approached.
    expect(Math.max(...perBlockerAndMonth.values())).toBe(2);
  });

  it('asks only founders of another company who have the network, and only about a blocker shared with founders (E9, I3)', () => {
    const blockersById = new Map(blockers.map((blocker) => [blocker.id, blocker]));
    const peopleById = new Map(people.map((person) => [person.id, person]));
    const offThePilotIds = new Set(
      people
        .filter((person) => person.role === 'founder' && !person.isOnPilotList)
        .map((person) => person.id),
    );
    expect(offThePilotIds.size).toBeGreaterThan(0);

    for (const ask of asks) {
      const blocker = blockersById.get(ask.blockerId);
      const helper = peopleById.get(ask.helperId);
      expect(blocker?.sharingChoice).not.toBe('volta_only');
      expect(helper?.role).toBe('founder');
      expect(helper?.companyId).not.toBe(blocker?.companyId);
      expect(offThePilotIds.has(ask.helperId)).toBe(false);
    }
    // Nobody off the pilot list, and nobody who is not a founder, was sent a weekly email.
    for (const email of ctx.connections.email.sent) {
      if (email.kind !== 'weekly_digest') continue;
      // A weekly email always names a person: only the weekly summary for Volta, sent to the
      // address in the app's settings, has none (I7).
      const { toPersonId } = email;
      if (toPersonId === null) throw new Error('A weekly email was sent to no person.');
      expect(offThePilotIds.has(toPersonId)).toBe(false);
      expect(peopleById.get(toPersonId)?.role).toBe('founder');
    }
  });

  it('puts no word of a reply or a call offer in any email, and no name on a blocker shared without one (privacy rules 2 and 4)', async () => {
    const words = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ words: string }>(
        `select t.text as words from network.reply_texts t
         union all
         select d.note from network.call_offer_details d where d.note is not null
         union all
         select unnest(d.typed_times) from network.call_offer_details d
         union all
         select b.original_text from network.blockers b`,
      ),
    );
    expect(words.length).toBeGreaterThan(0);
    const everyEmail = ctx.connections.email.sent.map((email) => ({
      email,
      all: [email.subject, email.textBody, email.htmlBody].join('\n'),
    }));
    for (const { all } of everyEmail) {
      for (const { words: stored } of words) expect(all).not.toContain(stored);
    }

    const peopleById = new Map(people.map((person) => [person.id, person]));
    for (const blocker of blockers.filter((each) => each.sharingChoice !== 'with_name')) {
      const asker = peopleById.get(blocker.founderId);
      if (asker === undefined || asker.companyName === null) throw new Error('No such founder.');
      for (const { email, all } of everyEmail) {
        // The founder who posted it may be told about their own blocker. Nobody else may be
        // told who posted it, and staff are not told by email either (CONTRACTS, position 20).
        if (email.toPersonId === asker.id || !all.includes(blocker.headline)) continue;
        expect(all).not.toContain(asker.fullName);
        expect(all).not.toContain(asker.companyName);
      }
    }
    // An Only Volta blocker reaches no other founder at all (privacy rule 1).
    for (const blocker of blockers.filter((each) => each.sharingChoice === 'volta_only')) {
      for (const { email, all } of everyEmail) {
        if (email.kind === 'weekly_digest' && email.toPersonId !== blocker.founderId) {
          expect(all).not.toContain(blocker.headline);
        }
      }
    }
  });

  it('opens every page for every made-up person without an error', async () => {
    const fixedPages: Readonly<Record<string, () => Promise<ReactElement>>> = {
      '/dashboard': () => DashboardPage(),
      '/monthly-update': () => MonthlyUpdatePage(),
      '/settings': () => SettingsPage(),
      '/network': () => NetworkPage({ searchParams: Promise.resolve({}) }),
      '/network?tab=find': () => NetworkPage({ searchParams: Promise.resolve({ tab: 'find' }) }),
      '/network?tab=find&topic=hiring&q=trial': () =>
        NetworkPage({
          searchParams: Promise.resolve({ tab: 'find', topic: 'hiring', q: 'trial' }),
        }),
      '/network?tab=directory': () =>
        NetworkPage({ searchParams: Promise.resolve({ tab: 'directory' }) }),
      '/network/blockers/new': () => AddBlockerPage(),
      '/network/past': () => PastBlockersPage(),
      '/network/help-given': () => HelpGivenPage(),
      '/staff/dashboard': () => StaffDashboardPage(),
      'the shell': () => OsLayout({ children: null }),
    };
    const ends = new Map<string, number>();

    for (const person of people) {
      ctx.connections.session.signIn(person.id);
      for (const [address, page] of Object.entries(fixedPages)) {
        expect([person.role, address, await open(page)]).toEqual([
          person.role,
          address,
          'rendered',
        ]);
      }
      for (const blocker of blockers) {
        const params = Promise.resolve({ blockerId: blocker.id });
        const pagesOfBlocker = {
          own: await open(() => MyBlockerPage({ params })),
          help: await open(() => HelpBlockerPage({ params })),
          staff: await open(() => StaffBlockerPage({ params })),
        };
        for (const [page, end] of Object.entries(pagesOfBlocker)) {
          const key = `${person.role} ${page} ${end}`;
          ends.set(key, (ends.get(key) ?? 0) + 1);
        }
        // A founder's company's own blocker page opens for them and for nobody else's founders.
        // (A founder off the pilot list is shown the notice on every page, which renders.)
        if (person.role === 'founder' && person.isOnPilotList) {
          const isOwnCompany = person.companyId === blocker.companyId;
          expect([blocker.id, pagesOfBlocker.own]).toEqual([
            blocker.id,
            isOwnCompany ? 'rendered' : 'not_found',
          ]);
          if (isOwnCompany) expect(pagesOfBlocker.help).toBe('redirected');
        }
      }
    }
    ctx.connections.session.signOut();

    // Staff read every blocker's page. A coach and a founder get the notice there (rendered),
    // and neither ever gets another kind of page for it.
    expect(ends.get('staff staff rendered')).toBe(blockers.length);
    expect(ends.get('staff own rendered')).toBe(blockers.length);
    expect(ends.get('founder own rendered') ?? 0).toBeGreaterThan(0);
    expect(ends.get('founder help rendered') ?? 0).toBeGreaterThan(0);
    expect(ends.get('founder help redirected') ?? 0).toBeGreaterThan(0);
  }, 240_000);
});
