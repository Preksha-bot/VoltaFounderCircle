/**
 * The blockers feature's domain types (F1, F3, F4, F11; connections C3 and C4; spec 01 a.3, a.4;
 * spec 02; spec 08 A3; ASSUMPTIONS B1 to B14, B18, B19, I5).
 *
 * A blocker belongs to a company and is posted by one of its founders. Everything here is about
 * a founder's OWN company's blockers: the row rules let a founder read `network.blockers` for
 * their own company only (B14). What other founders see of a blocker is the board feature's.
 *
 * The lock (B12) is built into these types: no input here can change a posted blocker's wording,
 * headline, topic or audience. The only things that can be done to a posted blocker are to give
 * it a status and to take it down, which removes it (B18).
 */

import type { SharedAnswer, TopicRef } from '@/features/board';
import type { DidYouTalkQuestion, FounderIdentity } from '@/features/help';
import type {
  Anonymity,
  TidiedBlocker,
  TidySource,
  TopicCertainty,
  TopicSetBy,
} from '@/features/tidy';
import type { TopicGroup } from '@/features/topics';

// ---------------------------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------------------------

/** Who sees a blocker. Chosen once, on the preview card (B1, B12). `blockers.sharing_choice`. */
export type SharingChoice = 'with_name' | 'without_name' | 'volta_only';

/** How a blocker ended (spec 01 B-6, B-7). The words in `outcomes.final_status`. */
export type FinalStatus = 'solved' | 'solved_with_help' | 'no_longer_priority';

/** Where a blocker is now: open, or how it ended. The words in `blockers.status`. */
export type BlockerStatus = 'open' | FinalStatus;

/**
 * One of the four status buttons (spec 01 B-6). "Still stuck" keeps the blocker open; the other
 * three close it for good. The words in `blocker_status_log.status`.
 */
export type StatusTap = 'still_stuck' | FinalStatus;

/**
 * Who gave a blocker its final status: a founder of its company, or Volta staff (I5). The words
 * in `outcomes.closed_by_role`.
 */
export type ClosedBy = 'founder' | 'staff';

// ---------------------------------------------------------------------------------------------
// Parts shared by several screens
// ---------------------------------------------------------------------------------------------

/** The cap of 4 open blockers per company, as a screen needs it (B10; spec 02 D1). */
export interface BlockerSlots {
  /** How many of the company's blockers are open now, Only Volta ones included. */
  readonly openCount: number;
  /** The cap: 4. */
  readonly maxOpen: number;
  /** `maxOpen - openCount`, never below 0. At 0 the box is replaced by the cap message. */
  readonly remaining: number;
}

/**
 * "Where it stands": the line under a founder's own open blocker (spec 01 P-2; E11).
 *
 * - `only_volta`: not shared with founders, so nobody is asked (E9) and nothing is waited for.
 * - `waiting`: "Waiting for a founder who's been through this".
 * - `asked`: "Asked N founders who've been through this. Waiting for a reply.", with the real
 *   count (`blockers.asks_sent_count`): 1 after the first week's ask, 2 after the second (E1, E4:
 *   two founders per blocker over the month, one at a time; Laura 20 Nov, L3). The count is all
 *   the asker ever sees of the asks (spec 03 R15, R17).
 * - `has_help`: the number of replies and call offers received.
 */
export type BlockerStanding =
  | { readonly kind: 'only_volta' }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'asked'; readonly askedCount: number }
  | { readonly kind: 'has_help'; readonly replyCount: number; readonly callOfferCount: number };

// ---------------------------------------------------------------------------------------------
// The network page: the founder's own open blockers
// ---------------------------------------------------------------------------------------------

/** One of the founder's company's open blockers, as a card at the top of the network page. */
export interface MyOpenBlockerCard {
  readonly blockerId: string;
  readonly topic: TopicRef;
  readonly sharingChoice: SharingChoice;
  readonly headline: string;
  readonly standing: BlockerStanding;
  /** When it was posted: "Shared today". The company's own blocker, so an instant is fine. */
  readonly postedAt: Date;
  /**
   * F4, spec 03 R36 to R43: the best two shared answers on the same specific topic, from
   * `board.listBestAnswersForTopics`. Empty when the topic has none: the card then shows nothing
   * extra, no label and no link (spec 03 R38). Shown for an Only Volta blocker too (R40).
   */
  readonly bestAnswers: readonly SharedAnswer[];
}

