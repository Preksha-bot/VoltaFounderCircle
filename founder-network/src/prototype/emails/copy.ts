/**
 * PROTOTYPE ONLY. Every on-screen string of the outbox page, `/prototype/emails`.
 *
 * None of this goes to the real Founder OS. The emails themselves are worded by the features
 * that send them (the digest and staff features), never here.
 */

import { prototypeFrameCopy } from '../frame/copy';

/**
 * The three kinds of email version 1 sends (spec 07 A3.4, A3.12; ASSUMPTIONS I7), by the
 * sender's own word.
 */
const KIND_LABELS: Readonly<Record<string, string>> = {
  weekly_digest: 'Weekly email',
  staff_flag: 'Flag to Volta staff',
  staff_weekly_summary: 'Weekly summary to Volta staff',
};

// Wording not in the drafts: no spec gives a string for a prototype-only page. Everything in
// this file is plain wording of ours.
/** The wording of the outbox page: the list of kept emails, one opened email, and "Clear". */
export const outboxCopy = {
  metadataTitle: 'Emails · Prototype tools',
  title: 'Emails',
  lead: 'Every email the prototype would have sent. Nothing leaves this computer: each one is kept here instead.',
  clear: 'Clear',
  /** The heading over the list, with how many emails it holds. */
  listHeading: (count: number): string => `Kept emails (${count})`,
  newestFirst: 'Newest first',
  emptyTitle: 'No emails yet',
  emptyHint: 'Run the weekly email or the flag check from Controls. What they send is kept here.',
  openControls: 'Open Controls',
  /** The mark on the email in the list that is open above it. */
  openMark: 'Open',
  notFound: 'That email is not in the outbox. It may have been cleared.',
  close: 'Close this email',
  /** A subject line that was handed over empty. */
  noSubject: '(no subject)',
  to: 'To',
  /** The recipient line of an email in the list. */
  toLine: (recipient: string): string => `To ${recipient}`,
  from: 'From',
  kind: 'Kind',
  kept: 'Kept',
  headersHeading: 'Headers',
  linksHeading: 'Links in this email',
  linksHint:
    'These are real links. Each opens in a new tab, so a page that needs no sign-in can be tried from here.',
  noLinks: 'This email has no links.',
  textHeading: 'Plain-text body',
  htmlHeading: 'HTML body',
  htmlHint:
    'Shown in a locked frame: nothing in it can run, and its links and buttons do nothing. Use the links listed above.',
  noHtml: 'This email has no HTML body.',
  /** The locked frame's accessible name. */
  htmlFrameTitle: (subject: string): string => `HTML body of the email “${subject}”`,
  /** How a recipient is written: the name with the address, or the address alone. */
  recipient: (toName: string | null, toAddress: string): string =>
    toName === null ? toAddress : `${toName} <${toAddress}>`,
  /** A kept time. It is the computer's real time, not the prototype's clock. */
  keptAt: (when: string): string => `${when} ${prototypeFrameCopy.timeZoneName}, real time`,
  /** An email's kind; one this page does not know is shown as the sender wrote it. */
  kindLabel: (kind: string): string => KIND_LABELS[kind] ?? kind,
} as const;
