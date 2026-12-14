/**
 * The topic list's domain types (spec 02 A3, A4; spec 06 C1 to C4; ASSUMPTIONS D1 to D7).
 *
 * There is one shared list: a row per SPECIFIC topic, carrying the name of the BROAD topic it
 * sits under. A blocker is given a specific topic, and its broad topic follows from it (spec 06
 * C1). "Something else" is a topic like any other, marked as the catch-all (D7).
 *
 * In the app a broad topic is called the TOPIC and a specific topic the SUBTOPIC (Preksha,
 * 30 Nov): a founder picks a topic, then a subtopic under it.
 *
 * Laura's MAIN LIST is the rows marked `isListed`. A topic or subtopic a founder typed, or one
 * the AI step offered and the founder kept, is saved with the blocker but is not listed until
 * Volta staff add it (migration 0015). Founders and the AI step are offered the main list only.
 *
 * Volta staff can rename an added topic or merge it into another (D5, D6; Laura 20 Nov, L5).
 * That is the staff feature's: this feature only reads the list. A renamed topic keeps its id.
 * A merged topic stays on record as an inactive topic with nothing under it.
 */

/** Where a topic came from. Nothing records who or which blocker caused an added one (D4). */
export type TopicOrigin = 'starting_list' | 'added';

/** One specific topic of the shared list. */
export interface Topic {
  /** A readable slug, for example `finding-interviews`. It is what the AI step gives back. */
  readonly id: string;
  /** The broad topic it sits under, for example `Sales`. */
  readonly broadName: string;
  /**
   * Its own name, for example `First paying customer`. Unique ignoring capitals and spacing.
   * Staff can change an added topic's names (D6), so show the name as read, never a kept copy.
   */
  readonly specificName: string;
  /** One plain line saying what belongs here, or null. The AI step reads it (spec 06 C17). */
  readonly example: string | null;
  /**
   * False hides the topic from the list a founder picks from. A topic that staff merged into
   * another (D6) is inactive: its blockers, shared answers and been-there records moved to the
   * other topic, so nothing is shown under it any more.
   */
  readonly isActive: boolean;
  /** True for "Something else" only (D7). Read it through `isSomethingElse`. */
  readonly isCatchAll: boolean;
  /**
   * True when it is on Laura's main list: offered behind "Change" and to the AI step. False for
   * one a founder or the AI step added, until Volta staff add it to the list (30 Nov).
   */
  readonly isListed: boolean;
  readonly origin: TopicOrigin;
  /**
   * The day the topic joined the list, on the Atlantic calendar, as `YYYY-MM-DD`. A day and never an instant, on
   * purpose: an instant could tie an added topic to the blocker saved with it (D4, G16).
   */
  readonly addedOn: string;
}

/**
 * One topic of the starting list, as it is loaded into an empty list before launch
 * (`./starting-list.ts`). It becomes a `Topic` on Laura's main list with origin
 * `starting_list`.
 */
export interface StartingTopic {
  /** A readable slug, for example `finding-interviews`. */
  readonly id: string;
  /** The topic it sits under, for example `Sales`. */
  readonly broadName: string;
  /** The subtopic's own name. No two share one, ignoring capitals and spacing. */
  readonly specificName: string;
  /** One plain line saying what belongs here. The AI step reads it (spec 06 C17). */
  readonly example: string;
  /** True for "Something else" only (D7). */
  readonly isCatchAll: boolean;
  /** Its place in the list's fixed order. "Something else" is last. */
  readonly sortOrder: number;
}

/** What `loadStartingTopics` did. Topic ids only: a topic is nobody's. */
export interface StartingTopicsLoaded {
  /** The ids that were added, in the order of the list. */
  readonly added: readonly string[];
  /**
   * The ids that were left alone because the list already holds a topic with that id or that
   * name, or already has its "Something else". Nothing that exists is ever changed.
   */
  readonly alreadyThere: readonly string[];
}

/** A broad topic with the specific topics under it, as the "Change" list shows them. */
export interface TopicGroup {
  /** The broad topic's name, spelt as the list spells it. */
  readonly broadName: string;
  /** True for the group that holds "Something else". It is always the last group (D7). */
  readonly isCatchAll: boolean;
  /** The specific topics, in the list's fixed order. Never empty. */
  readonly topics: readonly Topic[];
}

/**
 * A new topic suggested for a blocker that fits none on the list (D2): a new specific topic
 * under a current broad topic, or a new broad topic with one specific topic under it.
 *
 * This is only the proposal as it is shown on the preview card. Nothing is added to the list
 * here: that happens inside the blocker's own save, in the database, when the founder submits
 * (spec 02 A4.5; `docs/database.md`, section 7: `new_topic`).
 */
export interface NewTopicProposal {
  /** 1 to 80 characters, trimmed, inner spaces collapsed. */
  readonly broadName: string;
  /** 1 to 80 characters, trimmed, inner spaces collapsed. */
  readonly specificName: string;
  /** One plain line of up to 200 characters, or null when none was given. */
  readonly example: string | null;
}