/** Everything the top of the network page shows (spec 01 P-1, parts 1 to 3). */
export interface MyOpenBlockersSectionView {
  /** Newest first. At most 4. */
  readonly cards: readonly MyOpenBlockerCard[];
  /** For "+ Add blocker (N)", shown only while `remaining` is above 0. */
  readonly slots: BlockerSlots;
  /**
   * The instant the view was loaded, from `ctx.clock.now()`: what "Shared today" and "Shared 2
   * days ago" are counted from (spec 01 P-2, b.1). The component has no context and must not
   * call `new Date()`: the prototype's clock can be moved (J5).
   */
  readonly now: Date;
}

// ---------------------------------------------------------------------------------------------
// One blocker of the founder's own: /network/blockers/[blockerId], and past blockers
// ---------------------------------------------------------------------------------------------

/** How a blocker ended, as its own company sees it (spec 01 P-5). */
export interface BlockerOutcome {
  readonly finalStatus: FinalStatus;
  readonly closedAt: Date;
  /** Who helped, if the founder said. Null otherwise. */
  readonly helpedByName: string | null;
  /** The "What helped?" line, or null. */
  readonly whatHelped: string | null;
  /** Whether that line was shared with founders. False when there is no line. */
  readonly isWhatHelpedShared: boolean;
  /** I5: `staff` when Volta's team closed it; the screens then say so. Else `founder`. */
  readonly closedBy: ClosedBy;
}

/** One of the founder's company's blockers, opened (spec 01 P-3, b.2). */
export interface MyBlockerView {
  readonly blockerId: string;
  readonly topic: TopicRef;
  readonly sharingChoice: SharingChoice;
  readonly headline: string;
  /** The wording as posted. There is no edit control anywhere (B12). */
  readonly wording: string;
  readonly wouldHelp: string | null;
  readonly postedAt: Date;
  readonly status: BlockerStatus;
  /** Null exactly while the blocker is open. */
  readonly standing: BlockerStanding | null;
  /** Null exactly while the blocker is open. A closed blocker shows this and no conversation. */
  readonly outcome: BlockerOutcome | null;
  /**
   * The "Who helped?" choices for "Solved with a founder's help": every founder who replied or
   * offered a call on it (F11). May be empty: the status can still be given without naming one.
   */
  readonly helpers: readonly FounderIdentity[];
}

/** Input of `getMyBlocker`. */
export interface GetMyBlockerInput {
  readonly blockerId: string;
}

/**
 * One ended blocker on the "Past blockers" page.
 *
 * Spec 01 P-5: it shows ONLY the headline and topic, the final status, when it closed, who helped
 * (if the founder said) and their "What helped?" line. There is no field for a reply, a call
 * offer or a count of either: no conversation appears there (B13).
 *
 * B19: the page lists a blocker for 6 months after it closed. A blocker that was taken down is
 * never listed: it is gone (B18).
 */
export interface PastBlocker {
  readonly blockerId: string;
  readonly headline: string;
  readonly topic: TopicRef;
  readonly outcome: BlockerOutcome;
}

// ---------------------------------------------------------------------------------------------
// The monthly update's blocker section (C3) and the add-a-blocker page
// ---------------------------------------------------------------------------------------------

/** One blocker "Still open from before", as the monthly form lists it (spec 02 A1.6, B1). */
export interface OpenBlockerOnForm {
  readonly blockerId: string;
  readonly headline: string;
  readonly topic: TopicRef;
  /** For "(since Oct)". */
  readonly postedAt: Date;
  /**
   * Spec 01 B-8: true when it has had no status tap for this update's month, so one tap is
   * required before the update can be submitted. False when it already had one; the buttons are
   * still there (spec 01 B-2).
   */
  readonly needsStatusTap: boolean;
  /** The "Who helped?" choices (F11). */
  readonly helpers: readonly FounderIdentity[];
}

