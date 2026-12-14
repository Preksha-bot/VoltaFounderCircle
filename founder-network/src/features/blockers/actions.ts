'use server';

/**
 * The blockers feature's Server Actions: the preview, the two final saves, a status at any
 * time and taking a blocker down (F1, F3, F11; spec 08 A3 (X6): S4, S6, S8, S9, S11, S12; spec
 * 01 B-1, B-2, B-4; ASSUMPTIONS B2 as Laura confirmed it on 20 Nov, L1: "Next" opens the cards,
 * "Submit" is last; B18: "Take down" removes the blocker).
 *
 * Each is one `action()` call (`src/app-context/action.ts`). A Server Action can be reached by
 * a direct POST whatever the page showed, so on every call the helper resolves the signed-in
 * person again, checks the off switch and that they are a founder with the network, and
 * validates the argument with its schema. Only then does the handler run: one service function,
 * and after a successful save the one redirect or the one page to render again.
 *
 * Nothing a person can cause makes an action throw. A refused request comes back as
 * `{ ok: false, error }`, so the open page keeps the cards and the choices and can show the
 * message (spec 08 S8).
 *
 * Only actions are exported from this file: everything exported here is a public endpoint.
 */

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { action } from '@/app-context/action';

import {
  DASHBOARD_PATH,
  HELP_TAB_ADDRESS,
  MONTHLY_UPDATE_PATH,
  myBlockerAddress,
  NETWORK_PATH,
  PAST_BLOCKERS_PATH,
} from './addresses';
import {
  postBlockerInputSchema,
  previewBlockersInputSchema,
  statusTapInputSchema,
  submitUpdateInputSchema,
  takeDownBlockerInputSchema,
} from './schemas';
import {
  postBlocker,
  previewBlockers,
  setBlockerStatus,
  submitUpdateWithBlockers,
  takeDownBlocker,
} from './service';
import { isFinalStatus } from './words';

/**
 * Marks as changed the three pages that list the company's open blockers: the network page, the
 * dashboard and the monthly form (which shows them under "Still open from before"). Called after
 * every save that adds, closes or removes a blocker, so none of them is shown as it was before
 * the save, by "Back" or by a later visit.
 *
 * Each save names its pages itself. Next.js today also refreshes the pages a browser has already
 * visited after any Server Function, but its documentation calls that temporary, so nothing here
 * relies on it.
 */
function markBlockerListsAsChanged(): void {
  revalidatePath(NETWORK_PATH);
  revalidatePath(DASHBOARD_PATH);
  revalidatePath(MONTHLY_UPDATE_PATH);
}

/**
 * The two refusals of the monthly update's save that mean the open form lists a blocker which is
 * no longer open: a co-founder gave it a final status (`blocker_already_closed`) or took it down
 * (`blocker_not_found`) after the form was opened.
 */
const FORM_IS_STALE_REASONS: ReadonlySet<string> = new Set([
  'blocker_already_closed',
  'blocker_not_found',
]);

/**
 * "Next", the form's button when there is a new blocker, on the monthly form and on the
 * add-a-blocker page alike (B2; Laura 20 Nov, L1): turns the typed boxes into preview cards. It
 * SAVES NOTHING (spec 08 S4; privacy rule 5), so no page is rendered again and nothing
 * redirects: the cards go back to the open page and live there.
 */
export const previewBlockersAction = action(
  { allow: 'founder_with_network', input: previewBlockersInputSchema, name: 'blockers.preview' },
  (ctx, input) => previewBlockers(ctx, input),
);

