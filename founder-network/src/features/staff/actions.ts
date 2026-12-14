'use server';

/**
 * The staff feature's Server Actions: a change to the pilot list; adding a waiting topic to the
 * main list, renaming it and merging it (F14; spec 08 H5, H6; ASSUMPTIONS I3, D5, D6; Laura 20
 * Nov, L5; Laura's main list, 30 Nov); and, on a blocker's own page, closing the blocker and
 * taking it down (I5; Preksha, 11 Dec), and naming a founder to ask about it or clearing that
 * name (E14).
 *
 * Each is one `action()` call (`src/app-context/action.ts`): the helper resolves the signed-in
 * person again, checks the off switch and that they are Volta staff or a coach, validates the
 * argument, and only then runs the handler. The handler calls one service function, which lets
 * staff through and refuses a coach (`staff_only`); the database refuses a coach and a founder
 * too, whatever reached it (the row rules on `network.pilot_list`; the role check inside
 * `network.list_topic`, `network.rename_topic`, `network.merge_topic`,
 * `network.take_down_blocker` and `network.close_blocker_as_staff`; the row rules and the
 * insert check on `network.staff_ask_requests`).
 *
 * Only actions are exported from this file: everything exported here is a public endpoint.
 */

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { action } from '@/app-context/action';

import {
  clearNamedFounderForBlockerInputSchema,
  closeStaffBlockerInputSchema,
  listAddedTopicRequestSchema,
  mergeAddedTopicRequestSchema,
  nameFounderForBlockerInputSchema,
  renameAddedTopicRequestSchema,
  setPilotMembershipInputSchema,
  takeDownStaffBlockerInputSchema,
} from './schemas';
import {
  clearNamedFounderForBlocker,
  closeStaffBlocker,
  listAddedTopic,
  mergeAddedTopic,
  nameFounderForBlocker,
  renameAddedTopic,
  setPilotMembership,
  takeDownStaffBlocker,
} from './service';
import { STAFF_DASHBOARD_PATH, staffBlockerPath } from './staff-addresses';

/**
 * "Remove" and "Put on the list" on the dashboard's pilot list (I3). One tap, no confirm: the
 * opposite button undoes it, and nothing a founder posted is deleted.
 *
 * After the save the dashboard is rendered again, so the list shows the change. Safe to press
 * twice: a repeat comes back with `changed: false`.
 */
export const setPilotMembershipAction = action(
  {
    allow: 'staff_or_coach',
    input: setPilotMembershipInputSchema,
    name: 'staff.set_pilot_membership',
  },
  async (ctx, input) => {
    const result = await setPilotMembership(ctx, input);
    if (result.ok) revalidatePath(STAFF_DASHBOARD_PATH);
    return result;
  },
);

/**
 * "Add to the list" in the dashboard's "New topics" and "Subtopic pile" sections (30 Nov). One
 * tap, as every save is: nothing under the topic moves, and it only joins the main list.
 *
 * After the save the dashboard is rendered again, where the topic has left its section. Safe to
 * press twice: a repeat comes back with `wasListed: false` and nothing is logged.
 */
export const listAddedTopicAction = action(
  {
    allow: 'staff_or_coach',
    input: listAddedTopicRequestSchema,
    name: 'staff.list_added_topic',
  },
  async (ctx, input) => {
    const result = await listAddedTopic(ctx, input);
    if (result.ok) revalidatePath(STAFF_DASHBOARD_PATH);
    return result;
  },
);

/**
 * "Rename" in the dashboard's "New topics" and "Subtopic pile" sections (D6; L5). The argument
 * is checked for its shape here and for its rules by the service, so a name left empty comes
 * back with the service's own message.
 *
 * After the save the dashboard is rendered again. Safe to press twice: a repeat comes back with
 * `changed: false` and nothing is logged.
 */
export const renameAddedTopicAction = action(
  {
    allow: 'staff_or_coach',
    input: renameAddedTopicRequestSchema,
    name: 'staff.rename_added_topic',
  },
  async (ctx, input) => {
    const result = await renameAddedTopic(ctx, input);
    if (result.ok) revalidatePath(STAFF_DASHBOARD_PATH);
    return result;
  },
);

