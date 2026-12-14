/**
 * A blocker's own page, for the staff role only: `/staff/blockers/<blockerId>` (F14; ASSUMPTIONS
 * G15, I1; Laura 20 Nov, L2: Volta staff read a reply and a call offer in full).
 *
 * Privacy rule 4: the words come from the help feature's ONE function for the staff role
 * (`help.getHelpInFullForStaff`), which checks the role and reads as the person, so the row
 * rules refuse a coach in the database as well. This feature's own repository reads the facts
 * and never the words.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import { readCompanyProfiles, readFounderNames } from '@/connections/os/os-data';
import { getHelpInFullForStaff } from '@/features/help';
import { appError, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { staffCopy } from '../copy';
import { buildStaffBlockerRows, companyIdsToName, personIdsToName } from '../dashboard-view';
import { selectBlockerHistory } from '../repository';
import { getStaffBlockerInputSchema } from '../schemas';
import type { GetStaffBlockerInput, StaffBlockerRow, StaffBlockerView } from '../types';

import { loadAskNext } from './ask-requests';
import { dashboardNames, staffOnly } from './shared';

function blockerNotFound(): AppError {
  return appError('not_found', 'blocker_not_found', staffCopy.errors.blockerNotFound);
}

/**
 * Gives the help feature's refusal this page's own wording. Its two reasons are the two of this
 * function; anything else it may return one day is passed on as it is.
 */
function toStaffBlockerError(error: AppError): AppError {
  if (error.reason === 'staff_only') return staffOnly(staffCopy.errors.blockerStaffOnly);
  if (error.reason === 'blocker_not_found') return blockerNotFound();
  return error;
}

/**
 * Reads one blocker's facts as the person and builds its dashboard row, with the same code as
 * the dashboard's rows.
 *
 * @returns null when the caller can read no blocker with that id.
 */
function readStaffBlockerRow(
  ctx: PersonContext,
  blockerId: string,
  now: Date,
): Promise<StaffBlockerRow | null> {
  return asPerson(ctx, async (sql) => {
    const history = await selectBlockerHistory(sql, blockerId);
    if (history === null) return null;
    const founders = await readFounderNames(sql, personIdsToName(history));
    const companies = await readCompanyProfiles(sql, companyIdsToName(history, founders));
    const [row] = buildStaffBlockerRows(history, dashboardNames(founders, companies), now);
    return row ?? null;
  });
}

/**
 * Loads one blocker for Volta staff, with its reply and call offer in full:
 * `/staff/blockers/<blockerId>` (G15; Laura 20 Nov, L2).
 *
 * WHO: a person with the STAFF role. The page (`src/app/(os)/staff/blockers/[blockerId]/page.tsx`,
 * inside the `(os)` group) calls it with the context from
 * `requireStaffOrCoach('/staff/blockers/<blockerId>')` and shows the not-allowed notice for
 * `staff_only`, so a coach who types the address sees nothing of the blocker. Coaches keep the
 * dashboard without the words (not decided: they are left out).
 *
 * Rules:
 * - `blocker` is the blocker's facts exactly as its dashboard row has them (`StaffBlockerRow`:
 *   who asked, the topic, the headline, the status, the facts of the help, the outcome), built
 *   by the same code as `getStaffDashboard`'s rows, for this one blocker.
 * - `replies`, `callOffers` and `retention` come from
 *   `help.getHelpInFullForStaff(ctx, { blockerId })`: each reply's words and each call offer's
 *   details (booking link or typed times, video link, optional line). This feature's own
 *   repository does not read the two words tables.
 * - `askNext` is "Who to ask next" (E14): the founder staff named for the blocker, if any, and
 *   who can be named, from `loadAskNext` (`./ask-requests.ts`). For an Only Volta blocker or a
 *   closed one it says which, and nothing more.
 * - Runs as the person. The role is checked first, and the row rules refuse a coach in the
 *   database as well.
 * - Any blocker of the programme, open or closed, whatever its sharing choice. Words deleted by
 *   the 30-day clean-up show as deleted, with the two-date wording.
 * - This function reads and changes nothing. The blocker's original text and wording are not
 *   shown (the headline is its label, as on the dashboard). What staff can do from the page
 *   (I5, E14; Preksha, 11 Dec) has functions of its own: `closeStaffBlocker` and
 *   `takeDownStaffBlocker` (`./blocker-controls.ts`), and naming a founder to ask
 *   (`./ask-requests.ts`).
 * - Privacy rule 6: nothing of the words, a name or a headline goes into a log line.
 *
 * Reasons: `staff_only` (code `not_allowed`): the caller is a coach or a founder.
 * `blocker_not_found` (code `not_found`): no such blocker, or `blockerId` is not an id; the page
 * ends in `notFound()`.
 *
 * Uses (reads, as the person): what `getStaffDashboard` reads, for one blocker;
 * `help.getHelpInFullForStaff`; and, through `loadAskNext`, `matching.getStaffAskRequest` and
 * `matching.listStaffAskCandidates`.
 */
export async function getStaffBlocker(
  ctx: PersonContext,
  input: GetStaffBlockerInput,
): Promise<Result<StaffBlockerView>> {
  if (ctx.person.role !== 'staff') return err(staffOnly(staffCopy.errors.blockerStaffOnly));
  const parsed = getStaffBlockerInputSchema.safeParse(input);
  if (!parsed.success) return err(blockerNotFound());
  const { blockerId } = parsed.data;
  const now = ctx.clock.now();

  const blocker = await readStaffBlockerRow(ctx, blockerId, now);
  if (blocker === null) return err(blockerNotFound());

  const help = await getHelpInFullForStaff(ctx, { blockerId });
  if (!help.ok) return err(toStaffBlockerError(help.error));

  return ok({
    asOf: now,
    blocker,
    replies: help.value.replies,
    callOffers: help.value.callOffers,
    retention: help.value.retention,
    askNext: await loadAskNext(ctx, blocker),
  });
}
