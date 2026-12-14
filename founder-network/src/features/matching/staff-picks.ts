/**
 * Volta staff name whom to ask about a blocker: the staff side of matching's use cases (F7;
 * ASSUMPTIONS E14; Preksha, 11 Dec; migration 0021).
 *
 * A second service file of this feature, beside `./service.ts`: that one holds the weekly run
 * and a helper's answer, this one what a member of Volta staff does from a blocker's own page.
 * The staff feature calls these and adds the names and the wording; it writes nothing itself,
 * so `network.staff_ask_requests` has one writer.
 *
 * - `nameFounderToAsk`: name one founder for a blocker, or replace the name that is there.
 * - `clearNamedFounder`: take a waiting name off, which puts the automatic match back on.
 * - `getStaffAskRequest`: the name on a blocker, waiting or sent, with why it last could not be
 *   sent.
 * - `listStaffAskCandidates`: who can be named.
 *
 * Every function runs as the signed-in person. The staff role is checked here for a plain
 * answer; the real guard is the database, which checks who is naming whom for which blocker
 * when the name is saved, and shows the table to the staff role alone. A coach and a founder
 * get nothing: no name, no list, no write.
 *
 * Privacy: only ids, dates and closed-set words pass through here. An asker never learns who
 * was asked about their blocker (spec 03 R15), and no message names a founder (privacy rule 6).
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import type { SqlExecutor } from '@/db/types';
import {
  appError,
  databaseRuleBroken,
  isNotPermittedError,
  type AppError,
  type AppErrorCode,
} from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { STAFF_PICK_MESSAGES } from './copy';
import {
  deleteStaffAskRequest,
  insertStaffAskRequest,
  selectStaffAskCandidates,
  selectStaffAskRequest,
  type StaffAskRequestToSave,
} from './repository';
import { nameFounderToAskInputSchema, staffAskBlockerInputSchema } from './schemas';
import type {
  FounderNamed,
  NamedFounderCleared,
  NameFounderToAskInput,
  StaffAskBlockerInput,
  StaffAskCandidate,
  StaffAskRequest,
} from './types';

/** A reason a name can be refused for: the keys of the feature's messages for it. */
type StaffPickRefusal = keyof typeof STAFF_PICK_MESSAGES;

/** The kind of error each refusal is (`src/lib/errors.ts`). */
const ERROR_CODES: Readonly<Record<StaffPickRefusal, AppErrorCode>> = {
  staff_only: 'not_allowed',
  invalid_input: 'invalid_input',
  staff_ask_needs_an_open_shared_blocker: 'conflict',
  staff_ask_helper_not_a_founder: 'not_found',
  staff_ask_helper_is_own_company: 'conflict',
  staff_ask_helper_has_no_network: 'conflict',
  staff_ask_helper_already_asked: 'conflict',
  staff_ask_requests_one_per_blocker: 'conflict',
};

function refusal(reason: StaffPickRefusal): AppError {
  return appError(ERROR_CODES[reason], reason, STAFF_PICK_MESSAGES[reason]);
}

/**
 * True for a token that is one of the refusals above. Own keys only: `in` would also say yes to
 * what every object inherits ("constructor", "toString"), and a database message of that one
 * word would then be answered with no error code and no wording.
 */
function isStaffPickRefusal(token: string): token is StaffPickRefusal {
  return Object.hasOwn(ERROR_CODES, token);
}

/**
 * Turns the database's refusal of a name into the error the screen shows, keeping the
 * database's token as the reason. A refused row rule or a missing privilege (SQLSTATE 42501;
 * `docs/database.md`, section 9) is "staff only": the table is the staff role's alone.
 *
 * @returns null when the error is not a refusal a person can cause; the caller rethrows it.
 */
function refusalFromDatabase(error: unknown): AppError | null {
  if (isNotPermittedError(error)) return refusal('staff_only');
  const token = databaseRuleBroken(error);
  return token !== undefined && isStaffPickRefusal(token) ? refusal(token) : null;
}

/**
 * Puts a name on a blocker in one transaction: nothing when that founder is already the name
 * waiting, otherwise the name that is there (waiting or sent) makes way and the new one is
 * saved. When the database refuses the new name the transaction ends without a change, so the
 * old name stays.
 *
 * @returns true when a name was saved, false for a repeat.
 */
async function saveName(sql: SqlExecutor, toSave: StaffAskRequestToSave): Promise<boolean> {
  const current = await selectStaffAskRequest(sql, toSave.blockerId);
  if (current?.state === 'waiting' && current.helperId === toSave.helperId) return false;
  if (current !== null) await deleteStaffAskRequest(sql, toSave.blockerId, false);
  await insertStaffAskRequest(sql, toSave);
  return true;
}

