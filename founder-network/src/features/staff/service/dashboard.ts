/**
 * The one read-only dashboard for Volta staff and coaches: `/staff/dashboard` (F14; connection
 * C7; spec 01 L-1, L-3 to L-5; spec 08 P3, P6; ASSUMPTIONS I1, I2).
 *
 * Privacy rule 4: the dashboard is built from facts. It has no words of a reply or a call offer,
 * for staff and coaches alike; those are on a blocker's own page, for the staff role
 * (`./staff-blocker.ts`).
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import { readCompanyProfiles, readFounderNames } from '@/connections/os/os-data';

import {
  buildStaffDashboardView,
  companyIdsToName,
  NO_DASHBOARD_FACTS,
  personIdsToName,
} from '../dashboard-view';
import { selectDashboardFacts } from '../repository';
import type { StaffDashboardView } from '../types';

import { dashboardNames } from './shared';

/**
 * Loads the one read-only dashboard: `/staff/dashboard` (I1; spec 01 L-1, L-3, L-5).
 *
 * WHO: Volta staff or a coach (C7). The page calls it with the context from
 * `requireStaffOrCoach('/staff/dashboard')`. Runs as the person (`asPerson`), so the row rules
 * decide what comes back. A founder who reached it gets an empty dashboard: the row rules would
 * show a founder their own company's blockers, and this page is not for them, so nothing is
 * read for a founder at all.
 *
 * Rules:
 * - I1: the whole programme, for staff and coaches alike. Read-only: the page has no control
 *   that changes a blocker, a share or a match. Since 11 Dec the staff role's controls on a
 *   blocker (close, take down: I5; name whom to ask: E14) are on the blocker's own page, never
 *   here: the dashboard itself stays a list.
 * - Privacy rule 4 (L2): the dashboard carries the FACT of each reply and call offer and never
 *   the words, for staff and coaches alike. For the staff role each row links to the blocker's
 *   own page, `/staff/blockers/<blockerId>` (`getStaffBlocker`); a coach is shown no such link,
 *   and the page refuses a coach who types the address.
 * - Spec 01 L-1: each row says who asked, the topic, who helped, what helped and how long it
 *   took. "Who helped" is every founder with a reply or a call offer on the blocker, and the one
 *   the asker named when closing it (`outcome.helpedByName`).
 * - I2: `isOpenTooLong` and `totals.openTooLong` use 30 days (`BLOCKER_FLAG_AFTER_DAYS`),
 *   counted from `posted_at` to `ctx.clock.now()`.
 * - Names come from the connection views (`readFounderNames`, `readCompanyProfiles` in
 *   `src/connections/os/os-data.ts`), read in one statement each: no query per row.
 * - Open blockers first, then newest `posted_at` first. No paging in the prototype.
 *
 * Uses (reads, as the person): `network.blockers`, `network.outcomes`, `network.replies`,
 * `network.call_offers`, `network.shared_answers` (a count), `network.topics`, the connection
 * views. It does not read `network.asks` (the helper's alone: the count on the blocker is all
 * Volta sees of the asks).
 */
export async function getStaffDashboard(ctx: PersonContext): Promise<StaffDashboardView> {
  const now = ctx.clock.now();
  if (ctx.person.role === 'founder') {
    return buildStaffDashboardView(NO_DASHBOARD_FACTS, dashboardNames([], []), now);
  }
  return asPerson(ctx, async (sql) => {
    const facts = await selectDashboardFacts(sql);
    const founders = await readFounderNames(sql, personIdsToName(facts));
    const companies = await readCompanyProfiles(sql, companyIdsToName(facts, founders));
    return buildStaffDashboardView(facts, dashboardNames(founders, companies), now);
  });
}
