/**
 * Every string of the digest feature: the weekly email and the three no-login Confirm pages
 * (F8; spec 03 B1; spec 04 M12, C9, C21, C23; spec 07 table (b); ASSUMPTIONS H5, H6).
 *
 * Where a spec gives the wording it is used verbatim. Everything under a "Wording not in the
 * drafts" comment is a plain line of ours, waiting for Laura's own (spec 07 says the subject, the
 * Confirm page's sentence, the plural forms and the thank-you lines are NOT STATED).
 *
 * Nothing here holds a reply's words, and no line has a place for the name of a founder who
 * shared without one (privacy rules 2 and 4).
 */

import type { DidTalkAnswer } from '@/features/help';
import { pluralise } from '@/lib/format';

import type { EmailLinkProblem } from './types';

/** The label of each answer to "Did you and … talk?" (spec 04 C23, verbatim). */
export const DID_TALK_ANSWER_LABELS: Readonly<Record<DidTalkAnswer, string>> = {
  yes_it_helped: 'Yes, it helped',
  yes: 'Yes',
  not_yet: 'Not yet',
  did_not_happen: "It didn't happen",
};

/** The weekly email's wording. */
export const digestEmailCopy = {
  /** Spec 03 B1: the email's heading. */
  heading: 'Your week in the Founders Circle',

  /** Spec 03 B1: the heading over the asks. */
  asksHeading: "A founder is stuck on something you've been through",
  /** Spec 03 B1: the ask's second line. */
  wouldHelp: (line: string): string => `Would help: ${line}`,
  /** Spec 03 B1: who is asking, for a blocker shared without a name. */
  askedByUnnamed: 'Asked by: a founder (name not shared)',
  /** Spec 03 B1: the "Why you" line for a blocker the helper marked solved. */
  whyYouSolved: (topicName: string, month: string): string =>
    `Why you: you marked "${topicName}" solved in ${month}.`,
  /** Spec 03 B1, R13: the ask's two buttons and the line under them. */
  canHelp: 'I can help',
  notThisTime: 'Not this time',
  noPressure: "No pressure. Skip it if now isn't a good time.",

  /** Spec 03 B1: the heading over the founder's own blockers. */
  ownBlockersHeading: 'On your blockers',
  /** Spec 03 B1: the link beside "1 reply on …". */
  readIt: 'Read it',
  /** Spec 04 C21: the follow-up question, with the helper's first name. */
  didYouTalk: (helperFirstName: string): string => `Did you and ${helperFirstName} talk?`,

  /**
   * H5: the footer's two links. They stand in place of the footer sentence of spec 03 B1,
   * "Switch off any part of this email in Settings.": H5 settles the footer's wording from the
   * later draft, and its second link is that sentence as a link.
   */
  stopTheseEmails: 'Stop these emails',
  chooseWhatIsInThisEmail: "Choose what's in this email",

  // Wording not in the drafts ---------------------------------------------------------------

  /** The subject line (spec 07: NOT STATED). The email's own heading is used. */
  subject: 'Your week in the Founders Circle',
  /**
   * Who is asking, for a blocker shared with a name (spec 03 O6: NOT STATED). It follows the
   * board card's pattern, "[name], [company]".
   */
  askedByNamed: (fullName: string, companyName: string): string =>
    `Asked by: ${fullName}, ${companyName}`,
  /** The "Why you" line for the two other been-there sources (spec 03 O5: NOT STATED). */
  whyYouReplied: (topicName: string, month: string): string =>
    `Why you: you replied to a blocker on "${topicName}" in ${month}.`,
  whyYouTapped: (topicName: string, month: string): string =>
    `Why you: you tapped "I've been through this" on "${topicName}" in ${month}.`,
  /**
   * The "Why you" line of an ask Volta staff named the helper for (E14; Preksha, 11 Dec). It
   * names nobody: not the member of staff, and nothing of who is asking.
   */
  whyYouStaffPick: "Why you: Volta's team thought you could help with this one.",
  /**
   * "1 reply on …" and "1 call offer on …" are verbatim (spec 04 M12, C9); the plural forms are
   * NOT STATED (spec 04 G10).
   */
  repliesOn: (count: number, headline: string): string =>
    `${count} ${pluralise(count, 'reply', 'replies')} on "${headline}"`,
  callOffersOn: (count: number, headline: string): string =>
    `${count} ${pluralise(count, 'call offer', 'call offers')} on "${headline}"`,
  /** Which blocker a "Did you and … talk?" question is about. */
  didYouTalkAbout: (headline: string): string => `About "${headline}"`,
  /** A blocker waiting for a status. "(since Oct)" is the form's own pattern (spec 02 B1). */
  awaitingStatus: (headline: string, shortMonth: string): string =>
    `Still waiting for a status: "${headline}" (since ${shortMonth})`,
  setAStatus: 'Set a status',
  /** The heading over the thank-yous and the "wants to talk" lines (spec 04 G9: NOT STATED). */
  helpGivenHeading: 'On help you gave',
  replyHelped: (headline: string): string => `Your reply on "${headline}" helped. Thank you.`,
  callHelped: (headline: string): string => `Your call about "${headline}" helped. Thank you.`,
  seeIt: 'See it',
  /** G13: never names the founder; the page behind the link does, after sign-in. */
  askerWantsToTalk: (headline: string): string =>
    `The founder you helped on "${headline}" wants to talk.`,
  seeWhoAsked: 'See who asked',
  /** H6: who sent the email and how to reach them, above the postal address line. */
  sentBy: (contactAddress: string): string =>
    `Sent by Volta's Founders Circle. Contact: ${contactAddress}`,
} as const;