/**
 * Names one founder to ask about a blocker in the next weekly email (E14).
 *
 * WHO: a person with the STAFF role, from a blocker's own page (`staff.nameFounderForBlocker`).
 * Never a coach, never a founder.
 *
 * Rules:
 * - One name per blocker. A name that is already there, waiting or sent, is replaced.
 * - While the name is waiting the automatic match is off for the blocker: the next weekly run
 *   asks this founder and nobody else about it (`recordAsksForWeek`).
 * - Who may be named is the database's rule, checked when the name is saved: a founder the OS
 *   knows, not of the blocker's company, who has the Founders Circle and was never asked about
 *   this blocker. They need no been-there record. The blocker must be open and shared with
 *   founders (E9).
 * - Whether they can be asked THIS week (their switches, their caps, this week's email) is not
 *   checked here: those are facts of the run, and the blocker's page shows what the run found.
 * - `requested_at` is `ctx.clock.now()`. Safe to press twice: naming the founder who is already
 *   waiting changes nothing and returns `changed: false`.
 *
 * Reasons: `staff_only` (code `not_allowed`); `invalid_input`;
 * `staff_ask_needs_an_open_shared_blocker` (`conflict`: closed, Only Volta or gone);
 * `staff_ask_helper_not_a_founder` (`not_found`); `staff_ask_helper_is_own_company`,
 * `staff_ask_helper_has_no_network`, `staff_ask_helper_already_asked` (`conflict`);
 * `staff_ask_requests_one_per_blocker` (`conflict`: a colleague named someone at the same
 * moment).
 *
 * Writes: `network.staff_ask_requests` (delete, insert).
 */
export async function nameFounderToAsk(
  ctx: PersonContext,
  input: NameFounderToAskInput,
): Promise<Result<FounderNamed>> {
  if (ctx.person.role !== 'staff') return err(refusal('staff_only'));
  const parsed = nameFounderToAskInputSchema.safeParse(input);
  if (!parsed.success) return err(refusal('invalid_input'));
  const { blockerId, helperId } = parsed.data;
  const toSave: StaffAskRequestToSave = {
    blockerId,
    helperId,
    requestedByPersonId: ctx.person.personId,
    requestedAt: ctx.clock.now(),
  };

  try {
    const changed = await asPerson(ctx, (sql) => saveName(sql, toSave));
    return ok({ blockerId, helperId, changed });
  } catch (error) {
    const refused = refusalFromDatabase(error);
    if (refused === null) throw error;
    return err(refused);
  }
}

/**
 * Takes the waiting name off a blocker (E14). The automatic match is then on again for it, from
 * the next weekly run.
 *
 * WHO: a person with the STAFF role (`staff.clearNamedFounderForBlocker`).
 *
 * Rules:
 * - Only a name that is still waiting is cleared. A name that was sent stays: the ask went out,
 *   and the row is the record of who was asked.
 * - Safe to press twice: with no name waiting it returns `cleared: false`.
 * - The row rule lets staff alone delete: for anyone else nothing is removed.
 *
 * Reasons: `staff_only` (code `not_allowed`); `invalid_input`.
 *
 * Writes: `network.staff_ask_requests` (delete).
 */
export async function clearNamedFounder(
  ctx: PersonContext,
  input: StaffAskBlockerInput,
): Promise<Result<NamedFounderCleared>> {
  if (ctx.person.role !== 'staff') return err(refusal('staff_only'));
  const parsed = staffAskBlockerInputSchema.safeParse(input);
  if (!parsed.success) return err(refusal('invalid_input'));
  const { blockerId } = parsed.data;

  const cleared = await asPerson(ctx, (sql) => deleteStaffAskRequest(sql, blockerId, true));
  return ok({ blockerId, cleared });
}

/**
 * Reads the name on one blocker: who is named, by whom, since when, and either why the last run
 * could not ask them or when the ask went out (E14).
 *
 * WHO: a person with the STAFF role. Anyone else gets null, and the row rule would show them
 * nothing anyway: an asker must never learn who was asked (spec 03 R15).
 *
 * @returns null when the blocker has no name, when the id is not one, or for a caller who is not
 *   staff. Ids, dates and closed-set words only: the staff feature adds the names.
 */
export async function getStaffAskRequest(
  ctx: PersonContext,
  input: StaffAskBlockerInput,
): Promise<StaffAskRequest | null> {
  if (ctx.person.role !== 'staff') return null;
  const parsed = staffAskBlockerInputSchema.safeParse(input);
  if (!parsed.success) return null;
  return asPerson(ctx, (sql) => selectStaffAskRequest(sql, parsed.data.blockerId));
}

/**
 * Lists who can be named for a blocker (E14): every founder who has the Founders Circle and is
 * not of the blocker's company. The database's one definition (`network.staff_ask_candidates`).
 *
 * WHO: a person with the STAFF role. Anyone else gets an empty list.
 *
 * Rules:
 * - Empty for a blocker that cannot have a name: closed, Only Volta, or unknown.
 * - A founder who was already asked about the blocker is listed too: staff cannot read who was
 *   asked. Naming them is refused when the name is saved (`staff_ask_helper_already_asked`).
 *
 * @returns ids only, in no order a screen should rely on: the staff feature reads the names and
 *   sorts by company, then name.
 */
export async function listStaffAskCandidates(
  ctx: PersonContext,
  input: StaffAskBlockerInput,
): Promise<StaffAskCandidate[]> {
  if (ctx.person.role !== 'staff') return [];
  const parsed = staffAskBlockerInputSchema.safeParse(input);
  if (!parsed.success) return [];
  return asPerson(ctx, (sql) => selectStaffAskCandidates(sql, parsed.data.blockerId));
}
