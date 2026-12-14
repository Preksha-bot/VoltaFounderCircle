/**
 * The staff feature's domain types (F14; connection C7; spec 01 a.7; spec 07 A3.12, A4.7, D7;
 * spec 08 A1 (P3, P6), H5 to H7; ASSUMPTIONS I1 to I3, E10).
 *
 * Volta's side is seven things: one dashboard for staff and coaches, a list with no control on a
 * blocker; for the staff role alone, a blocker's page with its reply and call offer in full, from
 * which staff can also name a founder to ask about it (E14), close it or take it down (I5; 11
 * Dec), and the review of the topics and subtopics that wait off Laura's main list (add to the
 * list, rename or merge: 30 Nov); the daily flag check that emails staff about what needs them;
 * the weekly summary, one email a week to Volta with what needs attention and what happened (I7;
 * 11 Dec); the pilot list that says which founders the network is switched on for; and the
 * one-time launch-companies step, run from the command line, that fills the pilot list at go-live
 * with the founders of the launch companies (I3; 12 Dec).
 *
 * Privacy rule 4 is built into these types (spec 01 L-5; G15; Laura 20 Nov, L2): reply and
 * call-offer words are readable by the two founders and Volta staff only.
 * - The DASHBOARD, which a coach opens too, has no words: `StaffDashboardView`, `StaffBlockerRow`
 *   and `StaffHelpFact` have no field that could hold a reply's words or a call offer's details.
 * - The BLOCKER PAGE, for the staff role only, has them: `StaffBlockerView` carries
 *   `ReplyInFull` and `CallOfferInFull` from the help feature. No coach is ever handed one.
 * No type here holds a founder's original text or the wording of a blocker: the headline is its
 * label everywhere.
 */

import type { BlockerOutcome, BlockerStatus, SharingChoice } from '@/features/blockers';
import type { TopicRef } from '@/features/board';
import type {
  CallOfferInFull,
  DidTalkAnswer,
  FounderIdentity,
  HelpTextRetention,
  ReplyInFull,
} from '@/features/help';
import type { StaffAskNotSent } from '@/features/matching';

// ---------------------------------------------------------------------------------------------
// The dashboard (I1)
// ---------------------------------------------------------------------------------------------

/**
 * The fact that a founder helped on a blocker, as the dashboard shows it to staff and coaches
 * alike: who, when, and the taps that followed. Never the words: those are on the blocker's own
 * page, for staff only (`StaffBlockerView`).
 */
export type StaffHelpFact =
  | {
      readonly kind: 'reply';
      readonly helper: FounderIdentity;
      readonly sentAt: Date;
      /** When the asker tapped "This helped". Null until then. */
      readonly helpedAt: Date | null;
      /** When the asker tapped "Talk more". Null until then. */
      readonly talkMoreAt: Date | null;
    }
  | {
      readonly kind: 'call_offer';
      readonly helper: FounderIdentity;
      readonly sentAt: Date;
      /** When the asker tapped to book. Null until then. */
      readonly bookingTappedAt: Date | null;
      /** The asker's answer to "Did you and … talk?", or null. All Volta learns of the call. */
      readonly didTalkAnswer: DidTalkAnswer | null;
    };

/**
 * One blocker on the dashboard: who asked, the topic, who helped, what helped and how long it
 * took (spec 01 L-1).
 *
 * Volta reads every blocker, Only Volta ones included, as it reads the monthly update today
 * (B14). The row carries the headline as its label and nothing else of the text.
 */
export interface StaffBlockerRow {
  readonly blockerId: string;
  /** The founder who posted it, with their company. */
  readonly asker: FounderIdentity;
  readonly topic: TopicRef;
  readonly headline: string;
  readonly sharingChoice: SharingChoice;
  readonly status: BlockerStatus;
  readonly postedAt: Date;
  /** Null exactly while the blocker is open. */
  readonly closedAt: Date | null;
  /** Whole days from `postedAt` to `closedAt`, or to now while it is open. */
  readonly daysOpen: number;
  /** I2: open for 30 days or more. */
  readonly isOpenTooLong: boolean;
  /** How many founders were asked about it in a weekly email (E11). */
  readonly asksSentCount: number;
  /** Every reply and call offer on it, oldest first. */
  readonly help: readonly StaffHelpFact[];
  /** When the first reply or call offer was sent ("how long it took"). Null if none yet. */
  readonly firstHelpAt: Date | null;
  /** How it ended, who helped and what helped. Null exactly while the blocker is open. */
  readonly outcome: BlockerOutcome | null;
}

