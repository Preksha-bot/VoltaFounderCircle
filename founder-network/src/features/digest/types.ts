/**
 * The digest feature's domain types (F8; spec 01 a.6; spec 03 B1; spec 07 A1, A3, D1, D2, D5;
 * ASSUMPTIONS H1 to H9, G10, G13).
 *
 * The digest is the one weekly email a founder gets, and the three things that can be answered
 * from it with no login: stopping the email, "Not this time" on an ask, and "Did you and …
 * talk?" (spec 01 E-9). Each of the three is two taps: a link in the email, then "Confirm" on
 * the page that opens (spec 01 E-8).
 *
 * Privacy rules 2 and 4 are built into these types. Nothing here can hold a reply's words or a
 * call offer's details (spec 07 A3.6). A blocker another founder posted appears only as its
 * shared headline and a `BlockerAuthor`, which has a name only for a with-name share (spec 07
 * A3.7). The line that tells a helper the asker wants to talk has no field for who asked.
 */

import type { BeenThereSource, BlockerAuthor, TopicRef } from '@/features/board';
import type { DidTalkAnswer } from '@/features/help';
import type { MatchKind } from '@/features/matching';

// ---------------------------------------------------------------------------------------------
// The no-login links (H2 to H4)
// ---------------------------------------------------------------------------------------------

/**
 * What a no-login link is for. The word is the first segment of its address,
 * `/email/<action>/<token>`, and is repeated inside the signed token: the two must agree.
 */
export type EmailLinkAction = 'stop' | 'not_this_time' | 'did_you_talk';

/**
 * What a no-login link's signed token carries (H2): what it is for, for whom, and about which
 * one item. "Until when" is the token's own expiry (`ctx.linkSigner.sign(payload, expiresAt)`).
 *
 * A token is signed, not encrypted, so it holds ids and closed-set words only: never a name, a
 * headline or an address. `purpose` is `'email_link'` for all three, so a token made for
 * anything else with the same signer (the tidy step's new-topic offer) can never pass as one.
 * One link stands for one founder, one item and one kind of answer (spec 07 A1.10).
 */
export type EmailLinkPayload =
  /** "Stop these emails": switches the whole weekly email off for `personId`. */
  | { readonly purpose: 'email_link'; readonly action: 'stop'; readonly personId: string }
  /** "Not this time": `personId` is the helper, `askId` their ask. */
  | {
      readonly purpose: 'email_link';
      readonly action: 'not_this_time';
      readonly personId: string;
      readonly askId: string;
    }
  /**
   * "Did you and … talk?": `personId` is the asker, `offerId` the call offer, `answer` the one
   * answer this link stands for. The email carries four such links, one per answer.
   */
  | {
      readonly purpose: 'email_link';
      readonly action: 'did_you_talk';
      readonly personId: string;
      readonly offerId: string;
      readonly answer: DidTalkAnswer;
    };

/**
 * Input of `getEmailConfirmPage` and `confirmEmailLink`: the two segments of the address, exactly
 * as they arrived. Neither is trusted: the service checks the token's signature and expiry and
 * that `action` is the word inside it.
 */
export interface EmailLinkInput {
  /** The `[action]` segment. Anything but an `EmailLinkAction` makes the link unusable. */
  readonly action: string;
  /** The `[token]` segment. */
  readonly token: string;
}

/** Why a no-login link can no longer be used. One plain sentence each, in the feature's copy. */
export type EmailLinkProblem =
  /** Not a link of ours: changed, cut short, made for another action, or about nothing we hold. */
  | 'invalid'
  /** H3: older than 14 days (an answer link) or 90 days (the stop link). */
  | 'expired'
  /** H3: the blocker it is about has closed. */
  | 'closed'
  /** "Not this time" after the helper already said "I can help", which is never taken back. */
  | 'already_helping';

/**
 * What a Confirm page says it is about. It shows only what the email already showed (spec 07
 * A1.10): nothing here was not in the email the link came from.
 */