/** One Confirm page's title and its one line. */
export interface ConfirmPageWording {
  readonly title: string;
  readonly line: string;
}

/** The wording of the three no-login Confirm pages (`/email/[action]/[token]`). */
export const confirmPageCopy = {
  /** Spec 07 table (b): the one button. */
  confirm: 'Confirm',

  // Wording not in the drafts ---------------------------------------------------------------
  // Spec 07 table (b): the Confirm page "shows the answer and one button. Exact sentence NOT
  // STATED."

  stop: {
    title: 'Stop these emails',
    ready: 'Press Confirm to stop the weekly Founders Circle email.',
    done: 'The weekly Founders Circle email is stopped. You can switch it back on in Settings.',
  },
  notThisTime: {
    title: 'Not this time',
    ready: (headline: string): string => `Press Confirm to pass on "${headline}".`,
    done: (headline: string): string => `Your answer on "${headline}" is saved: Not this time.`,
  },
  didYouTalk: {
    title: (helperFirstName: string): string => `Did you and ${helperFirstName} talk?`,
    ready: (answerLabel: string): string =>
      `Your answer: ${answerLabel}. Press Confirm to save it.`,
    /** H4: a later link replaces an earlier answer; the page says which one it replaces. */
    readyReplacing: (answerLabel: string, earlierAnswerLabel: string): string =>
      `Your answer: ${answerLabel}. Press Confirm to save it in place of "${earlierAnswerLabel}".`,
    done: (answerLabel: string): string => `Your answer is saved: ${answerLabel}.`,
  },
  /** Why a link can no longer be used: a plain title and one line each. */
  problems: {
    invalid: {
      title: "This link can't be used",
      line: 'It may have been cut short or changed. You can sign in and answer there.',
    },
    expired: {
      title: 'This link has expired',
      line: 'You can sign in and answer there.',
    },
    closed: {
      title: 'This blocker has closed',
      line: 'There is nothing left to answer here.',
    },
    already_helping: {
      title: 'You already said you can help',
      line: 'That stays as it is. You can sign in to see the blocker.',
    },
  } satisfies Readonly<Record<EmailLinkProblem, ConfirmPageWording>>,
  /**
   * The same two problems on a "Stop these emails" link. There is nothing to "answer" there, so
   * the line says where the email is stopped instead: Settings, which is where the sign-in link
   * under it leads. A stop link is never `closed` or `already_helping`.
   */
  stopProblems: {
    invalid: {
      title: "This link can't be used",
      line: 'It may have been cut short or changed. You can sign in and stop the email in Settings.',
    },
    expired: {
      title: 'This link has expired',
      line: 'You can sign in and stop the email in Settings.',
    },
  } satisfies Readonly<Record<'invalid' | 'expired', ConfirmPageWording>>,
  /** Shown above the button when pressing Confirm did not save. */
  didNotSave: 'That did not save. Please try again.',
  /** The link under every Confirm page that has no button, and under "ready" too. */
  signIn: 'Sign in to the Founders Circle',
  /** The title over the not-available notice (the off switch, I4). */
  notAvailableTitle: 'Founders Circle',
} as const;

/** The messages of this feature's two own refusals. Safe to show as they are. */
export const emailLinkErrorCopy = {
  // Wording not in the drafts
  invalid: "This link can't be used.",
  expired: 'This link has expired.',
} as const;
