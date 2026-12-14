/**
 * STAND-IN. The use cases of the stand-in Founder OS: its menu, its sign-in (ASSUMPTIONS J1),
 * and its monthly form's own state and Save (J3). The real Founder OS has all of these already;
 * this file goes when the stand-in goes.
 *
 * What it shows of the Founders Circle it gets from a feature's public surface and decides
 * nothing about: whether the "Founders Circle" menu row exists is the board feature's answer
 * (`getNetworkMenuItem`, connection C4), and which month an update is for is the matching
 * feature's (`atlanticMonthOf`; CONTRACTS, position 10).
 */

import 'server-only';

import { checkAccess } from '@/app-context/access';
import { loadCurrentPerson } from '@/app-context/current-person';
import { asPerson, asService } from '@/app-context/database';
import { safeReturnTo, SIGN_IN_PATH } from '@/app-context/return-to';
import type { AppContext, PersonContext } from '@/app-context/types';
import { listPeopleForSignIn } from '@/connections/os/os-data';
import type { StandinSession } from '@/connections/os/standin-session';
import { getNetworkMenuItem } from '@/features/board';
import { atlanticMonthOf } from '@/features/matching';
import { appError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';
import { ensureSeeded } from '@/prototype/seed';

import { monthlyUpdateCopy, shellCopy, signInCopy } from './copy';
import { buildShellMenu } from './menu';
import {
  insertSubmittedUpdate,
  selectSubmittedUpdate,
  selectUpdateDraft,
  upsertUpdateDraft,
} from './repository';
import { EMPTY_UPDATE_ANSWERS, storedUpdateAnswersSchema } from './schemas';
import { groupSignInChoices } from './sign-in-groups';
import type {
  MonthlyUpdateState,
  OwnUpdateSubmitted,
  SaveUpdateDraftInput,
  ShellRedirect,
  ShellView,
  SignInInput,
  SignInPageView,
  SubmitOwnUpdateInput,
  UpdateAnswers,
  UpdateDraftSaved,
} from './types';

// ---------------------------------------------------------------------------------------------
// The shell
// ---------------------------------------------------------------------------------------------

/** What the foot of the menu says under the person's name. */
function accountLineOf(person: PersonContext['person']): string {
  if (person.role === 'staff') return shellCopy.voltaStaff;
  if (person.role === 'coach') return shellCopy.voltaCoach;
  return person.companyName ?? '';
}

/**
 * Loads what the shell shows around every page for the signed-in person: who they are, and the
 * menu (spec 09 Part B; connection C4).
 *
 * Rules:
 * - C4; I3; spec 08 H6: the "Founders Circle" row is there exactly when
 *   `board.getNetworkMenuItem(ctx)` is not null. The shell does not decide it.
 * - C7; I1; spec 08 H7: "Staff dashboard" is there when `checkAccess('staff_or_coach', …)`
 *   allows, so the off switch hides it too.
 * Hiding a row is a courtesy: the pages and the row rules refuse by themselves.
 */
export async function getShellView(ctx: PersonContext): Promise<ShellView> {
  const networkItem = await getNetworkMenuItem(ctx);
  const canOpenStaffDashboard =
    checkAccess('staff_or_coach', ctx.config.isNetworkEnabled, ctx.person) === null;
  const { person } = ctx;
  return {
    fullName: person.fullName,
    accountLine: accountLineOf(person),
    topBarAccount:
      person.role === 'founder'
        ? (person.companyName ?? person.fullName)
        : shellCopy.voltaAccount(person.fullName),
    menu: buildShellMenu({ role: person.role, networkItem, canOpenStaffDashboard }),
  };
}

// ---------------------------------------------------------------------------------------------
// Sign-in and sign-out (J1)
// ---------------------------------------------------------------------------------------------

/**
 * Loads the sign-in page's list of made-up people (J1, J2).
 *
 * It first makes sure the prototype has its made-up data (`ensureSeeded`), so the very first
 * visit to a fresh database shows people to pick. Nobody is signed in here, so the list is read
 * as the service; it carries names, companies and roles, and no email address.
 */
export async function getSignInPage(ctx: AppContext): Promise<SignInPageView> {
  await ensureSeeded(ctx);
  return groupSignInChoices(await asService(ctx, listPeopleForSignIn));
}

/**
 * Signs the browser in as a made-up person and says where to go next (J1).
 *
 * Rules:
 * - Only a person the stand-in OS knows can be picked. Reason `person_not_found`.
 * - Spec 07 A1.5; H7: after sign-in the person lands on the page the link named. `returnTo`
 *   comes from the address, so it is only ever used through `safeReturnTo`: anything that is
 *   not a path on this site becomes `/dashboard`.
 *
 * @param session the stand-in session (`getPrototypeStandins().session`). It sets a cookie, so
 *   this can only run inside a Server Action.
 */
export async function signInAsMadeUpPerson(
  ctx: AppContext,
  session: Pick<StandinSession, 'signInAs'>,
  input: SignInInput,
): Promise<Result<ShellRedirect>> {
  const person = await loadCurrentPerson(ctx, input.personId);
  if (person === null) {
    return err(appError('not_found', 'person_not_found', signInCopy.personNotFound));
  }
  await session.signInAs(person.personId);
  return ok({ redirectTo: safeReturnTo(input.returnTo) });
}

/**
 * Signs the browser out of the stand-in session and sends it to the sign-in page (J1).
 *
 * @param session the stand-in session. It clears a cookie, so this can only run inside a
 *   Server Action.
 */
export async function signOutOfStandin(
  session: Pick<StandinSession, 'signOut'>,
): Promise<Result<ShellRedirect>> {
  await session.signOut();
  return ok({ redirectTo: SIGN_IN_PATH });
}

// ---------------------------------------------------------------------------------------------
// The monthly form (C3 host; J3)
// ---------------------------------------------------------------------------------------------

/**
 * Loads this month's update for the signed-in person's company (J3: one update per company per
 * month).
 *
 * Rules:
 * - CONTRACTS, position 10: the month is the current month in Atlantic time
 *   (`matching.atlanticMonthOf(ctx.clock.now())`), the same month the blocker section is given.
 * - Once the update is in, by this founder or a co-founder, the state is `submitted` and the
 *   draft is ignored (`docs/database.md`, section 11).
 * - Otherwise `open`, with what the form's Save last kept, or empty answers.
 * - Staff and coaches have no company: `not_a_founder`.
 *
 * Reads as the person, so the stand-in OS's row rules apply: another company's update or draft
 * can never come back.
 */
export async function getMonthlyUpdateState(ctx: PersonContext): Promise<MonthlyUpdateState> {
  const { companyId, companyName, personId, role } = ctx.person;
  if (role !== 'founder' || companyId === null) return { kind: 'not_a_founder' };
  const month = atlanticMonthOf(ctx.clock.now());

  return asPerson(ctx, async (sql): Promise<MonthlyUpdateState> => {
    const submitted = await selectSubmittedUpdate(sql, companyId, month);
    if (submitted !== null) {
      return {
        kind: 'submitted',
        month,
        answers: storedUpdateAnswersSchema.parse(submitted.answers),
        submittedAt: submitted.submittedAt,
        submittedByName: submitted.submittedByName,
        wasSubmittedByMe: submitted.submittedBy === personId,
        canOpenNetwork:
          checkAccess('founder_with_network', ctx.config.isNetworkEnabled, ctx.person) === null,
      };
    }
    const draft = await selectUpdateDraft(sql, companyId, month);
    return {
      kind: 'open',
      month,
      companyName: companyName ?? '',
      draft: draft === null ? EMPTY_UPDATE_ANSWERS : storedUpdateAnswersSchema.parse(draft.answers),
      draftSavedAt: draft?.savedAt ?? null,
    };
  });
}

/**
 * The monthly form's "Save": keeps the form's OWN answers for this month, and nothing else (J3).
 *
 * Rules:
 * - Privacy rule 5; spec 08 S1, S2: nothing of the blocker section is kept. Only the
 *   questions this form owns are written, whatever was sent; the table refuses a `network-`
 *   field as well.
 * - J3: one draft per company per month, so a second Save (by either co-founder) replaces the
 *   first. `saved_at` comes from `ctx.clock`.
 * - Only a founder has an update to save. Reason `founders_only`.
 * - Not in the drafts: once the month's update is submitted there is nothing left to save.
 *   Reason `update_already_submitted`.
 *
 * Saves as the person: the stand-in OS's row rules let a founder write their own company's
 * draft only.
 */
export async function saveUpdateDraft(
  ctx: PersonContext,
  input: SaveUpdateDraftInput,
): Promise<Result<UpdateDraftSaved>> {
  const { companyId, personId, role } = ctx.person;
  if (role !== 'founder' || companyId === null) {
    return err(appError('not_allowed', 'founders_only', monthlyUpdateCopy.foundersOnly));
  }
  const month = atlanticMonthOf(ctx.clock.now());
  const savedAt = ctx.clock.now();
  const answers = ownAnswers(input.answers);

  return asPerson(ctx, async (sql): Promise<Result<UpdateDraftSaved>> => {
    const submitted = await selectSubmittedUpdate(sql, companyId, month);
    if (submitted !== null) {
      return err(
        appError('conflict', 'update_already_submitted', monthlyUpdateCopy.alreadySubmitted),
      );
    }
    await upsertUpdateDraft(sql, { companyId, month, answers, savedAt, savedBy: personId });
    return ok({ month, savedAt });
  });
}

/** The form's own answers, named one by one so a field it does not own cannot ride along. */
function ownAnswers(answers: UpdateAnswers): UpdateAnswers {
  return {
    mrr_cad: answers.mrr_cad,
    paying_customers: answers.paying_customers,
    traction: answers.traction,
    biggest_blocker: answers.biggest_blocker,
    volta_help: answers.volta_help,
    coaching_interest: answers.coaching_interest,
  };
}

/**
 * The monthly form's own "Submit", for a founder the Founders Circle is not on for (the off
 * switch, or a founder off the pilot list: I3). It stands for the Founder OS's own Submit: with
 * the network on, the blocker section's last Submit records the update instead, with the blockers
 * in the same save (`blockers.submitUpdateWithBlockers`; spec 08 S6).
 *
 * Rules:
 * - Only a founder has an update to submit. Reason `founders_only`.
 * - J3: one update per company per month. A second Submit for the month keeps the first, so
 *   pressing twice is harmless (spec 08 S9); `wasMine` is false when a co-founder's update was
 *   already in, and these answers were then not saved.
 * - CONTRACTS, position 10: the month is the current month in Atlantic time, from `ctx.clock`.
 *
 * Saves as the person: the stand-in OS's row rules let a founder submit for their own company
 * only.
 */
export async function submitUpdateWithoutNetwork(
  ctx: PersonContext,
  input: SubmitOwnUpdateInput,
): Promise<Result<OwnUpdateSubmitted>> {
  const { companyId, personId, role } = ctx.person;
  if (role !== 'founder' || companyId === null) {
    return err(appError('not_allowed', 'founders_only', monthlyUpdateCopy.foundersOnly));
  }
  const month = atlanticMonthOf(ctx.clock.now());
  const submittedAt = ctx.clock.now();
  const answers = ownAnswers(input.answers);

  return asPerson(ctx, async (sql): Promise<Result<OwnUpdateSubmitted>> => {
    await insertSubmittedUpdate(sql, {
      companyId,
      month,
      answers,
      submittedAt,
      submittedBy: personId,
    });
    const onRecord = await selectSubmittedUpdate(sql, companyId, month);
    return ok({ month, wasMine: onRecord?.submittedBy === personId });
  });
}
