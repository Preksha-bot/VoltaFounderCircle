/**
 * The tidy step's domain types (F2; spec 05; spec 06 Part 1; ASSUMPTIONS C1 to C10, B3, B4, B9).
 *
 * The tidy step reads one typed blocker once, when the founder presses "Next" on the form (Laura
 * 20 Nov, L1; spec 02 A5.2), and gives back what the preview card shows. It saves nothing
 * (privacy rule 5): everything here lives in the open page between the preview and the final
 * save, the "Submit" under the cards, and reaches the database only through the blockers
 * feature's save.
 *
 * These types are plain data on purpose. A `TidyOutcome` crosses from a Server Action to a
 * Client Component, so it holds strings, booleans, arrays and `Topic` rows only.
 */

import type { NewTopicProposal, Topic } from '@/features/topics';

/**
 * Who made a card: the AI seam (`ai`), or our own fallback (`fallback`) because the seam was
 * slow, down or its answer failed a check (C8; spec 05 A3.8).
 *
 * `ai` means "whatever provider fills the seam". In the prototype that is the local rule-based
 * stand-in (C9), so a topic it places by word rules is an `ai` placement (CONTRACTS, position
 * 27); `rules` appears only on a fallback card's guesses.
 */
export type TidySource = 'ai' | 'fallback';

/**
 * Can the blocker be made anonymous? The words stored in `blockers.anonymity`.
 *
 * `yes`, `partly` and `no` are the AI's answer (spec 05 A5 part 5). `not_checked` means there is
 * no verdict: the card was made by the fallback (C3, C8), or the provider answered without one
 * (C11). The second case is every card of the prototype's rule-based stand-in, which cannot
 * judge anonymity (C9), so a card with `source: 'ai'` can carry `not_checked` too. Either way
 * the recognition warning shows (B4).
 */
export type Anonymity = 'yes' | 'partly' | 'no' | 'not_checked';

/**
 * What the tidy step said about the topic, as a word and never a number (spec 06 C7). The words
 * stored in `blockers.topic_certainty`.
 *
 * - `placed`: it placed the blocker, in a current topic or in a new one it offered.
 * - `not_sure`: the text is too vague to place. Such a blocker gets no asks (E7).
 * - `picked`: it gave no verdict (the fallback made the card, or the AI named a topic that is not
 *   on the list), so the founder picked.
 */
export type TopicCertainty = 'placed' | 'not_sure' | 'picked';

/**
 * Who chose the topic a blocker was saved with. The words stored in `blockers.topic_set_by`.
 *
 * - `ai`: the topic the AI placed or offered, left as it was.
 * - `rules`: one of the word rules' guesses, picked by the founder.
 * - `founder`: anything else the founder picked, from the AI's guesses or from the list behind
 *   "Change".
 */
export type TopicSetBy = 'ai' | 'rules' | 'founder';

/** Why the card says "Topic: pick one" (spec 06 B1). */
export type TopicNotSureReason =
  /** The AI said "too vague", or the text is too short to place (spec 06 D1.3). */
  | 'too_vague'
  /** No usable verdict: the fallback made the card, or the AI's topic id is not on the list (C8). */
  | 'no_verdict';

/**
 * The topic part of a tidied blocker: exactly one of three cases (spec 06 B1, C7).
 *
 * There is no confidence number anywhere (spec 06 C7).
 */
export type TidyTopicResult =
  /** The AI placed the blocker in a current topic. The id was checked against the list (C8). */
  | { readonly kind: 'placed'; readonly topic: Topic }
  /**
   * "Topic: pick one", with up to three guesses first (spec 02 A3.5, spec 06 C10). The founder
   * must pick before the card can be finished.
   */
  | {
      readonly kind: 'not_sure';
      readonly reason: TopicNotSureReason;
      /** Up to three current topics, best first. May be empty. */
      readonly guesses: readonly Topic[];
      /** Who made the guesses. `rules` exactly when the fallback made the card (C8, spec 06 C9). */
      readonly guessedBy: 'ai' | 'rules';
    }
  /**
   * Nothing on the list fits: a new topic is offered (D2; spec 06 C11). Never produced by the
   * fallback (spec 06 C12) and never for a vague or not-a-blocker text (spec 06 C13).
   */
  | {
      readonly kind: 'nothing_fits';
      /** The new topic as shown on the card. Its names passed the layer 3 checks (spec 06 C14). */
      readonly proposal: NewTopicProposal;
      /**
       * A signed code proving this founder was offered exactly this topic. The final save accepts
       * a new topic only with it (see `readNewTopicOffer`). Opaque to the page.
       */
      readonly offerToken: string;
      /** The closest current topic, listed first behind "Change" (spec 06 B1). Null if none. */
      readonly closestTopic: Topic | null;
    };

