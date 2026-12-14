'use server';

/**
 * The help feature's Server Actions: its six writes a person makes by pressing a button (F9, F10).
 *
 * Each is one `action()` call (`src/app-context/action.ts`): the helper resolves the signed-in
 * person again, checks the off switch and that they are a founder with the network, validates
 * the argument, and only then runs the handler (spec 08 S11). The handler calls one service
 * function and, after a save, tells Next.js which pages now show something else.
 *
 * A reply's words arrive in the request body, never in an address (spec 08 P11, D1 step 1), and
 * nothing here logs or returns them.
 *
 * Only actions are exported from this file: everything exported here is a public endpoint.
 */

import { revalidatePath } from 'next/cache';

import { action } from '@/app-context/action';

import { DASHBOARD_PATH, helpPageAddress, OWN_BLOCKER_PAGE_ROUTE } from './addresses';
import {
  answerDidYouTalkInputSchema,
  callOfferTapInputSchema,
  offerCallInputSchema,
  replyTapInputSchema,
  sendReplyInputSchema,
} from './schemas';
import {
  answerDidYouTalk,
  markReplyHelped,
  offerCall,
  recordBookingTap,
  sendReply,
  tapTalkMore,
} from './service';

/** The asker's own blocker page shows a tap's result: its taps, the hand-off, the question. */
function revalidateOwnBlockerPage(): void {
  revalidatePath(OWN_BLOCKER_PAGE_ROUTE, 'page');
}

/**
 * "Send reply" on the helper's page (spec 04 M1 to M10). Safe to press twice: the reply's id is
 * made in the page (spec 08 S9).
 *
 * After the save the helper's page is rendered again and shows their own reply in place of the
 * form (G1, G2).
 */
export const sendReplyAction = action(
  { allow: 'founder_with_network', input: sendReplyInputSchema, name: 'help.send_reply' },
  async (ctx, input) => {
    const result = await sendReply(ctx, input);
    if (result.ok) revalidatePath(helpPageAddress(input.blockerId));
    return result;
  },
);

/**
 * "Send offer" on the helper's page (spec 04 C1 to C7a). Safe to press twice: the offer's id is
 * made in the page (spec 08 S9).
 *
 * After the save the helper's page is rendered again and shows their own offer in place of the
 * form (G1).
 */
export const offerCallAction = action(
  { allow: 'founder_with_network', input: offerCallInputSchema, name: 'help.offer_call' },
  async (ctx, input) => {
    const result = await offerCall(ctx, input);
    if (result.ok) revalidatePath(helpPageAddress(input.blockerId));
    return result;
  },
);

/** "This helped" under a reply (spec 04 M14, M15). One tap, no confirm; the asker only (G15). */
export const markReplyHelpedAction = action(
  { allow: 'founder_with_network', input: replyTapInputSchema, name: 'help.mark_reply_helped' },
  async (ctx, input) => {
    const result = await markReplyHelped(ctx, input);
    if (result.ok) revalidateOwnBlockerPage();
    return result;
  },
);

/**
 * "Talk more" under a reply (spec 04 M16 to M20). One tap, no confirm; the asker only (G15).
 *
 * @returns how to reach the helper, for the hand-off panel (spec 07 A2), with only what the
 *   helper shared (11 Dec); null when nothing they shared can be used any more. A reply that
 *   shares nothing is refused (`reply_has_no_contact`) and the tap is not recorded.
 */
export const tapTalkMoreAction = action(
  { allow: 'founder_with_network', input: replyTapInputSchema, name: 'help.tap_talk_more' },
  async (ctx, input) => {
    const result = await tapTalkMore(ctx, input);
    if (result.ok) revalidateOwnBlockerPage();
    return result;
  },
);

/**
 * A booking tap on a call offer: "Book a time" or one of the offered times (spec 04 C10 to C13).
 * Never called for "None of these work" (G9). The asker only (G15).
 */
export const recordBookingTapAction = action(
  {
    allow: 'founder_with_network',
    input: callOfferTapInputSchema,
    name: 'help.record_booking_tap',
  },
  async (ctx, input) => {
    const result = await recordBookingTap(ctx, input);
    if (result.ok) {
      revalidateOwnBlockerPage();
      // The tap is what makes "Did you and … talk?" due on the dashboard card (G10).
      revalidatePath(DASHBOARD_PATH);
    }
    return result;
  },
);

/**
 * One of the four answers to "Did you and … talk?", given while signed in (spec 04 C23). One
 * tap, no confirm; the asker only (G15).
 */
export const answerDidYouTalkAction = action(
  {
    allow: 'founder_with_network',
    input: answerDidYouTalkInputSchema,
    name: 'help.answer_did_you_talk',
  },
  async (ctx, input) => {
    const result = await answerDidYouTalk(ctx, input);
    if (result.ok) {
      revalidateOwnBlockerPage();
      revalidatePath(DASHBOARD_PATH);
    }
    return result;
  },
);
