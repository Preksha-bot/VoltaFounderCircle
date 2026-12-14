/**
 * Matching's domain types (F7; spec 06 Part 2; spec 03 A2; ASSUMPTIONS E1 to E11).
 *
 * Matching decides, once a week, which founders are asked about which shared blocker. Version 1
 * is the topic rule with no AI (spec 06 M7). The rule itself is a PURE function over the plain
 * data in `MatchingInput`, so it can be scored against the made-up dataset (spec 06 K, L)
 * without a database.
 *
 * E1, E4 (Laura 20 Nov, L3): two founders are asked about a blocker over a month, one at a time.
 * One run sends at most one new ask per blocker (`MAX_NEW_ASKS_PER_BLOCKER_PER_RUN`), and at
 * most two asks about a blocker fall in one Atlantic calendar month
 * (`MAX_ASKS_PER_BLOCKER_PER_MONTH`); both constants are in `src/lib/limits.ts`.
 *
 * An ask is private to the helper who gets it: the asker sees only how many were sent, and
 * nobody sees who passed (spec 03 R15).
 */

import type { BeenThereSource } from '@/features/board';
import type { Topic } from '@/features/topics';

/** A helper's answer to an ask. The words in `asks.answer`. */
export type AskAnswer = 'none' | 'can_help' | 'not_this_time';

/**
 * Who picked the helper of an ask (E14). The words in `asks.picked_by`: `rule` for the automatic
 * match, `staff` when Volta staff named the founder for that blocker.
 */
export type AskPickedBy = 'rule' | 'staff';

/**
 * How close a helper is to a blocker (spec 06 M2): `strong` when they have been through the same
 * specific topic, `partial` when through another specific topic under the same broad topic.
 */
export type MatchKind = 'strong' | 'partial';

/**
 * What the rule needs to know about a topic. `isActive` and `isListed` say whether it is on
 * Laura's main list (30 Nov): a blocker under a new topic that waits for Volta staff gets no ask.
 */
export type MatchingTopic = Pick<
  Topic,
  'id' | 'broadName' | 'isCatchAll' | 'isActive' | 'isListed'
>;

/** One shared, open blocker the rule may send asks for (E9). */
export interface MatchingBlocker {
  readonly blockerId: string;
  /** The asker's company: nobody from it is asked (spec 06 M3). */
  readonly companyId: string;
  /** The blocker's specific topic. */
  readonly topicId: string;
  /** True when the tidy step could not place it (`topic_certainty = 'not_sure'`): no asks (E7). */
  readonly isTopicNotSure: boolean;
  /**
   * When it was posted. Oldest first decides who is served first (E6), and its first 7 days are
   * its "week 1", when only a strong match is asked (E1).
   */
  readonly postedAt: Date;
  /** True once it has a reply or a call offer: it has been taken up and gets no more asks. */
  readonly hasHelp: boolean;
}

/** One founder who has a been-there record, as the rule sees them. */
export interface MatchingHelper {
  readonly personId: string;
  readonly companyId: string;
  /**
   * False when no ask may go to them this week: they do not have the network (I3), the whole
   * email or its asks part is switched off (spec 06 M11b), or they already had this week's
   * digest (an ask sent now would never be delivered).
   */
  readonly isAskable: boolean;
}

/** One been-there record (spec 03 R2). A founder can have several for one topic. */
export interface MatchingBeenThere {
  readonly personId: string;
  readonly topicId: string;
  readonly source: BeenThereSource;
  readonly happenedAt: Date;
}

/** One ask already sent, in any week. */
export interface PastAsk {
  /**
   * The blocker it was about. Null once that blocker was deleted (taken down, or cleaned up):
   * the ask is kept so the helper's cap still counts it (migration 0024), and says nothing more
   * about any blocker.
   */
  readonly blockerId: string | null;
  readonly helperId: string;
  /**
   * When it was sent. Two caps are counted on its Atlantic calendar month: the helper's (E2) and
   * the blocker's (E4: at most two asks about one blocker in a month).
   */
  readonly askedAt: Date;
  /** The ISO week (UTC) of the digest it went in, for example `2026-W47` (E3). */
  readonly week: string;
  readonly answer: AskAnswer;
}

/**
 * Why a weekly run could not ask the founder Volta staff named for a blocker (E14). The words in
 * `staff_ask_requests.last_not_sent_reason`; the blocker's page says each in plain words.
 *
 * - `blocker_not_asking`: the blocker is not among those the run asks about. With a name waiting
 *   that can only be because the founder who posted it is off the pilot list (I3).
 * - `not_a_founder`: the Founder OS no longer knows the named person as a founder.
 * - `same_company`: they are now of the blocker's own company (spec 06 M3).
 * - `not_on_pilot_list`: the Founders Circle is no longer switched on for them (I3).
 * - `already_asked`: they were asked about this blocker before (E4: once, ever).
 * - `asks_switched_off`: their weekly email, or its asks part, is switched off (spec 06 M11b).
 * - `had_this_weeks_email`: this week's email already went to them; the next run can ask.
 * - `monthly_cap_reached`: they already have 2 asks this calendar month (E2).
 * - `weekly_cap_reached`: they already have 2 asks in this week's email (E13).
 */