/** The numbers at the top of the dashboard. */
export interface StaffTotals {
  readonly openBlockers: number;
  /** Open blockers shared with founders, with or without a name. */
  readonly openSharedBlockers: number;
  /** I2: open for 30 days or more. */
  readonly openTooLong: number;
  /** Open, shared blockers with no reply and no call offer yet. */
  readonly openWithoutHelp: number;
  readonly closedBlockers: number;
  /** Closed as "Solved with a founder's help". */
  readonly closedWithFoundersHelp: number;
  readonly repliesSent: number;
  readonly callOffersSent: number;
  /** "What helped?" lines founders chose to share: the searchable answers (spec 01 K-1). */
  readonly sharedAnswers: number;
}

/**
 * A topic or subtopic a founder added with a blocker (D2), or kept from the AI step, that waits
 * off Laura's main list (30 Nov; migration 0015), as a coach's dashboard lists it. The blocker it
 * came from, and the controls to add it to the list, rename it or merge it, are in
 * `AddedTopicsReview`, for staff only.
 */
export interface StaffAddedTopic {
  readonly topic: TopicRef;
  /**
   * The day it was added with its blocker, as `YYYY-MM-DD`: the day in ATLANTIC time
   * (`network.atlantic_day`; migration 0005), not the UTC day. See `./stored-day.ts`.
   */
  readonly addedOn: string;
}

/** Everything the one dashboard shows (I1: the whole programme, with no control on a blocker). */
export interface StaffDashboardView {
  /** The time the numbers were read: `ctx.clock.now()`. */
  readonly asOf: Date;
  readonly totals: StaffTotals;
  /** Every blocker of the programme, open ones first, then newest first. */
  readonly blockers: readonly StaffBlockerRow[];
  /** The topics and subtopics waiting off the main list, oldest first (30 Nov). */
  readonly addedTopics: readonly StaffAddedTopic[];
}

// ---------------------------------------------------------------------------------------------
// A blocker's page, for the staff role only (Laura 20 Nov, L2): /staff/blockers/<blockerId>
// ---------------------------------------------------------------------------------------------

/** Input of `getStaffBlocker`. */
export interface GetStaffBlockerInput {
  readonly blockerId: string;
}

/**
 * One blocker as Volta staff read it: its facts exactly as its dashboard row has them, plus each
 * reply's words and each call offer's details (L2). The view itself is read; the page's staff
 * controls (I5, E14) send their own Server Actions.
 *
 * STAFF ONLY. A coach keeps the dashboard and is never given this view (privacy rule 4).
 */
export interface StaffBlockerView {
  /** The time the page was read: `ctx.clock.now()`. */
  readonly asOf: Date;
  /** The same row the dashboard shows for this blocker. */
  readonly blocker: StaffBlockerRow;
  /** Every reply on it, with its words, oldest first. */
  readonly replies: readonly ReplyInFull[];
  /** Every call offer on it, with what it says, oldest first. */
  readonly callOffers: readonly CallOfferInFull[];
  /** The two numbers of the "deleted" wording (G5; spec 08 P2). */
  readonly retention: HelpTextRetention;
  /** "Who to ask next" (E14): the name on the blocker, and who can be named. */
  readonly askNext: StaffAskNextView;
}

// ---------------------------------------------------------------------------------------------
// "Who to ask next" on a blocker's page, for the staff role only (E14; Preksha, 11 Dec)
// ---------------------------------------------------------------------------------------------

