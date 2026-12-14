/**
 * The three no-login links of the weekly email, "Stop these emails", "Not this time" and "Did
 * you and … talk?": loading a Confirm page, and recording the answer when "Confirm" is pressed
 * (F8; spec 01 E-8, E-9; spec 07 A1.3 to A1.10; ASSUMPTIONS H2 to H4, I4).
 *
 * Holds `getEmailConfirmPage`, which changes nothing, and `confirmEmailLink`, which makes one
 * call into the feature that owns the answer. The signed code in the address is the only proof
 * of who is asking. The rules that hold for the whole digest service are at the top of
 * `./index.ts`.
 */

import 'server-only';

import type { AppContext } from '@/app-context/types';
import { findSharedBlockersForJob } from '@/features/board';
import { answerDidYouTalkFromLink, findDidYouTalkForLink } from '@/features/help';
import { answerAskFromLink, findAskForLink } from '@/features/matching';
import { listDigestPreferencesForJob, stopDigest } from '@/features/settings';
import { appError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { emailLinkErrorCopy } from '../copy';
import { readEmailLink } from '../links';
import type {
  EmailConfirmPageView,
  EmailLinkConfirmed,
  EmailLinkInput,
  EmailLinkPayload,
  EmailLinkProblem,
} from '../types';

import { ALL_PARTS_ON } from './shared';

function notUsable(problem: EmailLinkProblem): EmailConfirmPageView {
  return { kind: 'not_usable', problem };
}

/** "Stop these emails": `done` once the whole-email switch is off. Shows nothing of the person. */
async function stopLinkView(
  ctx: AppContext,
  payload: Extract<EmailLinkPayload, { action: 'stop' }>,
): Promise<EmailConfirmPageView> {
  const [preferences] = await listDigestPreferencesForJob(ctx, { personIds: [payload.personId] });
  const isDigestOn = preferences?.switches.isDigestOn ?? ALL_PARTS_ON.isDigestOn;
  return { kind: isDigestOn ? 'ready' : 'done', prompt: { action: 'stop' } };
}

/** "Not this time": the ask's state, and the shared headline the email already showed. */
async function notThisTimeLinkView(
  ctx: AppContext,
  payload: Extract<EmailLinkPayload, { action: 'not_this_time' }>,
): Promise<EmailConfirmPageView> {
  const ask = await findAskForLink(ctx, { askId: payload.askId, helperId: payload.personId });
  if (ask === null) return notUsable('invalid');
  if (ask.answer === 'can_help') return notUsable('already_helping');
  if (ask.answer === 'none' && !ask.canStillAnswer) return notUsable('closed');

  // Privacy rule 2: the shared row only, so an unnamed asker has no name to show here either.
  const [card] = await findSharedBlockersForJob(ctx, { blockerIds: [ask.blockerId] });
  if (card === undefined) return notUsable('invalid');
  return {
    kind: ask.answer === 'not_this_time' ? 'done' : 'ready',
    prompt: { action: 'not_this_time', headline: card.headline },
  };
}

/** "Did you and … talk?": the choice this link stands for, shown again above "Confirm" (H4). */
async function didYouTalkLinkView(
  ctx: AppContext,
  payload: Extract<EmailLinkPayload, { action: 'did_you_talk' }>,
): Promise<EmailConfirmPageView> {
  const question = await findDidYouTalkForLink(ctx, {
    offerId: payload.offerId,
    askerId: payload.personId,
  });
  if (question === null) return notUsable('invalid');

  const prompt = {
    action: 'did_you_talk',
    helperFirstName: question.helperFirstName,
    answer: payload.answer,
    currentAnswer: question.currentAnswer,
  } as const;
  if (question.currentAnswer === payload.answer) return { kind: 'done', prompt };
  if (!question.canStillAnswer) return notUsable('closed');
  return { kind: 'ready', prompt };
}

/** This feature's own two refusals. Every other refusal is a callee's, passed on unchanged. */
function emailLinkRefused(problem: 'invalid' | 'expired'): Result<never> {
  return problem === 'expired'
    ? err(appError('conflict', 'email_link_expired', emailLinkErrorCopy.expired))
    : err(appError('invalid_input', 'email_link_invalid', emailLinkErrorCopy.invalid));
}

/** Passes a callee's refusal on unchanged; otherwise names the action that was recorded. */
function confirmedAs(
  action: EmailLinkConfirmed['action'],
  result: Result<unknown>,
): Result<EmailLinkConfirmed> {
  return result.ok ? ok({ action }) : result;
}

/**
 * Loads a no-login Confirm page, `/email/[action]/[token]`. CHANGES NOTHING: opening a link
 * never counts as an answer (spec 01 E-8; spec 07 A1.7), so a mail scanner that opens every
 * link records nothing.
 *
 * WHO: anyone holding the link; nobody is signed in. The page calls it with the context from
 * `getRequestContext()`. The page applies the off switch before calling it, by the link's
 * action: for `not_this_time` and `did_you_talk` it shows the not-available notice when
 * `checkAccess('anyone', …)` refuses; for `stop` it does not look at the switch
 * (`'anyone_always'`: I4).
 *
 * It never fails for a reason a person causes, so it returns the view and not a `Result`: a link
 * that cannot be used is the view `not_usable`.
 *
 * Rules:
 * - The token is checked with `ctx.linkSigner.verify` at `ctx.clock.now()` against the
 *   `EmailLinkPayload` schema. Malformed, a bad signature, a payload of another purpose, or an
 *   `action` segment that is not the word inside the token: `invalid`. Past its expiry:
 *   `expired` (H3).
 * - `stop`: `done` when the person's whole-email switch is already off
 *   (`settings.listDigestPreferencesForJob`), else `ready`. Nothing about the person is shown.
 * - `not_this_time`: `matching.findAskForLink`. No such ask: `invalid`. Already "Not this time":
 *   `done`. Already "I can help": `already_helping`. The blocker has closed: `closed`. Otherwise
 *   `ready`, with the shared headline from `board.findSharedBlockersForJob`.
 * - `did_you_talk`: `help.findDidYouTalkForLink`. No such offer: `invalid`. The answer on record
 *   is this link's: `done`. The blocker has closed: `closed`. Otherwise `ready`, showing the
 *   choice again (H4).
 * - Spec 07 A1.10: the view holds only what the email already showed. It never signs anyone in
 *   and says nothing else about the person, the blocker or the OS.
 *
 * Writes nothing. Never logs the token.
 */
export async function getEmailConfirmPage(
  ctx: AppContext,
  input: EmailLinkInput,
): Promise<EmailConfirmPageView> {
  const reading = readEmailLink(ctx, input);
  if (!reading.ok) return notUsable(reading.problem);

  const { payload } = reading;
  switch (payload.action) {
    case 'stop':
      return stopLinkView(ctx, payload);
    case 'not_this_time':
      return notThisTimeLinkView(ctx, payload);
    case 'did_you_talk':
      return didYouTalkLinkView(ctx, payload);
  }
}

/**
 * Records the answer a no-login link stands for: what pressing "Confirm" does (spec 01 E-8, E-9;
 * spec 07 A1.3, A1.6, A1.9).
 *
 * WHO: anyone holding the link; nobody is signed in. Called by this feature's own two Server
 * Actions behind the Confirm button, and by the route handler
 * `POST /email/stop/[token]/one-click` for a mail app's own Unsubscribe button (spec 07 D2).
 * The two actions differ only in whether the off switch applies (I4):
 * - "Stop these emails": `action({ allow: 'anyone_always', … })`, whose input schema accepts
 *   `action: 'stop'` and nothing else, so no other answer can come in by this door;
 * - "Not this time" and "Did you and … talk?": `action({ allow: 'anyone', … })`, whose input
 *   schema accepts those two actions only.
 * Both are wrapped in ONE exported function a plain `<form>` can call, which picks the action by
 * the form's `action` field, so the page works with no script (spec 07 A1.8).
 *
 * Rules:
 * - The token and the `action` segment are checked exactly as in `getEmailConfirmPage`. The
 *   token is the only proof of who is asking, so nothing but its payload decides what happens.
 * - ONE call into the feature that owns the answer:
 *   `stop` to `settings.stopDigest(ctx, { personId })`;
 *   `not_this_time` to `matching.answerAskFromLink(ctx, { askId, helperId: personId })`;
 *   `did_you_talk` to `help.answerDidYouTalkFromLink(ctx, { offerId, askerId: personId,
 *   answer })`.
 *   Their refusals are passed on unchanged.
 * - Spec 07 A1.9: a repeated Confirm changes nothing and is not an error.
 * - Spec 07 A1.10: it never creates a session and returns nothing about the person.
 * - This function does not look at the off switch. The entry point does (I4): while the switch
 *   is set, `action()` refuses "Not this time" and "Did you and … talk?" with `network_off`,
 *   and lets "Stop these emails" through; the one-click route handler never looks at it. The
 *   stop link is a promise printed in an email already delivered (spec 07 A3.10, D3; H6).
 *
 * Reasons: `email_link_invalid` (code `invalid_input`), `email_link_expired` (code `conflict`);
 * from the callees `ask_not_found` and `call_offer_not_found` (`not_found`), `ask_closed`,
 * `ask_already_answered`, `did_you_talk_closed` and `booking_tap_needed` (`conflict`).
 *
 * Writes nothing itself. Never logs the token.
 */
export async function confirmEmailLink(
  ctx: AppContext,
  input: EmailLinkInput,
): Promise<Result<EmailLinkConfirmed>> {
  const reading = readEmailLink(ctx, input);
  if (!reading.ok) return emailLinkRefused(reading.problem);

  const { payload } = reading;
  switch (payload.action) {
    case 'stop':
      return confirmedAs('stop', await stopDigest(ctx, { personId: payload.personId }));
    case 'not_this_time':
      return confirmedAs(
        'not_this_time',
        await answerAskFromLink(ctx, { askId: payload.askId, helperId: payload.personId }),
      );
    case 'did_you_talk':
      return confirmedAs(
        'did_you_talk',
        await answerDidYouTalkFromLink(ctx, {
          offerId: payload.offerId,
          askerId: payload.personId,
          answer: payload.answer,
        }),
      );
  }
}