/**
 * One tidied blocker: everything one preview card shows (spec 02 B3; spec 05 A5).
 *
 * Privacy rule 2: `headline`, `wording`, `wouldHelp` and a proposed topic's names never hold an
 * email address, phone number or link, nor a name the C4 "mixed" rule finds among the names the
 * OS knows for this founder (their own, a teammate's, their company's): spec 05 A3.7, C5.
 * `ownWords` is the founder's own text and may.
 *
 * The known gap (C5, risk R14; spec 05 D2 "known blind spots"): a known name that is also an
 * everyday word is not found when it is the first word of its sentence, or typed without its
 * capital. Layer 3 uses the same rule as layer 1, so such a name can stay on the card when the
 * provider does not reword it away (the stand-in cannot reword: C9). The founder's preview is
 * the last check. A stricter layer 3 is not built: it would change everyday words ("We may
 * lose two pilots"), against the agreed mark "everyday words left alone: all 4".
 */
export interface TidiedBlocker {
  /**
   * The founder's own words for this card, exactly as typed: the whole box, or for one half of a
   * split the part of it this card is about, cut out word for word. It is what "Use my own words"
   * swaps the wording for (spec 02 A6.6) and what is saved as `original_text`.
   */
  readonly ownWords: string;
  /** One line, 1 to 120 characters, starting with the problem (spec 05 A5 part 3; B8). */
  readonly headline: string;
  /**
   * The wording without names, in the founder's own voice (spec 05 A4). From the fallback: the
   * founder's own words with known names and contact details still replaced (C8).
   */
  readonly wording: string;
  /**
   * "We took out: ...": what our server replaced plus what the AI listed, repeats removed (C7).
   * Each entry is a kind of thing in plain words ("a customer's name"), never the removed value.
   */
  readonly tookOut: readonly string[];
  /** The "Would help" line, only when the founder's own text asks for something (B3). */
  readonly wouldHelp: string | null;
  readonly anonymity: Anonymity;
  /**
   * B4: whether the card shows "In a small community, someone may still recognise this.". True
   * for `partly`, `no` and `not_checked`.
   */
  readonly showsRecognitionWarning: boolean;
  /** The tidy step's "personal" mark (E8). Saved, not shown. False from the fallback. */
  readonly isPersonal: boolean;
  readonly topic: TidyTopicResult;
  /**
   * What to save as `topic_certainty` whatever topic the founder ends up with: `placed` for a
   * placed or offered topic, `not_sure` for `too_vague`, `picked` for `no_verdict`.
   */
  readonly topicCertainty: TopicCertainty;
}

/**
 * What the tidy step gives back for one typed box (C3).
 */
export type TidyOutcome =
  /**
   * "Nothing to share": the text is not a blocker, so there is no card (spec 06 B1). Only the AI
   * can say this; the fallback never does (spec 06 C15).
   */
  | { readonly kind: 'not_a_blocker'; readonly source: 'ai' }
  | {
      readonly kind: 'blocker';
      readonly source: TidySource;
      /** The whole box as ONE blocker. Always present: it is what "Keep as one blocker" shows. */
      readonly asOne: TidiedBlocker;
      /**
       * B9: the same box as two blockers, when it holds two problems that could each be posted
       * alone under different topics (spec 06 C18). Null otherwise, and always null from the
       * fallback. Each half's `ownWords` is a word-for-word part of the box.
       */
      readonly split: readonly [TidiedBlocker, TidiedBlocker] | null;
    };

/** Input of `tidyBlocker`: one typed box. */
export interface TidyBlockerInput {
  /** What the founder typed, 1 to 2,000 characters (B8). The caller has checked the length. */
  readonly text: string;
}

/** Input of `tidyBlockers`: every new box of one press of "Next", in the order of the form. */
export interface TidyBlockersInput {
  /** 1 to 4 texts, each 1 to 2,000 characters. The caller has checked both. */
  readonly texts: readonly string[];
}

/** Input of `checkTypedTopicNames`: a topic and perhaps a subtopic, as a founder typed them. */
export interface CheckTypedTopicNamesInput {
  /** One or two names, 1 to 80 characters each. The caller has checked the lengths. */
  readonly names: readonly string[];
}

/** Input of `readNewTopicOffer`. */
export interface ReadNewTopicOfferInput {
  /** The `offerToken` of a `nothing_fits` topic result, as the page sent it back. */
  readonly offerToken: string;
}
