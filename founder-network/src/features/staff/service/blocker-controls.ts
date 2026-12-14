/**
 * The two things Volta staff can do to a blocker from its own page: take it down, and mark an
 * open one as closed (F14; ASSUMPTIONS I5, B18; Preksha, 11 Dec).
 *
 * Both belong to the blockers feature, which is the only writer of a blocker and its outcome:
 * `blockers.takeDownBlocker` and `blockers.closeBlockerAsStaff`, each one call of a database
 * function that checks the caller itself. This file adds what the staff screens need around
 * them: the staff role checked first, so a coach gets a plain answer, and nothing else. No
 * second way to do either is written here.
 */

import 'server-only';

import type { PersonContext } from '@/app-context/types';
import {
  closeBlockerAsStaff,
  takeDownBlocker,
  type BlockerClosedByStaff,
  type BlockerTakenDown,
  type CloseBlockerAsStaffInput,
  type TakeDownBlockerInput,
} from '@/features/blockers';
import { err, type Result } from '@/lib/result';

import { staffCopy } from '../copy';

import { staffOnly } from './shared';

const copy = staffCopy.errors;

/**
 * The blockers feature answers a caller the database refused with its own wording, which is
 * written for a founder. On a staff screen the same refusal says who may.
 */
function withStaffWording<Output>(result: Result<Output>): Result<Output> {
  if (!result.ok && result.error.code === 'not_allowed')
    return err(staffOnly(copy.blockerControlsStaffOnly));
  return result;
}

/**
 * "Take down" on a blocker's own page: Volta staff remove any blocker, open or closed, from
 * everywhere (I5; B18).
 *
 * WHO: a person with the STAFF role. Never a coach, and never a founder: a founder takes down
 * their own open blocker from their own page (`blockers.takeDownBlockerAction`).
 *
 * Rules:
 * - The role is checked here first, for a plain answer. The database checks it again and is the
 *   real guard (`network.take_down_blocker`): it refuses a coach whatever reached it.
 * - The removal itself is `blockers.takeDownBlocker`: the blocker's row goes, and with it its
 *   shared part, every reply and call offer with their words, the asks about it, its outcome and
 *   any shared answer. One row with no words stays in `network.blocker_removals`.
 * - It cannot be undone, which the page says in a warning before the press.
 * - Safe to press twice: a repeat finds nothing to remove and returns `removed: false`.
 *
 * Reasons: `staff_only` (code `not_allowed`): the caller is a coach or a founder;
 * `invalid_input`: the id is not one.
 *
 * Never: logs or returns anything of the blocker but its id (privacy rule 6).
 */
export async function takeDownStaffBlocker(
  ctx: PersonContext,
  input: TakeDownBlockerInput,
): Promise<Result<BlockerTakenDown>> {
  if (ctx.person.role !== 'staff') return err(staffOnly(copy.blockerControlsStaffOnly));
  return withStaffWording(await takeDownBlocker(ctx, input));
}

/**
 * "Mark as closed" on a blocker's own page: Volta staff give an open blocker one of the three
 * final statuses (I5).
 *
 * WHO: a person with the STAFF role. Never a coach.
 *
 * Rules:
 * - The close itself is `blockers.closeBlockerAsStaff`, which closes a blocker the one way a
 *   blocker closes. Staff say how it ended and nothing more: no "What helped?" line, nobody
 *   named as helper. The founder's pages then say "Closed by Volta's team", and so do this
 *   feature's (`BlockerOutcome.closedBy`).
 * - A name waiting to be asked about the blocker is dropped by the database when it closes
 *   (E14).
 * - It cannot be undone, which the page says in a warning before the press.
 * - Safe to press twice: the same status again returns `changed: false`.
 *
 * Reasons: `staff_only` (code `not_allowed`), `blocker_not_found` (code `not_found`),
 * `blocker_already_closed` (code `conflict`: it has another final status),
 * `blockers_closed_at_not_before_posted_at` (code `conflict`), `invalid_input`.
 */
export async function closeStaffBlocker(
  ctx: PersonContext,
  input: CloseBlockerAsStaffInput,
): Promise<Result<BlockerClosedByStaff>> {
  if (ctx.person.role !== 'staff') return err(staffOnly(copy.blockerControlsStaffOnly));
  return withStaffWording(await closeBlockerAsStaff(ctx, input));
}