export type StaffPickNotSentReason =
  | 'blocker_not_asking'
  | 'not_a_founder'
  | 'same_company'
  | 'not_on_pilot_list'
  | 'already_asked'
  | 'asks_switched_off'
  | 'had_this_weeks_email'
  | 'monthly_cap_reached'
  | 'weekly_cap_reached';

/**
 * One name waiting on a blocker, as the rule sees it (E14): the founder Volta staff named, and
 * the facts of this run about them. They need no been-there record, so they are not looked up
 * among `MatchingInput.helpers`: everything the rule needs to know of them is here.
 */
export interface StaffPick {
  readonly blockerId: string;
  /** The founder staff named. */
  readonly helperId: string;
  /** When staff named them. Names are served in this order, the earliest first. */
  readonly requestedAt: Date;
  /** Their company, or null when the Founder OS no longer knows them as a founder. */
  readonly helperCompanyId: string | null;
  /** I3: `network.person_has_network`. */
  readonly hasNetwork: boolean;
  /** True when their weekly email and its asks part are both switched on (spec 06 M11b). */
  readonly hasAsksOn: boolean;
  /** True when this week's digest was already claimed for them: an ask now would not reach them. */
  readonly hadDigestThisWeek: boolean;
}

/** What one run decided about one waiting name (E14): the ask goes out, or why it cannot. */
export type StaffPickOutcome =
  | { readonly kind: 'sent'; readonly blockerId: string; readonly helperId: string }
  | {
      readonly kind: 'not_sent';
      readonly blockerId: string;
      readonly helperId: string;
      readonly reason: StaffPickNotSentReason;
    };

/** Everything `planAsksForWeek` works from. Plain data: no database, no clock. */
export interface MatchingInput {
  /**
   * The time of the run. The week (E3) and the Atlantic month of the two caps (E2 per helper, E4
   * per blocker) are worked out from it.
   */
  readonly now: Date;
  /** Every shared, open blocker (never an Only Volta one: E9). */
  readonly blockers: readonly MatchingBlocker[];
  /** Every topic, hidden ones and ones waiting off the main list included. */
  readonly topics: readonly MatchingTopic[];
  /** Every founder who has at least one been-there record. */
  readonly helpers: readonly MatchingHelper[];
  readonly beenThere: readonly MatchingBeenThere[];
  /**
   * Every ask ever sent about the blockers above or to the helpers above, and to the founders
   * named in `staffPicks`.
   */
  readonly pastAsks: readonly PastAsk[];
  /**
   * E14: the names waiting on blockers, at most one per blocker (the database keeps it so). Left
   * out, or empty, the plan is the automatic match alone.
   */
  readonly staffPicks?: readonly StaffPick[];
}

/** Why a helper is asked: the been-there record behind the match (spec 06 M15; E7 rule 5). */
export interface AskReason {
  readonly matchKind: MatchKind;
  /** The helper's strongest source for this match (solved, then replied, then tapped: E5). */
  readonly source: BeenThereSource;
  /** The topic of that record: the blocker's own for a strong match, a sibling for a partial. */
  readonly topicId: string;
  /** When it happened. The ask's "Why you" line names the month (spec 03 B1). */
  readonly happenedAt: Date;
}

/** One ask the rule decided to send. */
export interface PlannedAsk {
  readonly blockerId: string;
  readonly helperId: string;
  readonly reason: AskReason;
}

/** What `planAsksForWeek` gives back. */
export interface AskPlan {
  /** The ISO week (UTC) of `now`, for example `2026-W47` (E3). */
  readonly week: string;
  /**
   * In the order they were given out: blockers that have had fewer asks so far first, the oldest
   * first among them (E6). At most ONE ask per blocker in a plan (E1: asks about a blocker go out
   * one at a time).
   *
   * These are the asks of the AUTOMATIC match only, each with the been-there record behind it.
   * An ask Volta staff named the founder for is in `staffPicks`, as a pick that is `sent`.
   */
  readonly asks: readonly PlannedAsk[];
  /**
   * E14: what the run decided about each waiting name, in the order they were served (the
   * earliest named first). A `sent` pick is an ask to save, marked as picked by staff; a
   * `not_sent` pick asks nobody and keeps waiting. A blocker in this list has no ask in `asks`.
   * Empty when no name is waiting.
   */
  readonly staffPicks: readonly StaffPickOutcome[];
}