/**
 * Everything the blocker section of the monthly update shows on the form, before its button is
 * pressed (spec 02 B1). The button reads "Next" when the founder typed a new blocker and "Submit"
 * when they did not (B2; Laura 20 Nov, L1): that is the component's to work out from its boxes.
 */
export interface BlockersFormView {
  /** The update's month, `YYYY-MM`, as the host form gave it. */
  readonly updateMonth: string;
  /** Oldest first. */
  readonly openBlockers: readonly OpenBlockerOnForm[];
  readonly slots: BlockerSlots;
}

/** Input of `getBlockersFormSection`. */
export interface GetBlockersFormInput {
  /** The month of the update being written, `YYYY-MM`. The host form decides it (C3). */
  readonly updateMonth: string;
}

/**
 * Everything the add-a-blocker page (`/network/blockers/new`) shows on its form. Its button
 * always reads "Next": the page only ever adds a blocker, and "Submit" is under the cards (B2).
 */
export interface AddBlockerView {
  readonly slots: BlockerSlots;
}

// ---------------------------------------------------------------------------------------------
// The preview (saves nothing)
// ---------------------------------------------------------------------------------------------

/** One "Anything new?" box as the founder left it. */
export interface BlockerBoxInput {
  /** Made in the page; it only ties a card back to its box. */
  readonly boxId: string;
  /** What the founder typed, 1 to 2,000 characters after trimming (B8). */
  readonly text: string;
}

/** Input of `previewBlockers`. */
export interface PreviewBlockersInput {
  /** The non-empty boxes, in the order they are on the form. 1 to 4. */
  readonly boxes: readonly BlockerBoxInput[];
  /**
   * Open blockers the founder has just given a FINAL status on this same form. Each frees a slot
   * that a new blocker in the same update can use (the save applies status taps first). Empty on
   * the add-a-blocker page.
   */
  readonly closingBlockerIds: readonly string[];
}

/**
 * One box's preview: what the tidy step made of it, for the blockers builder to turn into card
 * state. A box that holds two problems carries both versions, so "Keep as one blocker" needs no
 * second request (B9).
 */
export interface PreviewCard {
  readonly boxId: string;
  readonly source: TidySource;
  /** The box as one card. */
  readonly asOne: TidiedBlocker;
  /**
   * The box as two cards (B9), or null: when it holds one problem, or when two cards would not
   * fit under the cap (it then stays one, with no offer).
   */
  readonly split: readonly [TidiedBlocker, TidiedBlocker] | null;
}

/** What `previewBlockers` gives back. Nothing of it has been saved (privacy rule 5). */
export interface BlockersPreview {
  /** One per box that holds a blocker, in the order of the boxes. */
  readonly cards: readonly PreviewCard[];
  /** Boxes whose text is not a blocker ("Nothing to share"): they get no card (spec 06 B1). */
  readonly notABlockerBoxIds: readonly string[];
  /** The list behind "Change": the broad topics, their specific topics, "Something else" last. */
  readonly topicGroups: readonly TopicGroup[];
  /** How many new blockers the company can post now, counting `closingBlockerIds` as closed. */
  readonly slotsForNewBlockers: number;
}

// ---------------------------------------------------------------------------------------------
// The final save
// ---------------------------------------------------------------------------------------------

/** The topic a card was finished with. */
export type ChosenTopic =
  /** A topic on the list: the one the tidy step placed, one of its guesses, or one from "Change". */
  | {
      readonly kind: 'listed';
      readonly topicId: string;
      /**
       * `ai` when it is the topic the tidy step placed and the founder left it; `rules` when it is
       * one of the word rules' guesses (`guessedBy: 'rules'`); `founder` for anything else.
       */
      readonly setBy: TopicSetBy;
    }
  /**
   * The new topic the tidy step offered, accepted as it was. Only its signed `offerToken` is
   * sent: the server reads the names from the token, never from the page.
   */
  | { readonly kind: 'offered_new'; readonly offerToken: string }
  /**
   * 30 Nov (Preksha): a topic or subtopic the founder typed after choosing "Something else".
   * `topicName` is a topic (broad topic) of the main list, and then `subtopicName` is the new
   * subtopic under it and is required; or it is a new topic, and then `subtopicName` may be null
   * (the topic is then its own subtopic). Saved with the blocker and its heading at once; not on
   * the main list until Volta staff add it.
   */
  | {
      readonly kind: 'typed';
      readonly topicName: string;
      readonly subtopicName: string | null;
    };

