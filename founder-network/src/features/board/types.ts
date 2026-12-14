/**
 * The board's domain types (F5, F6, F12, F13; spec 01 a.4; spec 03; ASSUMPTIONS F1 to F7).
 *
 * The board is what a founder sees of OTHER founders: their shared blockers ("How can I help?"),
 * the "What helped?" lines they chose to share ("Find help"), and the founders who are listed
 * with their consent ("Founder directory"). It also keeps a founder's own list of topics they have been
 * through.
 *
 * Privacy rules 1 and 2 are built into these types. A card for another founder is read from
 * `network.shared_blockers` and so has NO company id, NO founder id, NO original text and NO
 * instant (G16): a name is present only inside `BlockerAuthor` of kind `named`.
 */

import type { Topic } from '@/features/topics';

/**
 * A topic as it is written on a card: "Broad › Specific". The one label type every feature uses
 * for a topic that is already on a saved record. A full `Topic` can be used wherever a `TopicRef`
 * is asked for.
 */
export type TopicRef = Pick<Topic, 'id' | 'broadName' | 'specificName'>;

/**
 * The three tabs of the network page, as the words of its `?tab=` address (spec 01 P-1; F5):
 * `help` is "How can I help?" (the tab that is open when no word or an unknown word is given),
 * `find` is "Find help" (with `&topic=<topic id>` to pre-set the topic: spec 03 R37, R45), and
 * `directory` is "Founder directory".
 *
 * Every feature that links to the network page writes these words
 * (`phase2-build-kit/CONTRACTS.md`, "Addresses").
 */
export type NetworkTab = 'help' | 'find' | 'directory';

/**
 * Who posted a shared blocker, as another founder may see it (privacy rule 2).
 *
 * `named` exists only for a blocker shared "with my name and company"; name and company always
 * go together (spec 01 S-1). For `unnamed` there is nothing to show but "a founder (name not
 * shared)", and nothing in the data to find out more.
 */
export type BlockerAuthor =
  | { readonly kind: 'named'; readonly fullName: string; readonly companyName: string }
  | { readonly kind: 'unnamed' };

/** One other founder's shared, open blocker, as a card on "How can I help?" (spec 03 R24). */
export interface SharedBlockerCard {
  /** Opaque and random. Leads to `/network/board/<blockerId>`. */
  readonly blockerId: string;
  readonly headline: string;
  /** The "Would help" line, or null when the blocker has none. */
  readonly wouldHelp: string | null;
  readonly topic: TopicRef;
  readonly author: BlockerAuthor;
  /** The day (UTC) it was shared, as `YYYY-MM-DD`. A day, never an instant (G16). */
  readonly sharedOn: string;
}

/**
 * A card as the "How can I help?" board holds it: the card, and the blocker's wording as it was
 * shared, which the board's search reads (Preksha, 11 Dec: a typed word that meets the blocker's
 * description brings the card up). The card still shows the headline; the wording is what the
 * same founder reads on the card's own page (`/network/board/<blockerId>`), so it is nothing
 * they could not already open. The weekly email's cards do not carry it.
 */
export interface HelpBoardCard extends SharedBlockerCard {
  /** The blocker's wording as posted (`shared_blockers.wording`). Never the original text. */
  readonly wording: string;
}

/**
 * The "How can I help?" tab for one founder (F1).
 *
 * `beenThere` is the "You've been there" group: blockers whose SPECIFIC topic the viewer has been
 * through, newest day first. `rest` is every other shared blocker, newest day first. Within a day
 * the order is by blocker id, which is stable and says nothing (G16). The founder's own company's
 * blockers are in neither. There is no group for blockers without a reply and no filter (spec 03
 * R22, R27).
 *
 * The number on the tab, on the menu item and on the dashboard card is `beenThere.length` (F2).
 * A card in `beenThere` has no "I've been through this" button; a card in `rest` has (spec 03
 * R26).
 */
export interface HelpBoard {
  readonly beenThere: readonly HelpBoardCard[];
  readonly rest: readonly HelpBoardCard[];
}

/** How a founder came to have been through a topic. The words in `been_there.source`. */
export type BeenThereSource = 'solved' | 'replied' | 'tapped';

/** One topic on a founder's own been-there list, as Settings shows it (spec 03 R4). */
export interface BeenThereTopic {
  readonly topic: TopicRef;
  /** Every way they came to it, strongest first (solved, replied, tapped: E5). Never empty. */
  readonly sources: readonly BeenThereSource[];
  /** When the earliest of those happened. */
  readonly since: Date;
}

/** Input of `tapBeenThere`: "I've been through this" on one board card. */
export interface TapBeenThereInput {
  readonly blockerId: string;
}

/** What `tapBeenThere` gives back. */
export interface BeenThereTapResult {
  /** The topic now on the founder's list. */
  readonly topic: TopicRef;
  /** False when they had already tapped a card on this topic (the first record is kept). */
  readonly wasNew: boolean;
}

/** Input of `removeBeenThere`: take one topic off my list (Settings). */
export interface RemoveBeenThereInput {
  readonly topicId: string;
}

/** What `removeBeenThere` gives back. */
export interface BeenThereRemoval {
  /** How many records went: one per source the founder had for the topic. 0 for a repeat. */
  readonly removedCount: number;
}

