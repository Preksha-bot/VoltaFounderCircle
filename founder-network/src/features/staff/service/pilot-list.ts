/**
 * The pilot list: which founders the network is switched on for (F14; spec 08 H5 to H7;
 * ASSUMPTIONS I3).
 *
 * This feature is the ONLY writer of `network.pilot_list`. Staff alone read and change it; the
 * row rules refuse a coach and a founder whatever reached them (spec 08 H6). The one write that
 * is not a staff member's is `switchOnLaunchCompanies`, the command-line step that fills the
 * list at go-live.
 */

import 'server-only';

import { asPerson, asService } from '@/app-context/database';
import type { AppContext, PersonContext } from '@/app-context/types';
import {
  readCompaniesNamed,
  readCompanyProfiles,
  readFounderNames,
  readFoundersOfCompanies,
} from '@/connections/os/os-data';
import { appError, isNotPermittedError, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { staffCopy } from '../copy';
import { createNameBook } from '../dashboard-view';
import { describeLaunch, LAUNCH_COMPANIES, launchCompanyNameKeys } from '../launch-companies';
import { toPilotMembers } from '../pilot-list';
import {
  deletePilotMember,
  insertPilotMember,
  insertPilotMembers,
  selectPilotList,
} from '../repository';
import { setPilotMembershipInputSchema } from '../schemas';
import type {
  LaunchCompany,
  LaunchCompanyOutcome,
  PilotMember,
  PilotMembershipChange,
  SetPilotMembershipInput,
} from '../types';

import { dashboardNames, staffOnly } from './shared';

function founderNotFound(): AppError {
  return appError('not_found', 'founder_not_found', staffCopy.errors.founderNotFound);
}

/**
 * Lists the founders the network is switched on for (I3; spec 08 H5).
 *
 * WHO: Volta staff. A coach cannot read the pilot list (the row rule returns nothing), so for a
 * coach the result is empty and the page does not show the list. A founder gets an empty list
 * too: the row rule would show a founder their own row, and this list is not for them.
 *
 * Rules:
 * - Reads `network.pilot_list` as the person. Names from the connection views. Ordered by
 *   company name, then by name.
 * - This is the one place of the app that names `pilot_list` for a screen. Whether a founder
 *   HAS the network is always asked of `network.person_has_network()` /
 *   `network.has_network_access()`, never worked out from this list.
 */
export async function listPilotMembers(ctx: PersonContext): Promise<PilotMember[]> {
  if (ctx.person.role !== 'staff') return [];
  return asPerson(ctx, async (sql) => {
    const entries = await selectPilotList(sql);
    const founders = await readFounderNames(
      sql,
      entries.map((entry) => entry.personId),
    );
    const companies = await readCompanyProfiles(sql, [
      ...new Set(founders.map((founder) => founder.companyId)),
    ]);
    return toPilotMembers(entries, createNameBook(dashboardNames(founders, companies)));
  });
}

/**
 * Switches the network on or off for one founder (I3; spec 08 H5, H6).
 *
 * WHO: Volta staff only, not coaches.
 *
 * Rules:
 * - On: `personId` must be a founder the OS knows (`readFounderNames`). Insert into
 *   `network.pilot_list` (`person_id`, `added_at` from `ctx.clock.now()`), skipping a row that
 *   exists.
 * - Off: delete the row, WHOEVER the id belongs to. The OS is not asked: a founder it no longer
 *   knows stays on the list under the fallback name, and "Remove" must be able to take that row
 *   off. An id that is on no row changes nothing (`changed: false`).
 * - Safe to press twice: a repeat returns `changed: false`.
 * - It takes effect at once, on pages, Server Actions and row rules alike, because all three ask
 *   the database's one helper.
 * - Switching a founder off hides the network from them. It deletes nothing they posted.
 * - The row rules refuse too (spec 08 H6): a write the database turns away with `42501` comes
 *   back as `staff_only`, whatever the context said about the caller's role.
 *
 * Reasons: `staff_only` (code `not_allowed`): the caller is a coach or a founder;
 * `founder_not_found` (code `not_found`): switching ON and the OS knows no such founder, or
 * `personId` is not an id at all.
 *
 * Writes: `network.pilot_list`.
 */
export async function setPilotMembership(
  ctx: PersonContext,
  input: SetPilotMembershipInput,
): Promise<Result<PilotMembershipChange>> {
  if (ctx.person.role !== 'staff') return err(staffOnly(staffCopy.errors.staffOnly));
  const parsed = setPilotMembershipInputSchema.safeParse(input);
  if (!parsed.success) return err(founderNotFound());
  const { personId, isOnPilot } = parsed.data;
  const now = ctx.clock.now();

  try {
    const changed = await asPerson(ctx, async (sql) => {
      if (!isOnPilot) return deletePilotMember(sql, personId);
      const [founder] = await readFounderNames(sql, [personId]);
      return founder === undefined ? null : insertPilotMember(sql, personId, now);
    });
    if (changed === null) return err(founderNotFound());
    return ok({ personId, isOnPilot, changed });
  } catch (error) {
    if (isNotPermittedError(error)) return err(staffOnly(staffCopy.errors.staffOnly));
    throw error;
  }
}

/**
 * Switches the network on for every founder of the launch companies: the one-time step that
 * fills the pilot list at go-live (I3; Preksha, 12 Dec 2026). Run by
 * `npm run launch-companies` (`scripts/switch-on-launch-companies.ts`).
 *
 * WHO: nobody signed in. It runs as the service, like a job, for the person at the command line
 * who has the database's secret key. No page and no Server Action calls it.
 *
 * Rules:
 * - The launch companies are known by NAME only. Each name is looked up among the companies the
 *   OS holds (connection C2), without regard to case or extra spaces; every founder of a match
 *   who can sign in is put on `network.pilot_list` (`added_at` from `ctx.clock.now()`).
 * - Safe to run twice: a founder already on the list is skipped, and nobody is ever taken off.
 *   Run it again after a launch company's founders are added to the OS.
 * - A name the OS does not hold switches nobody on. The outcome says so (`not_found`), so the
 *   spelling can be checked against the OS's records.
 * - Two different companies of the OS that share a launch name are BOTH switched on: a name is
 *   all the list knows. The outcome counts them (`companiesMatched`), so they can be checked.
 * - One transaction: the list is filled for every match, or not at all.
 * - Privacy rule 6: the outcome holds company names from the launch list and counts. Never a
 *   person's name or id.
 *
 * @param ctx the app's context.
 * @param launchCompanies the companies to switch on. The launch list unless a test passes its
 *   own made-up names (privacy rule 8).
 * @returns one outcome per launch company, in the order of the list.
 * @throws whatever the database throws. Nothing is caught: a failed run changes nothing.
 *
 * Writes: `network.pilot_list`.
 */
export async function switchOnLaunchCompanies(
  ctx: AppContext,
  launchCompanies: readonly LaunchCompany[] = LAUNCH_COMPANIES,
): Promise<LaunchCompanyOutcome[]> {
  const now = ctx.clock.now();
  return asService(ctx, async (sql) => {
    const companies = await readCompaniesNamed(sql, launchCompanyNameKeys(launchCompanies));
    const founders = await readFoundersOfCompanies(
      sql,
      companies.map((company) => company.companyId),
    );
    const added = await insertPilotMembers(
      sql,
      founders.map((founder) => founder.personId),
      now,
    );
    return describeLaunch(launchCompanies, companies, founders, new Set(added));
  });
}
