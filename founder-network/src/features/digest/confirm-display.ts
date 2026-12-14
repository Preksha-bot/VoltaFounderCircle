/**
 * What a no-login Confirm page puts on screen, worked out from its view (F8; spec 07 A1.6,
 * A1.10, table (b); ASSUMPTIONS H4; CONTRACTS, position 16).
 *
 * Pure: a view in, the title, the one line and "is there a button" out, so the three states of
 * the three links can be tested without rendering anything. The component only lays it out.
 *
 * Nothing here adds to what the email already showed (spec 07 A1.10): the title and the line are
 * built from the view alone, which holds the answer, a shared headline or a helper's first name
 * and nothing else.
 */

import { confirmPageCopy, DID_TALK_ANSWER_LABELS, type ConfirmPageWording } from './copy';
import { NETWORK_PAGE_PATH, SETTINGS_SECTION_PATH, STOP_ACTION } from './link-addresses';
import type { EmailConfirmPageView, EmailConfirmPrompt, EmailLinkProblem } from './types';

/** Everything a Confirm page shows. */
export interface ConfirmPageDisplay {
  /** The page's `<h1>`. */
  readonly title: string;
  /** The one line under it: the answer about to be saved, what was saved, or why nothing can be. */
  readonly line: string;
  /** True only while the link can still be answered: the page then has its one "Confirm". */
  readonly hasConfirmButton: boolean;
  /**
   * The page behind sign-in the link under the panel leads to. Not in the drafts: Settings for
   * "Stop these emails" (where the email is switched back on), the network page for an answer
   * (H4: changing an answer afterwards needs sign-in).
   */
  readonly signInReturnTo: string;
}

function returnToFor(action: string): string {
  return action === STOP_ACTION ? SETTINGS_SECTION_PATH : NETWORK_PAGE_PATH;
}

/**
 * Why a link cannot be used, in a title and one line. A "Stop these emails" link that is not
 * ours or has expired says where the email is stopped (Settings) and not where to "answer".
 */
function problemWording(problem: EmailLinkProblem, action: string): ConfirmPageWording {
  if (action === STOP_ACTION && (problem === 'invalid' || problem === 'expired')) {
    return confirmPageCopy.stopProblems[problem];
  }
  return confirmPageCopy.problems[problem];
}

/** H4: the choice is shown again above "Confirm"; a different earlier answer is named. */
function didYouTalkReadyLine(
  prompt: Extract<EmailConfirmPrompt, { action: 'did_you_talk' }>,
): string {
  const answerLabel = DID_TALK_ANSWER_LABELS[prompt.answer];
  return prompt.currentAnswer === null || prompt.currentAnswer === prompt.answer
    ? confirmPageCopy.didYouTalk.ready(answerLabel)
    : confirmPageCopy.didYouTalk.readyReplacing(
        answerLabel,
        DID_TALK_ANSWER_LABELS[prompt.currentAnswer],
      );
}

function promptWording(
  prompt: EmailConfirmPrompt,
  isDone: boolean,
): Pick<ConfirmPageDisplay, 'title' | 'line'> {
  switch (prompt.action) {
    case 'stop':
      return {
        title: confirmPageCopy.stop.title,
        line: isDone ? confirmPageCopy.stop.done : confirmPageCopy.stop.ready,
      };
    case 'not_this_time':
      return {
        title: confirmPageCopy.notThisTime.title,
        line: isDone
          ? confirmPageCopy.notThisTime.done(prompt.headline)
          : confirmPageCopy.notThisTime.ready(prompt.headline),
      };
    case 'did_you_talk':
      return {
        title: confirmPageCopy.didYouTalk.title(prompt.helperFirstName),
        line: isDone
          ? confirmPageCopy.didYouTalk.done(DID_TALK_ANSWER_LABELS[prompt.answer])
          : didYouTalkReadyLine(prompt),
      };
  }
}

/**
 * Works out what a Confirm page shows (CONTRACTS, position 16).
 *
 * - `ready`: the choice and the one "Confirm" button (spec 07 A1.6).
 * - `done`: what is on record, and no button.
 * - `not_usable`: a plain title and line saying why, and no button.
 *
 * @param view what `getEmailConfirmPage` returned.
 * @param action the `[action]` segment of the page's address, as it arrived. It is used only
 *   when the link itself could not be read: to pick the line that says what to do instead, and
 *   where the sign-in link under it leads.
 */
export function confirmPageDisplayOf(
  view: EmailConfirmPageView,
  action: string,
): ConfirmPageDisplay {
  if (view.kind === 'not_usable') {
    return {
      ...problemWording(view.problem, action),
      hasConfirmButton: false,
      signInReturnTo: returnToFor(action),
    };
  }
  return {
    ...promptWording(view.prompt, view.kind === 'done'),
    hasConfirmButton: view.kind === 'ready',
    signInReturnTo: returnToFor(view.prompt.action),
  };
}