/**
 * One "What helped?" line a founder chose to share (spec 01 K-1).
 *
 * It carries no founder, company or blocker: the drafts show no name on an answer.
 */
export interface SharedAnswer {
  /** The answer's own id (the outcome's). Opaque; for list keys only. */
  readonly answerId: string;
  readonly whatHelped: string;
  readonly topic: TopicRef;
  /** The day (UTC) it was shared, as `YYYY-MM-DD` (G16). */
  readonly sharedOn: string;
}

/**
 * "This helped" on one answer, as the founder looking at Find help may see it (Preksha, 30 Nov;
 * ASSUMPTIONS F7).
 *
 * `count` is how many founders marked the answer. Who they are is never carried: the database
 * gives a number per answer and nothing else (`0017_answer_helped_marks.sql`).
 * - `can_mark`: another company's answer. The founder may press "This helped";
 *   `isMarkedByMe` says whether their own mark is on it.
 * - `own_company`: an answer from the founder's own company. They see the count, and no button.
 */
export type AnswerHelpfulMarks =
  | { readonly kind: 'can_mark'; readonly count: number; readonly isMarkedByMe: boolean }
  | { readonly kind: 'own_company'; readonly count: number };

/** One answer as Find help lists it: the answer, and its "This helped" marks (F7). */
export interface FindHelpAnswer extends SharedAnswer {
  readonly helpful: AnswerHelpfulMarks;
}

/** What Find help shows (`listAnswersForFindHelp`). */
export interface FindHelpList {
  /** Every shared answer, newest day first (F4), up to `MAX_ANSWERS_FOR_FIND_HELP`. */
  readonly answers: readonly FindHelpAnswer[];
  /** The subtopic of the address's `?topic=`, or null. Null too when it is not on the list. */
  readonly topic: Topic | null;
}

/** Input of `markAnswerHelpful`: "This helped" pressed on one answer in Find help (F7). */
export interface MarkAnswerHelpfulInput {
  /** The answer's own id (`SharedAnswer.answerId`). */
  readonly answerId: string;
  /**
   * The state the founder wants: true puts their mark on, false takes it off. Never "toggle",
   * so a second press, or a request sent twice, ends where the founder left it.
   */
  readonly isHelpful: boolean;
}

/** What `markAnswerHelpful` gives back: the answer's marks as they now stand. */
export interface AnswerHelpfulMarkSaved {
  readonly answerId: string;
  /** Whether the founder's own mark is on the answer now. */
  readonly isMarkedByMe: boolean;
  /** How many founders have marked the answer now, the founder included. */
  readonly count: number;
}

/** Input of `searchSharedAnswers`: the "Find help" tab (spec 01 P-9). */
export interface SearchSharedAnswersInput {
  /** What the founder typed in the search box, or null for no words. */
  readonly query: string | null;
  /** The topic filter (`?topic=` on the page), or null for every topic. */
  readonly topicId: string | null;
}

/** What `searchSharedAnswers` finds. */
export interface SharedAnswerSearch {
  /** Newest day first (F4). At most 50. */
  readonly answers: readonly SharedAnswer[];
  /** The topic the search is filtered to, or null. Null too when `topicId` is not on the list. */
  readonly topic: Topic | null;
}

/** Input of `listBestAnswersForTopics`. */
export interface BestAnswersInput {
  /** The specific topics of a founder's own open blockers. */
  readonly topicIds: readonly string[];
}

/** The best two shared answers on one specific topic (F4; spec 03 R36, R43). */
export interface BestAnswersForTopic {
  readonly topicId: string;
  /** One or two answers, newest first. A topic with none is left out of the list altogether. */
  readonly answers: readonly SharedAnswer[];
}

/**
 * One listed founder of a company in the Founder directory (F6): a founder on Volta's consent
 * list who has not switched themselves off, or one who switched themselves on.
 */
export interface DirectoryFounder {
  readonly fullName: string;
  /** Their photo: a site path (`/...`) or an https address. Null when they gave none. */
  readonly photoUrl: string | null;
}

/**
 * One company in the Founder directory, with its listed founders (F6; spec 01 P-10; Preksha,
 * 30 Nov: the company card, which departs from Laura 20 Nov, L4, "name and company ... nothing
 * more detailed").
 *
 * Each detail is there only when the company gave it (null otherwise), so a card shows what
 * was given and nothing in place of the rest. No id, consent answer, choice or email address
 * is carried: the entry goes to the browser as it is.
 */
export interface DirectoryEntry {
  readonly companyName: string;
  /** What the company does, when the company chose to show it in the directory; else null. */
  readonly companyDescription: string | null;
  /** The company's logo: a site path (`/...`) or an https address; null when not given. */
  readonly logoUrl: string | null;
  /** The company's website, an https address; null when not given. */
  readonly websiteUrl: string | null;
  /** The company's listed founders, by name. Never empty: a company with none is not listed. */
  readonly founders: readonly DirectoryFounder[];
}

/** Input of `findSharedBlockersForJob`. */
export interface SharedBlockersForJobInput {
  readonly blockerIds: readonly string[];
}

/** What the "Founders Circle" menu item shows (C4). */
export interface NetworkMenuItemView {
  /** Where the item leads: `/network`. */
  readonly href: string;
  /** F2: the size of the "You've been there" group. The badge is not shown for 0. */
  readonly beenThereCount: number;
}