/** Who is named for a blocker, by whom and when. */
interface StaffNamedFounderFacts {
  /** The founder who is named, with their company. */
  readonly founder: FounderIdentity;
  /** The member of Volta staff who named them, or the wording for one the OS no longer knows. */
  readonly namedByName: string;
  readonly namedAt: Date;
}

/**
 * The name on a blocker, as its page shows it to Volta staff (E14).
 * - `waiting`: the next weekly email asks this founder, and the automatic match is off for the
 *   blocker. `lastNotSent` says why the last weekly run could not ask them, or is null.
 * - `sent`: the ask went out at `sentAt`. The name is used up; another founder can be named.
 */
export type StaffNamedFounder =
  | (StaffNamedFounderFacts & {
      readonly state: 'waiting';
      readonly lastNotSent: StaffAskNotSent | null;
    })
  | (StaffNamedFounderFacts & { readonly state: 'sent'; readonly sentAt: Date });

/**
 * The "Who to ask next" part of a blocker's page (E14).
 * - `not_available`: no founder can be named for this blocker, and why: it is shared with Volta
 *   only (E9), or it is closed.
 * - `available`: the name on the blocker, if any, and every founder who can be named, sorted by
 *   company, then name: each has the Founders Circle and is not of the blocker's company.
 *
 * STAFF ONLY, as the whole view is: an asker never learns who was asked (spec 03 R15).
 */
export type StaffAskNextView =
  | { readonly kind: 'not_available'; readonly reason: 'only_volta' | 'closed' }
  | {
      readonly kind: 'available';
      readonly named: StaffNamedFounder | null;
      readonly candidates: readonly FounderIdentity[];
    };

// ---------------------------------------------------------------------------------------------
// Topics and subtopics waiting off the main list: add to the list, rename or merge, for the
// staff role only (D5, D6; L5; 30 Nov, migration 0015)
// ---------------------------------------------------------------------------------------------

/** A topic's two names: the topic (broad) and the subtopic (specific). */
export interface TopicNames {
  readonly broadName: string;
  readonly specificName: string;
}

/**
 * The blocker an added topic came from: the earliest blocker posted under it (D4: this is worked
 * out for staff, never stored on the topic, which every founder can read).
 */
export interface TopicSourceBlocker {
  readonly blockerId: string;
  /** The headline as shared with Volta. Staff read every blocker, Only Volta ones included. */
  readonly headline: string;
  /** The founder who posted it, with their company. */
  readonly asker: FounderIdentity;
  readonly sharingChoice: SharingChoice;
  readonly postedAt: Date;
}

/**
 * One row of `network.topics` that waits off the main list (active, not listed): a topic or
 * subtopic a founder typed, or a subtopic the AI step offered and the founder kept. Staff add it
 * to the list, rename it or merge it; leaving it as it is keeps it waiting.
 */
export interface AddedTopicForReview {
  /** Its topic (`broadName`) and subtopic (`specificName`), as named now. */
  readonly topic: TopicRef;
  /**
   * The day it was added with its blocker, as `YYYY-MM-DD`: the day in ATLANTIC time
   * (`network.atlantic_day`; migration 0005), not the UTC day. See `./stored-day.ts`.
   */
  readonly addedOn: string;
  /**
   * The blocker it came from. Null when no blocker sits under it (a topic seeded as "added", or
   * one whose only blockers were in a database that was reset).
   */
  readonly cameFrom: TopicSourceBlocker | null;
  /** How many blockers use it now, open or closed: what a merge would move. */
  readonly blockerCount: number;
}

/**
 * The subtopics waiting under ONE topic of the main list: a part of the subtopic pile (30 Nov).
 */
export interface SubtopicPileGroup {
  /** The topic of the main list they sit under, spelt as the main list spells it. */
  readonly broadName: string;
  /** Never empty. The most-used first (`blockerCount`), then the oldest first. */
  readonly subtopics: readonly AddedTopicForReview[];
}

/**
 * One change already made to a topic, from `network.topic_changes`: who, when, from, to.
 * - `renamed`: `from` and `to` are the names before and after.
 * - `merged`: `from` is the topic that was merged away and `into` the topic its rows moved to,
 *   both named as they were then.
 * - `listed`: added to the main list by Volta staff (30 Nov); `topic` is its names then.
 */
