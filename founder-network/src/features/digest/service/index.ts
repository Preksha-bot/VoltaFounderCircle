/**
 * The digest feature's use cases (F8; connections C5, C6; spec 01 a.6; spec 03 B1; spec 07 A1,
 * A3, A4, D1, D2, D5; ASSUMPTIONS H1 to H9).
 *
 * This feature is the ONLY writer of `network.digests_sent`. It writes no other table: every
 * other change it causes goes through the feature that owns the table (`matching` for asks,
 * `help` for call offers, `settings` for the stop switch).
 *
 * Rules that hold for every function in this folder:
 * - Privacy rule 4, spec 07 A3.6: an email carries headlines and links, NEVER a reply's words or
 *   a call offer's details. Nothing here names `network.reply_texts` or
 *   `network.call_offer_details`.
 * - Privacy rule 2, spec 07 A3.7: what a helper is told about someone else's blocker comes from
 *   `board.findSharedBlockersForJob` and nowhere else, so an unnamed asker has no name to send.
 * - Privacy rule 6: a name, an address, a headline and a token never go into a log line. Log
 *   person ids, counts and reason tokens.
 * - ARCHITECTURE section 4: the email connection is never called inside a database transaction.
 * - Nobody is signed in anywhere in this folder: every function takes a plain `AppContext` and
 *   works as the service, through the functions of the features that own the data.
 *
 * One file per group of use cases. This file only passes them on, so `../service` stays the one
 * place the feature's action and its `index.ts` import the use cases from:
 *
 * | File             | Holds                                                               |
 * | ---------------- | ------------------------------------------------------------------- |
 * | `weekly-job.ts`  | THE WEEKLY JOB: who is written to, the claim, the hand-over          |
 * | `email-links.ts` | The three no-login links: loading a Confirm page, recording "Confirm" |
 * | `shared.ts`      | What both need: the switches of a person with no settings row        |
 */

import 'server-only';

export { confirmEmailLink, getEmailConfirmPage } from './email-links';
export { runWeeklyDigest } from './weekly-job';
export { lastDigestDueAt } from '../schedule';