/** One new blocker, exactly as the founder left it on its preview card (spec 02 A6.10). */
export interface NewBlockerInput {
  /** Made in the page with `crypto.randomUUID()`; a second press makes no copy (spec 08 S9). */
  readonly id: string;
  /** The card's `ownWords`: what the founder typed for this blocker, 1 to 2,000 characters. */
  readonly originalText: string;
  /** As left on the card, 1 to 120 characters. */
  readonly headline: string;
  /** As left on the card: the suggested wording, an edited one, or the founder's own words. */
  readonly wording: string;
  /** The card's "We took out" list, as kinds of thing. */
  readonly tookOut: readonly string[];
  /** As left on the card, up to 200 characters; null or blank for none. */
  readonly wouldHelp: string | null;
  readonly topic: ChosenTopic;
  /** The card's `topicCertainty`, as the tidy step gave it. */
  readonly topicCertainty: TopicCertainty;
  /**
   * The tidy step's `anonymity` verdict on the wording being posted, or `not_checked` when the
   * founder changed that wording (their own words, or an edit by hand).
   */
  readonly anonymity: Anonymity;
  /** The card's `isPersonal`, as the tidy step gave it. */
  readonly isPersonal: boolean;
  /** Required: a card without a choice cannot be saved (B1; spec 02 A5.3). */
  readonly sharingChoice: SharingChoice;
}

/** What the founder said about how a blocker ended (spec 01 B-9; F11). */
export interface OutcomeInput {
  /** Who helped: one of the blocker's helpers, or null. Only with `solved_with_help`. */
  readonly helpedByPersonId: string | null;
  /** The optional "What helped?" line, up to 500 characters. Only with the two solved statuses. */
  readonly whatHelped: string | null;
  /** True to share that line with founders. Needs a line. */
  readonly shareWhatHelped: boolean;
}

/** One tap on a status button of an open blocker. */
export interface StatusTapInput {
  readonly blockerId: string;
  readonly status: StatusTap;
  /** Made in the page; makes a repeated "Still stuck" log once (spec 08 S9). */
  readonly tapId: string;
  /** With a final status: what the feedback card collected. Null with "Still stuck". */
  readonly outcome: OutcomeInput | null;
}

/** Input of `submitUpdateWithBlockers`: the monthly update's one final save (spec 08 S6). */
export interface SubmitUpdateInput {
  /** `YYYY-MM`. */
  readonly updateMonth: string;
  /**
   * The host form's own answers, by field name. They are passed through to the OS's "this update
   * is submitted" write untouched, inside the same save (C3; spec 08 S6, S7).
   */
  readonly updateAnswers: Readonly<Record<string, string>>;
  /** One per open blocker the founder tapped. Every blocker that needs a tap must have one. */
  readonly statusTaps: readonly StatusTapInput[];
  /** One per finished card. May be empty: an update with no new blocker is still an update. */
  readonly newBlockers: readonly NewBlockerInput[];
}

/**
 * Input of `postBlocker`: every finished card of the add-a-blocker page, in the order they are
 * shown. One typed box gives one card, or two when it held two problems (B9), and the page can
 * hold more than one box (spec 02 A1.3, A1.8), so the save takes them all at once.
 */
export interface PostBlockerInput {
  /** 1 to 4 cards (the cap, B10). Each id is unique within the list. */
  readonly blockers: readonly NewBlockerInput[];
}

/** One blocker the save accepted. */
export interface SavedBlocker {
  readonly blockerId: string;
  /** False when that id was already saved (a second press): nothing was written again. */
  readonly wasNew: boolean;
  /** The topic it was saved under: the listed one, or the new one now on the list. */
  readonly topic: TopicRef;
  /** True when this save added the topic to the shared list (D2, D3). */
  readonly topicWasAdded: boolean;
}