export type TopicChange =
  | {
      readonly kind: 'renamed';
      readonly topicId: string;
      readonly from: TopicNames;
      readonly to: TopicNames;
      /** The staff member's name, or the wording for one the OS no longer knows. */
      readonly changedByName: string;
      readonly changedAt: Date;
    }
  | {
      readonly kind: 'merged';
      readonly topicId: string;
      readonly from: TopicNames;
      readonly intoTopicId: string;
      readonly into: TopicNames;
      readonly changedByName: string;
      readonly changedAt: Date;
    }
  | {
      readonly kind: 'listed';
      readonly topicId: string;
      readonly topic: TopicNames;
      readonly changedByName: string;
      readonly changedAt: Date;
    };

/**
 * The two topic sections of `/staff/dashboard`, "New topics" and "Subtopic pile", and the record
 * of changes under them, for the staff role (D5, D6; L5; 30 Nov). Every list is empty for anyone
 * who is not staff.
 *
 * A waiting row whose topic (broad name) is a topic of the main list ("Something else" aside) is
 * a subtopic of the pile; any other waiting row is a new topic. Rows on the main list are in
 * neither.
 */
export interface AddedTopicsReview {
  /** Waiting rows whose topic is not on the main list: for Laura's approval. Oldest first. */
  readonly newTopics: readonly AddedTopicForReview[];
  /** Waiting subtopics of main-list topics, grouped in the main list's order of topics. */
  readonly subtopicPile: readonly SubtopicPileGroup[];
  /** Additions to the list, renames and merges already made, newest first. */
  readonly changes: readonly TopicChange[];
}

/** Input of `listAddedTopic`. */
export interface ListAddedTopicInput {
  /** The waiting topic or subtopic to add to the main list. */
  readonly topicId: string;
}

/** What `listAddedTopic` gives back. */
export interface AddedTopicListed {
  readonly topicId: string;
  /** False for a repeat: it was on the list already, and nothing was logged. */
  readonly wasListed: boolean;
}

/** Input of `renameAddedTopic`. Both names are sent, as the form shows both. */
export interface RenameAddedTopicInput {
  readonly topicId: string;
  /** 1 to 80 characters after trimming. A current broad topic's name, or a new one (D2). */
  readonly broadName: string;
  /** 1 to 80 characters after trimming. No other topic may have it (D3). */
  readonly specificName: string;
}

/** What `renameAddedTopic` gives back. */
export interface AddedTopicRenamed {
  /** The topic as it is now named. Its id is unchanged. */
  readonly topic: TopicRef;
  /** False for a repeat: it already had exactly these names, and nothing was logged. */
  readonly changed: boolean;
}

/** Input of `mergeAddedTopic`. */
export interface MergeAddedTopicInput {
  /** The added topic to merge away. */
  readonly topicId: string;
  /**
   * The active topic everything moves to. The form offers the main list, "Something else"
   * included; the database takes any active topic.
   */
  readonly intoTopicId: string;
}

/** What `mergeAddedTopic` gives back. Numbers only. */
export interface AddedTopicMerged {
  readonly topicId: string;
  readonly intoTopicId: string;
  /** False for a repeat: this merge had already been made, and nothing moved. */
  readonly wasMerged: boolean;
  /** Blockers moved to the other topic, open and closed, with their shared parts. */
  readonly blockersMoved: number;
  readonly sharedAnswersMoved: number;
  readonly beenThereMoved: number;
  /** Been-there records dropped because the founder had one under both topics (one is kept). */
  readonly beenThereDropped: number;
}

// ---------------------------------------------------------------------------------------------
// The flag check (I2)
// ---------------------------------------------------------------------------------------------

/**
 * What staff are told about, once each. The words in `flags_sent.kind`. The first three are the
 * daily flag check's; `weekly_summary` (I7; migration 0022) is the weekly summary's claim of its
 * week, whose subject is the ISO week.
 */