/**
 * The monthly update's ONE final save (spec 08 S6): the status taps, the new blockers and the
 * update together, or nothing at all. It is what "Submit" calls: the last button under the
 * cards, or the form's own button when there is no new blocker (B2; Laura 20 Nov, L1).
 *
 * On success it redirects once to the network page with "How can I help?" open (spec 01 P-8;
 * spec 03 R30, R31, R34; spec 08 S12). Before the redirect the form and the dashboard are marked
 * as changed: the browser keeps the pages it has shown for "Back" and "Forward", and without
 * this "Back" would show the form open again and the dashboard without the update, although
 * both are saved (Next.js glossary, "Client Cache": `revalidatePath` is what clears it).
 *
 * The one exception: when a co-founder's update for the month was already in, the blockers and
 * status taps were saved but this founder's answers were not. The result is then returned, so
 * the open page can say so before offering the same link. Nothing is marked as changed in that
 * case, on purpose: Next.js renders the open page again whenever an action that does not
 * redirect marks ANY page, and the form's page would then show the co-founder's update in place
 * of the message.
 *
 * A save refused because a blocker on the form is no longer open (a co-founder closed it or took
 * it down meanwhile) marks the form's page as changed and returns the refusal. Next.js then
 * renders the open page again: the blocker leaves the form, and with it the status the founder
 * had picked for it, which no button on the form could take back. Everything typed stays, since
 * it is the state of components that stay mounted, and the next press of Submit goes through.
 *
 * Safe to press twice (spec 08 S9).
 */
export const submitUpdateWithBlockersAction = action(
  {
    allow: 'founder_with_network',
    input: submitUpdateInputSchema,
    name: 'blockers.submit_update',
  },
  async (ctx, input) => {
    const result = await submitUpdateWithBlockers(ctx, input);
    if (result.ok && result.value.updateWasRecorded) {
      revalidatePath(MONTHLY_UPDATE_PATH);
      revalidatePath(DASHBOARD_PATH);
      redirect(HELP_TAB_ADDRESS);
    }
    if (!result.ok && FORM_IS_STALE_REASONS.has(result.error.reason)) {
      revalidatePath(MONTHLY_UPDATE_PATH);
    }
    return result;
  },
);

/**
 * "Submit" under the cards of the add-a-blocker page, its last button (B2): every finished
 * card, all or nothing (spec 01 B-1; spec 02 A5.5). On success it redirects once to the network
 * page, where the new blocker's card now sits at the top. The pages that list the company's open
 * blockers (the network page, the dashboard and the monthly form) are marked as changed first,
 * so none of them is shown as it was before the save. Safe to press twice.
 */
export const postBlockerAction = action(
  { allow: 'founder_with_network', input: postBlockerInputSchema, name: 'blockers.post' },
  async (ctx, input) => {
    const result = await postBlocker(ctx, input);
    if (result.ok) {
      markBlockerListsAsChanged();
      redirect(NETWORK_PATH);
    }
    return result;
  },
);

/**
 * A status button on the blocker's own page, then for a final status the feedback card's "Save"
 * (spec 01 B-2). One tap for "Still stuck"; no confirm anywhere.
 *
 * After the save the blocker's page is rendered again: a blocker given a final status then shows
 * how it ended, with no status buttons and no replies (B13). The pages that list the company's
 * open blockers are marked as changed too, and after a final status the Past blockers list,
 * which the blocker has just joined. Safe to press twice.
 */
export const setBlockerStatusAction = action(
  { allow: 'founder_with_network', input: statusTapInputSchema, name: 'blockers.set_status' },
  async (ctx, input) => {
    const result = await setBlockerStatus(ctx, input);
    if (result.ok) {
      revalidatePath(myBlockerAddress(input.blockerId));
      markBlockerListsAsChanged();
      if (isFinalStatus(input.status)) revalidatePath(PAST_BLOCKERS_PATH);
    }
    return result;
  },
);

/**
 * "Take down" on the founder's own open blocker, pressed a second time in the warning the page
 * shows first (B18, which replaces B11): the blocker is removed from everywhere.
 *
 * On success it redirects once to the network page, where the blocker is no longer listed. The
 * pages that showed it are marked as changed first, so "Back" does not bring it up again: the
 * network page, the dashboard, the monthly form and the blocker's own page.
 *
 * Safe to press twice: a second press finds nothing to remove (`removed: false`), which is the
 * same end for the founder, so it redirects too. A refusal comes back as a value and the page
 * keeps the warning open with the message.
 */
export const takeDownBlockerAction = action(
  {
    allow: 'founder_with_network',
    input: takeDownBlockerInputSchema,
    name: 'blockers.take_down',
  },
  async (ctx, input) => {
    const result = await takeDownBlocker(ctx, input);
    if (result.ok) {
      markBlockerListsAsChanged();
      revalidatePath(myBlockerAddress(input.blockerId));
      redirect(NETWORK_PATH);
    }
    return result;
  },
);