/** What `submitUpdateWithBlockers` gives back. */
export interface UpdateSubmitted {
  readonly savedBlockers: readonly SavedBlocker[];
  /** How many status taps changed something. A repeat counts as 0. */
  readonly statusTapsApplied: number;
  /**
   * False when a co-founder's update for this month was already in (J3). The blockers and status
   * taps WERE saved; the update's own answers were not, and the screen must say so (spec 08 S8).
   */
  readonly updateWasRecorded: boolean;
}

/** What `setBlockerStatus` gives back. */
export interface StatusTapResult {
  /** False for a harmless repeat. */
  readonly changed: boolean;
  /** The blocker's status now. */
  readonly status: BlockerStatus;
}

// ---------------------------------------------------------------------------------------------
// Taking a blocker down, Volta staff closing one, and the clean-up (B18, B19, I5)
// ---------------------------------------------------------------------------------------------

/** Input of `takeDownBlocker`. */
export interface TakeDownBlockerInput {
  readonly blockerId: string;
}

/** What `takeDownBlocker` gives back. */
export interface BlockerTakenDown {
  readonly blockerId: string;
  /**
   * True when this call removed the blocker. False when there was nothing to remove: a second
   * press, or (for a founder) a blocker that is not their company's.
   */
  readonly removed: boolean;
}

/** Input of `closeBlockerAsStaff`. */
export interface CloseBlockerAsStaffInput {
  readonly blockerId: string;
  readonly status: FinalStatus;
}

/** What `closeBlockerAsStaff` gives back. */
export interface BlockerClosedByStaff {
  readonly blockerId: string;
  /** False for a harmless repeat: the blocker already had this final status. */
  readonly changed: boolean;
  /** The blocker's status now. */
  readonly status: FinalStatus;
}

/** What the daily clean-up of closed blockers counted (`job_runs.counts`). Numbers only. */
export interface BlockerCleanupCounts {
  /** How many "No longer a priority" blockers were deleted, 6 months after they closed (B19). */
  readonly blockersDeleted: number;
}

// ---------------------------------------------------------------------------------------------
// The dashboard card (C4) and the weekly email
// ---------------------------------------------------------------------------------------------

/** One of the founder's own open blockers on the dashboard card. */
export interface DashboardBlockerLine {
  readonly blockerId: string;
  readonly headline: string;
  readonly standing: BlockerStanding;
}

/** Everything the Founders Circle's dashboard card shows (C4; spec 01 E-5; spec 03 R29). */
export interface NetworkDashboardCardView {
  /** F2: "N founders are stuck on something you've been through." Not shown for 0. */
  readonly beenThereCount: number;
  /** The company's open blockers. A reply or a call offer shows here at once (spec 04 M11, C8). */
  readonly openBlockers: readonly DashboardBlockerLine[];
  /** "Did you and … talk?" questions waiting for this founder (spec 04 C22). */
  readonly didYouTalkQuestions: readonly DidYouTalkQuestion[];
}

/** One open blocker that is waiting for a status, for part 4 of the weekly email. */
export interface BlockerAwaitingStatus {
  readonly blockerId: string;
  /** The founder who posted it: the one the email reminds. */
  readonly founderId: string;
  readonly headline: string;
  readonly postedAt: Date;
}

/** Input of `listOwnBlockerHeadlinesForJob`. */
export interface OwnBlockerHeadlinesInput {
  readonly blockerIds: readonly string[];
}

/**
 * A blocker's headline for an email to the founder who posted it ("1 reply on …", "Did you and …
 * talk?"). It is the founder's OWN headline, so it may be an Only Volta one. It must never be
 * put in an email to anyone but `founderId`: what another founder may see of a blocker comes from
 * `board.findSharedBlockersForJob`.
 */
export interface OwnBlockerHeadline {
  readonly blockerId: string;
  /** The founder who posted it: the only person this headline may be sent to. */
  readonly founderId: string;
  readonly headline: string;
  readonly isOpen: boolean;
}
