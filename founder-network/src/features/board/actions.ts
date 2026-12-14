'use server';

/**
 * The board's Server Actions: its three writes, two on `network.been_there` (F12; ASSUMPTIONS F3;
 * spec 03 R2 iv, R4, R26) and "This helped" on `network.answer_helpful_marks` (Preksha, 30 Nov;
 * ASSUMPTIONS F7).
 *
 * Each is one `action()` call (`src/app-context/action.ts`): the helper resolves the signed-in
 * person again, checks the off switch and that they are a founder with the network, validates
 * the argument, and only then runs the handler. The handler calls one service function and,
 * after a save, tells Next.js which open page now shows something else.
 *
 * Only actions are exported from this file: everything exported here is a public endpoint.
 */

import { revalidatePath } from 'next/cache';

import { action } from '@/app-context/action';

import { NETWORK_PATH, SETTINGS_PATH } from './network-addresses';
import {
  markAnswerHelpfulInputSchema,
  removeBeenThereInputSchema,
  tapBeenThereInputSchema,
} from './schemas';
import { markAnswerHelpful, removeBeenThere, tapBeenThere } from './service';

/**
 * "I've been through this" on a board card (spec 03 R26). One tap, no confirm.
 *
 * After the save the network page is rendered again, so the card sits in the "You've been
 * there" group and the tab's number has gone up (F2, F3). Safe to press twice.
 */
export const tapBeenThereAction = action(
  { allow: 'founder_with_network', input: tapBeenThereInputSchema, name: 'board.tap_been_there' },
  async (ctx, input) => {
    const result = await tapBeenThere(ctx, input);
    if (result.ok) revalidatePath(NETWORK_PATH);
    return result;
  },
);

/**
 * Takes one topic off the founder's own been-there list, from Settings (spec 03 R4; F3: how an
 * "I've been through this" tap is undone). One tap, no confirm.
 *
 * After the save the Settings page is rendered again without the topic. Safe to press twice.
 */
export const removeBeenThereAction = action(
  {
    allow: 'founder_with_network',
    input: removeBeenThereInputSchema,
    name: 'board.remove_been_there',
  },
  async (ctx, input) => {
    const result = await removeBeenThere(ctx, input);
    if (result.ok) revalidatePath(SETTINGS_PATH);
    return result;
  },
);

/**
 * "This helped" on an answer in Find help (F7). One tap, no confirm. The argument is the state
 * the founder wants (`isHelpful`), not "toggle", so a second press or a retried request is safe.
 *
 * Nothing is rendered again: the button already shows the new state and takes the count the
 * save returns, and rendering Find help again would start the founder's search afresh while
 * they may still be typing it (30 Nov: the search runs in the browser).
 */
export const markAnswerHelpfulAction = action(
  {
    allow: 'founder_with_network',
    input: markAnswerHelpfulInputSchema,
    name: 'board.mark_answer_helpful',
  },
  (ctx, input) => markAnswerHelpful(ctx, input),
);
