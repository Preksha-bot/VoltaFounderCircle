/**
 * "Who to ask next" on a blocker's own page: Volta staff name one founder to ask about the
 * blocker in the next weekly email (F14; ASSUMPTIONS E14; Preksha, 11 Dec).
 *
 * The rule and the data are the matching feature's, which decides who is asked and is the only
 * writer of `network.staff_ask_requests`: `matching.nameFounderToAsk`, `clearNamedFounder`,
 * `getStaffAskRequest` and `listStaffAskCandidates`. They deal in ids. This file adds what the
 * page needs: the names of the founders and of the member of staff, through the connection
 * views, and the order the founders are listed in.
 *
 * For the staff role only. A coach never gets the page, and each function here refuses or
 * returns nothing for anyone who is not staff; the row rules and the database's own checks
 * refuse too. Privacy rule 6: a name never goes into a log line or an error message.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import { readCompanyProfiles, readFounderNames, readStaffPeople } from '@/connections/os/os-data';
import {
  clearNamedFounder,
  getStaffAskRequest,
  listStaffAskCandidates,
  nameFounderToAsk,
  type FounderNamed,
  type NamedFounderCleared,
  type NameFounderToAskInput,
  type StaffAskBlockerInput,
} from '@/features/matching';
import type { Result } from '@/lib/result';

import { buildAskNextView, whyNobodyCanBeNamed, type AskNextNames } from '../ask-next';
import { staffCopy } from '../copy';
import { createNameBook } from '../dashboard-view';
import type { StaffAskNextView, StaffBlockerRow } from '../types';

import { dashboardNames } from './shared';

/**
 * Reads the names of the given founders with their companies, and of Volta staff when a member
 * of staff has to be named too. One statement each: no query per founder.
 */
function readAskNextNames(
  ctx: PersonContext,
  founderIds: readonly string[],
  needsStaffNames: boolean,
): Promise<AskNextNames> {
  return asPerson(ctx, async (sql) => {
    const founders = await readFounderNames(sql, founderIds);
    const companies = await readCompanyProfiles(sql, [
      ...new Set(founders.map((founder) => founder.companyId)),
    ]);
    return {
      book: createNameBook(dashboardNames(founders, companies)),
      staffPeople: needsStaffNames ? await readStaffPeople(sql) : [],
      unknownStaffMember: staffCopy.unknownStaffMember,
    };
  });
}

/**
 * Loads the "Who to ask next" part of one blocker's page (E14).
 *
 * WHO: called by `getStaffBlocker` only, after it checked the staff role and read the blocker's
 * row as that person.
 *
 * Rules:
 * - No founder can be named for an Only Volta blocker (E9) or a closed one: the view then says
 *   which, and nothing is read.
 * - Otherwise: the name on the blocker, if any (who, named by whom and when, and why the last
 *   weekly run could not ask them, or when the ask went out), and every founder who can be
 *   named, by company name, then by name.
 * - Who can be named is the database's one rule, read through the matching feature. A founder
 *   who was already asked about the blocker is listed too (staff cannot read who was asked);
 *   naming them is refused when it is saved.
 *
 * Uses (reads, as the person): `matching.getStaffAskRequest`, `matching.listStaffAskCandidates`,
 * the connection views.
 */
export async function loadAskNext(
  ctx: PersonContext,
  blocker: Pick<StaffBlockerRow, 'blockerId' | 'sharingChoice' | 'status'>,
): Promise<StaffAskNextView> {
  const reason = whyNobodyCanBeNamed(blocker);
  if (reason !== null) return { kind: 'not_available', reason };

  const { blockerId } = blocker;
  const request = await getStaffAskRequest(ctx, { blockerId });
  const candidates = await listStaffAskCandidates(ctx, { blockerId });
  const founderIds = new Set(candidates.map((candidate) => candidate.personId));
  if (request !== null) founderIds.add(request.helperId);

  const names = await readAskNextNames(ctx, [...founderIds], request !== null);
  return buildAskNextView(request, candidates, names);
}

/**
 * "Ask in the next weekly email": names one founder to ask about a blocker (E14).
 *
 * WHO: a person with the STAFF role. Never a coach.
 *
 * Rules: those of `matching.nameFounderToAsk`, which this calls and nothing else. One name per
 * blocker; a name that is there is replaced; while it waits the automatic match is off for the
 * blocker. Safe to press twice: the same founder again returns `changed: false`.
 *
 * Reasons: `staff_only` (code `not_allowed`), `invalid_input`,
 * `staff_ask_needs_an_open_shared_blocker`, `staff_ask_helper_not_a_founder`,
 * `staff_ask_helper_is_own_company`, `staff_ask_helper_has_no_network`,
 * `staff_ask_helper_already_asked`, `staff_ask_requests_one_per_blocker`. Each message is plain
 * and names nobody.
 */
export function nameFounderForBlocker(
  ctx: PersonContext,
  input: NameFounderToAskInput,
): Promise<Result<FounderNamed>> {
  return nameFounderToAsk(ctx, input);
}

/**
 * "Clear": takes the waiting name off a blocker, which puts the automatic match back on for it
 * (E14).
 *
 * WHO: a person with the STAFF role. Never a coach.
 *
 * Rules: those of `matching.clearNamedFounder`. Only a waiting name is cleared; one that was
 * sent stays as the record of who was asked. Safe to press twice (`cleared: false`).
 *
 * Reasons: `staff_only` (code `not_allowed`), `invalid_input`.
 */
export function clearNamedFounderForBlocker(
  ctx: PersonContext,
  input: StaffAskBlockerInput,
): Promise<Result<NamedFounderCleared>> {
  return clearNamedFounder(ctx, input);
}
