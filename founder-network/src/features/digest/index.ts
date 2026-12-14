/**
 * The digest feature's public surface (F8; ARCHITECTURE, section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only.
 *
 * It has no component another owner's page shows: its screens are the email itself and the three
 * Confirm pages under `src/app/email/`, which are the digest builder's own.
 *
 * The two components at the end are for that page alone (CONTRACTS, section 0 rule 10): the page
 * gets its wording and its Server Action through them. No other owner's page or feature imports
 * them.
 */

import 'server-only';

export type {
  DigestAskItem,
  DigestAskerRevealedItem,
  DigestDidYouTalkItem,
  DigestFooter,
  DigestHelpReceivedItem,
  DigestStatusItem,
  DigestThanksItem,
  DigestWhyYou,
  EmailConfirmPageView,
  EmailConfirmPrompt,
  EmailLinkAction,
  EmailLinkConfirmed,
  EmailLinkInput,
  EmailLinkPayload,
  EmailLinkProblem,
  WeeklyDigestContent,
  WeeklyDigestCounts,
} from './types';
export { confirmEmailLink, getEmailConfirmPage, lastDigestDueAt, runWeeklyDigest } from './service';
export { STOP_ACTION } from './link-addresses';
export { EmailConfirmPanel } from './components/EmailConfirmPanel';
export type { EmailConfirmPanelProps } from './components/EmailConfirmPanel';
export { EmailLinkNotAvailable } from './components/EmailLinkNotAvailable';
export type { EmailLinkNotAvailableProps } from './components/EmailLinkNotAvailable';