export type EmailConfirmPrompt =
  /** No name and no address: the page says nothing about whose emails these are. */
  | { readonly action: 'stop' }
  /** The ask's headline, as the email showed it (the shared headline: privacy rule 2). */
  | { readonly action: 'not_this_time'; readonly headline: string }
  | {
      readonly action: 'did_you_talk';
      /** For "Did you and Mei talk?". */
      readonly helperFirstName: string;
      /** The answer this link stands for: the choice shown again above "Confirm" (H4). */
      readonly answer: DidTalkAnswer;
      /** The answer on record now, or null. A different one is replaced by Confirm. */
      readonly currentAnswer: DidTalkAnswer | null;
    };

/**
 * Everything a Confirm page (`/email/[action]/[token]`) shows. Loading the page changes nothing
 * (spec 07 A1.7): only pressing "Confirm" does.
 *
 * - `ready`: the choice and one "Confirm" button.
 * - `done`: this link's answer is already what is on record (after Confirm, or pressed before):
 *   one plain line and no button. Pressing a stale Confirm again is harmless (spec 07 A1.9).
 * - `not_usable`: one plain line saying why, and no button.
 */
export type EmailConfirmPageView =
  | { readonly kind: 'ready'; readonly prompt: EmailConfirmPrompt }
  | { readonly kind: 'done'; readonly prompt: EmailConfirmPrompt }
  | { readonly kind: 'not_usable'; readonly problem: EmailLinkProblem };

/**
 * What `confirmEmailLink` gives back: which of the three was recorded. A repeated Confirm gives
 * the same value and writes nothing again (spec 07 A1.9).
 */
export interface EmailLinkConfirmed {
  readonly action: EmailLinkAction;
}

// ---------------------------------------------------------------------------------------------
// What one weekly email says
// ---------------------------------------------------------------------------------------------

/**
 * The "Why you" line of an ask (spec 03 B1; spec 06 M15; ASSUMPTIONS E14):
 * - `been_there`: the automatic match asked this helper, and this is the been-there record behind
 *   it;
 * - `staff_pick`: Volta staff named this helper for the blocker (E14). The line says so and names
 *   nobody: not the member of staff, and nothing more of the asker than the ask already shows.
 */
export type DigestWhyYou =
  | {
      readonly kind: 'been_there';
      readonly matchKind: MatchKind;
      /** How the helper came to the topic: solved one, replied to one, or tapped. */
      readonly source: BeenThereSource;
      /** The topic of that record, for the name in quotation marks. */
      readonly topic: TopicRef;
      /** When it happened. The line names the month. */
      readonly happenedAt: Date;
    }
  | { readonly kind: 'staff_pick' };

/** Part 2: one ask, "A founder is stuck on something you've been through" (spec 03 R12, R13). */
export interface DigestAskItem {
  readonly askId: string;
  readonly blockerId: string;
  /** The shared headline. */
  readonly headline: string;
  readonly wouldHelp: string | null;
  readonly topic: TopicRef;
  /** "Asked by": a name and company only for a with-name share (spec 07 A3.7). */
  readonly author: BlockerAuthor;
  /** Null when the record behind the ask is gone: the line is then left out. */
  readonly whyYou: DigestWhyYou | null;
  /** "I can help": `/network/board/<blockerId>`, behind sign-in (spec 07 A1.4). */
  readonly canHelpUrl: string;
  /** "Not this time": `/email/not_this_time/<token>`, no login (spec 07 A1.3). */
  readonly notThisTimeUrl: string;
}

/** Part 1: "1 reply on [headline]" / "1 call offer on [headline]" (spec 04 M12, C9). */
export interface DigestHelpReceivedItem {
  readonly blockerId: string;
  /** The founder's own blocker's headline. */
  readonly headline: string;
  /** New replies since their last email. 0 or more; at least one of the two counts is above 0. */
  readonly replyCount: number;
  readonly callOfferCount: number;
  /** "Read it": `/network/blockers/<blockerId>`, behind sign-in. Never the reply's words. */
  readonly url: string;
}

/** Part 1: "Did you and … talk?" with its four answers (spec 04 C21 to C23; G10). */
export interface DigestDidYouTalkItem {
  readonly offerId: string;
  readonly blockerId: string;
  /** The founder's own blocker's headline. */
  readonly headline: string;
  readonly helperFirstName: string;
  /** One no-login link per answer, each `/email/did_you_talk/<token>`. */
  readonly answerUrls: Readonly<Record<DidTalkAnswer, string>>;
}