/**
 * "Merge" in the dashboard's "New topics" and "Subtopic pile" sections (D5, D6; L5). One tap,
 * as every save is; the form names both topics and says how many blockers will move.
 *
 * After the save the dashboard is rendered again, where the merged topic has left its section.
 * Safe to press twice: a repeat comes back with `wasMerged: false` and moves nothing.
 */
export const mergeAddedTopicAction = action(
  {
    allow: 'staff_or_coach',
    input: mergeAddedTopicRequestSchema,
    name: 'staff.merge_added_topic',
  },
  async (ctx, input) => {
    const result = await mergeAddedTopic(ctx, input);
    if (result.ok) revalidatePath(STAFF_DASHBOARD_PATH);
    return result;
  },
);

/**
 * "Close blocker" in the warning that "Mark as closed" opens on a blocker's own page (I5): Volta
 * staff give an open blocker one of the three final statuses. The press in the warning is the
 * second one on purpose: a final status cannot be undone.
 *
 * After the save the blocker's page and the dashboard are rendered again: the page then shows
 * how the blocker ended, "Closed by Volta's team", and no longer offers to close it. Safe to
 * press twice: the same status again comes back with `changed: false`. A refusal (a coach, a
 * blocker that already has another final status) comes back as a value and the warning stays
 * open with the message.
 */
export const closeStaffBlockerAction = action(
  {
    allow: 'staff_or_coach',
    input: closeStaffBlockerInputSchema,
    name: 'staff.close_blocker',
  },
  async (ctx, input) => {
    const result = await closeStaffBlocker(ctx, input);
    if (result.ok) {
      revalidatePath(staffBlockerPath(input.blockerId));
      revalidatePath(STAFF_DASHBOARD_PATH);
    }
    return result;
  },
);

/**
 * "Take down" in the warning the same button opens on a blocker's own page (I5; B18): Volta
 * staff remove a blocker, open or closed, from everywhere.
 *
 * On success it redirects once to the dashboard: the blocker's page no longer exists. The two
 * pages that showed the blocker are marked as changed first, so "Back" does not bring it up
 * again.
 *
 * Safe to press twice: a second press finds nothing to remove (`removed: false`), which is the
 * same end, so it redirects too. A refusal (a coach) comes back as a value and the warning stays
 * open with the message.
 */
export const takeDownStaffBlockerAction = action(
  {
    allow: 'staff_or_coach',
    input: takeDownStaffBlockerInputSchema,
    name: 'staff.take_down_blocker',
  },
  async (ctx, input) => {
    const result = await takeDownStaffBlocker(ctx, input);
    if (result.ok) {
      revalidatePath(STAFF_DASHBOARD_PATH);
      revalidatePath(staffBlockerPath(input.blockerId));
      redirect(STAFF_DASHBOARD_PATH);
    }
    return result;
  },
);

/**
 * "Ask in the next weekly email" under "Who to ask next" on a blocker's own page (E14): Volta
 * staff name one founder to ask about the blocker. One tap: it can be cleared or replaced until
 * the weekly email goes out, so no warning comes first.
 *
 * After the save the blocker's page is rendered again and shows the name as waiting. Safe to
 * press twice: the same founder again comes back with `changed: false`. A refusal (a coach, a
 * founder who cannot be named, a blocker that closed meanwhile) comes back as a value with a
 * plain message that names nobody.
 */
export const nameFounderForBlockerAction = action(
  {
    allow: 'staff_or_coach',
    input: nameFounderForBlockerInputSchema,
    name: 'staff.name_founder_to_ask',
  },
  async (ctx, input) => {
    const result = await nameFounderForBlocker(ctx, input);
    if (result.ok) revalidatePath(staffBlockerPath(input.blockerId));
    return result;
  },
);

/**
 * "Clear" beside the waiting name under "Who to ask next" (E14): the name is taken off and the
 * automatic match is on again for the blocker. One tap: naming the founder again undoes it.
 *
 * After the save the blocker's page is rendered again. Safe to press twice: with no name waiting
 * it comes back with `cleared: false`.
 */
export const clearNamedFounderForBlockerAction = action(
  {
    allow: 'staff_or_coach',
    input: clearNamedFounderForBlockerInputSchema,
    name: 'staff.clear_named_founder',
  },
  async (ctx, input) => {
    const result = await clearNamedFounderForBlocker(ctx, input);
    if (result.ok) revalidatePath(staffBlockerPath(input.blockerId));
    return result;
  },
);