/** What `recordAsksForWeek` reports. Numbers only (privacy rule 6). */
export interface AsksRecorded {
  /** Shared, open blockers the run looked at. */
  readonly blockersConsidered: number;
  /** Blockers that got their one ask in this run (E1). */
  readonly blockersAsked: number;
  /** Asks saved in this run. Never more than `blockersAsked`. */
  readonly asksSent: number;
}

/** Input of `listAsksForDigest`. */
export interface AsksForDigestInput {
  /**
   * The ISO week (UTC) of the emails being built, from `isoWeekOf(ctx.clock.now())`. The asks of
   * that week are listed, and any earlier one that never reached its helper (spec 07 A4.5).
   */
  readonly week: string;
}

/** One ask to put in a helper's weekly email. Ids and words only: the digest adds the text. */
export interface AskForDigest {
  readonly askId: string;
  readonly blockerId: string;
  readonly helperId: string;
  readonly askedAt: Date;
  /**
   * E14: `staff` when Volta staff named this helper for the blocker. The email's "Why you" line
   * then says so, whatever the helper's own records are.
   */
  readonly pickedBy: AskPickedBy;
  /**
   * Why this helper, worked out again from their records when the email is built. Null when the
   * record is gone (they took the topic off their list since): the email then leaves the "Why
   * you" line out. Always null for an ask picked by staff: no record is behind it.
   */
  readonly reason: AskReason | null;
}

/** Input of `answerAsk`: a signed-in helper's answer about one blocker. */
export interface AnswerAskInput {
  readonly blockerId: string;
  readonly answer: Exclude<AskAnswer, 'none'>;
}

/** Input of `findAskForLink` and `answerAskFromLink`: what a verified "Not this time" link names. */
export interface AskLinkInput {
  readonly askId: string;
  /** The helper the link was made for. The ask must be theirs. */
  readonly helperId: string;
}

/** What the "Not this time" Confirm page needs to know before anything is pressed. */
export interface AskLinkState {
  readonly askId: string;
  readonly blockerId: string;
  readonly answer: AskAnswer;
  /**
   * False when "Not this time" can no longer be recorded: the blocker has closed (H3), or the
   * helper already said "I can help" (which is never taken back).
   */
  readonly canStillAnswer: boolean;
}

/** What answering an ask gives back. */
export interface AskAnswerOutcome {
  /** False when the helper has no ask about that blocker (they came from the board): no error. */
  readonly hadAsk: boolean;
  /** The answer now on record. `none` when there was no ask. */
  readonly answer: AskAnswer;
}

// ---------------------------------------------------------------------------------------------
// Volta staff name whom to ask about a blocker (E14; Preksha, 11 Dec)
// ---------------------------------------------------------------------------------------------

/** Who was named for a blocker, by whom and when. Ids and dates only (privacy rule 6). */
interface StaffAskRequestFacts {
  readonly blockerId: string;
  /** The founder who is named. */
  readonly helperId: string;
  /** The member of Volta staff who named them. */
  readonly requestedByPersonId: string;
  readonly requestedAt: Date;
}

/** Why the last weekly run could not ask a waiting name, and when that run was. */
export interface StaffAskNotSent {
  readonly reason: StaffPickNotSentReason;
  readonly at: Date;
}

/**
 * The name on a blocker, as Volta staff read it (`network.staff_ask_requests`): one per blocker.
 * - `waiting`: the next weekly run asks this founder, and the automatic match is off for the
 *   blocker. `lastNotSent` is null until a run looked at the name and could not send it.
 * - `sent`: the ask went out at `sentAt`. The name is used up and the automatic match is on
 *   again; the row stays as the record of who was asked.
 */
export type StaffAskRequest =
  | (StaffAskRequestFacts & {
      readonly state: 'waiting';
      readonly lastNotSent: StaffAskNotSent | null;
    })
  | (StaffAskRequestFacts & { readonly state: 'sent'; readonly sentAt: Date });

/** Input of `getStaffAskRequest`, `listStaffAskCandidates` and `clearNamedFounder`. */
export interface StaffAskBlockerInput {
  readonly blockerId: string;
}

/** Input of `nameFounderToAsk`. */
export interface NameFounderToAskInput {
  readonly blockerId: string;
  /** The founder to ask about it in the next weekly email. */
  readonly helperId: string;
}

/** What `nameFounderToAsk` gives back. */
export interface FounderNamed {
  readonly blockerId: string;
  readonly helperId: string;
  /** False for a repeat: that founder was already the name waiting on the blocker. */
  readonly changed: boolean;
}

/** What `clearNamedFounder` gives back. */
export interface NamedFounderCleared {
  readonly blockerId: string;
  /** False when no name was waiting on the blocker: a second press, or one that was sent. */
  readonly cleared: boolean;
}

/** One founder who can be named for a blocker. Ids only: the caller reads the names. */
export interface StaffAskCandidate {
  readonly personId: string;
  readonly companyId: string;
}