/** Part 3: a thank-you for help the founder gave (spec 04 M15, C25). */
export interface DigestThanksItem {
  /** "This helped" on their reply, or "Yes, it helped" after their call. */
  readonly kind: 'reply_helped' | 'call_helped';
  readonly blockerId: string;
  /** The shared headline of the blocker they helped on. Never who asked. */
  readonly headline: string;
  /** `/network/board/<blockerId>`, behind sign-in. */
  readonly url: string;
}

/**
 * Part 3: the founder they helped tapped "Talk more" or tapped to book (G13).
 *
 * There is no field for who asked, on purpose: an unnamed asker's name never goes into an email
 * (spec 07 A3.7). The line says that the founder wants to talk and links to the blocker's page,
 * which says who, behind sign-in.
 */
export interface DigestAskerRevealedItem {
  readonly blockerId: string;
  /** The shared headline. */
  readonly headline: string;
  /** `/network/board/<blockerId>`, behind sign-in. */
  readonly url: string;
}

/** Part 4: one of the founder's own blockers that is waiting for a status (spec 01 E-2). */
export interface DigestStatusItem {
  readonly blockerId: string;
  readonly headline: string;
  readonly postedAt: Date;
  /** `/network/blockers/<blockerId>`, behind sign-in: a link alone never sets a status. */
  readonly url: string;
}

/** The footer every weekly email carries (H5, H6; spec 07 A3.8, D3). */
export interface DigestFooter {
  /** "Stop these emails": `/email/stop/<token>`, no login, valid 90 days (H3). */
  readonly stopUrl: string;
  /** "Choose what's in this email": `/settings#founder-network`, behind sign-in (H5). */
  readonly settingsUrl: string;
  /** The sender's address, as the contact: `ctx.config.emailFrom`. */
  readonly contactAddress: string;
  /** The postal address line: `ctx.config.postalAddress` (H6). */
  readonly postalAddress: string;
}

/**
 * Everything one founder's weekly email says, before it is turned into a subject and a body.
 *
 * A part that is switched off, or has nothing in it, is an empty list. An email whose five lists
 * are all empty is not sent, and no row is written for it (spec 01 E-1; H9).
 *
 * Order in the body (spec 03 B1): the asks first, then "On your blockers" (`helpReceived`,
 * `didYouTalk`, `awaitingStatus`), then the thank-yous and `askersRevealed`, then the footer.
 * Where the last group goes is not in the drafts.
 */
export interface WeeklyDigestContent {
  /** The founder it is for. */
  readonly personId: string;
  /** The ISO week (UTC) it is for, for example `2026-W47` (E3). */
  readonly week: string;
  /** Part 2. At most 2 in a calendar month by the matching rule (E2). */
  readonly asks: readonly DigestAskItem[];
  /** Part 1. */
  readonly helpReceived: readonly DigestHelpReceivedItem[];
  /** Part 1. */
  readonly didYouTalk: readonly DigestDidYouTalkItem[];
  /** Part 3. */
  readonly thanks: readonly DigestThanksItem[];
  /** Part 3. */
  readonly askersRevealed: readonly DigestAskerRevealedItem[];
  /** Part 4. */
  readonly awaitingStatus: readonly DigestStatusItem[];
  readonly footer: DigestFooter;
}

// ---------------------------------------------------------------------------------------------
// The weekly job
// ---------------------------------------------------------------------------------------------

/**
 * What one run of the weekly job did. Numbers only (privacy rule 6): this is what is kept in
 * `job_runs.counts`.
 */
export interface WeeklyDigestCounts {
  /** From the matching half of the run (`matching.recordAsksForWeek`). */
  readonly blockersConsidered: number;
  readonly blockersAsked: number;
  readonly asksSent: number;
  /** Founders the run had at least one fact about. */
  readonly foundersConsidered: number;
  /** Emails handed to the email connection in this run. */
  readonly digestsSent: number;
  /** Founders who already had this week's email (a second run: spec 07 A4.4). */
  readonly alreadySent: number;
  /** Founders left out: the whole email is off, or they do not have the network (I3). */
  readonly switchedOff: number;
  /** Founders with nothing to say once the switched-off parts were dropped (spec 01 E-1). */
  readonly nothingToSay: number;
  /**
   * Hand-overs that failed, or founders the sender knows no address for. No row is kept for
   * them, so the next run tries again.
   */
  readonly failed: number;
}