export type FlagKind = 'blocker_open_too_long' | 'new_topic' | 'digest_missed' | 'weekly_summary';

/**
 * What one run of the daily flag check did. Numbers only (privacy rule 6): this is what is kept
 * in `job_runs.counts`.
 */
export interface FlagCheckCounts {
  /** Blockers flagged in this run for being open 30 days or more. */
  readonly blockersFlagged: number;
  /**
   * New topics waiting for Volta staff that this run told them about, each once, with the
   * blocker it came from (L5; 30 Nov). Subtopics of the pile are counted in the email, never
   * flagged one by one, so they are not in this number.
   */
  readonly newTopicsFlagged: number;
  /** 1 when this run reported a weekly digest that did not run, else 0. */
  readonly digestsMissedFlagged: number;
  /** Flag emails handed to the email connection: one per staff member, or 0 with nothing new. */
  readonly emailsSent: number;
  /** Hand-overs that failed, or staff the sender knows no address for. */
  readonly emailsFailed: number;
}

// ---------------------------------------------------------------------------------------------
// The weekly summary for Volta (I7)
// ---------------------------------------------------------------------------------------------

/**
 * What one run of the weekly summary did. Numbers only (privacy rule 6): this is what is kept in
 * `job_runs.counts`.
 */
export interface StaffWeeklySummaryCounts {
  /**
   * 1 when this run sent the week's summary. 0 when it sent nothing: the off switch is set, the
   * week's summary was sent already, or the email reached nobody (the claim was given back).
   */
  readonly summariesSent: number;
  /** Blockers open 30 days or more that the summary told Volta about. 0 when none was sent. */
  readonly blockersOpenTooLong: number;
  /** New topics waiting off the main list that the summary listed. 0 when none was sent. */
  readonly newTopicsWaiting: number;
  /**
   * Summary emails handed to the email connection: 1 for the address in the app's settings, or
   * one per staff member when none is set.
   */
  readonly emailsSent: number;
  /** Hand-overs that failed, or staff the sender knows no address for. */
  readonly emailsFailed: number;
}

// ---------------------------------------------------------------------------------------------
// The pilot list (I3)
// ---------------------------------------------------------------------------------------------

/** One founder the network is switched on for. */
export interface PilotMember {
  readonly founder: FounderIdentity;
  readonly addedAt: Date;
}

/** Input of `setPilotMembership`. */
export interface SetPilotMembershipInput {
  /** The founder's sign-in id. */
  readonly personId: string;
  /** True to switch the network on for them, false to switch it off. */
  readonly isOnPilot: boolean;
}

/**
 * One company the network is switched on for first. Known by name only (see
 * `launch-companies.ts`).
 */
export interface LaunchCompany {
  /** The name as Volta gave it. */
  readonly name: string;
  /** Other spellings the OS may store the company under. */
  readonly alsoKnownAs?: readonly string[];
}

/**
 * What `switchOnLaunchCompanies` did for one launch company: `not_found` when the OS holds
 * no company of that name, `no_founders` when it does and nobody of it can sign in, otherwise
 * `switched_on`.
 */
export type LaunchCompanyStatus = 'switched_on' | 'no_founders' | 'not_found';

/** One line of the launch report. Names of companies and counts only: never a person. */
export interface LaunchCompanyOutcome {
  readonly name: string;
  readonly status: LaunchCompanyStatus;
  /**
   * How many companies of the OS are stored under this name or one of its other spellings. 0 for
   * `not_found`, 1 as a rule. More than 1 means two different companies share the name: all of
   * them were switched on and their founders are counted together, so check that each is meant.
   */
  readonly companiesMatched: number;
  /** Founders of the matched companies who can sign in. */
  readonly founders: number;
  /** How many of them this run put on the pilot list. The rest were on it already. */
  readonly foundersAdded: number;
}

/** What `setPilotMembership` gives back. */
export interface PilotMembershipChange {
  readonly personId: string;
  readonly isOnPilot: boolean;
  /** False for a repeat: the founder was already on, or already off, the list. */
  readonly changed: boolean;
}
