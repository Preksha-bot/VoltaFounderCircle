/**
 * The fallback card of the tidy step (F2; ASSUMPTIONS C8, B4; spec 05 A3.8; spec 06 C9, C12,
 * C15; spec 02 A5.10).
 *
 * It is what the founder sees when the AI seam was slow, was down, or gave an answer that failed
 * a check. The card never waits on the AI and never loses the founder's text:
 * - the wording is the founder's own words, with known names and contact details still replaced
 *   by layer 1. The card says each in plain words ("our company", "a colleague", "an email
 *   address"): a placeholder of C6 (`[name]`, `[company]`, ...) is for the request to the AI
 *   seam, and what is on this card is what gets posted, shown on the board and sent as the
 *   headline in the weekly email unless the founder edits it;
 * - the headline is cut from their first sentence (at most 120 characters, B8);
 * - the topic is "Topic: pick one", with up to three guesses from the word rules first;
 * - there is no anonymity verdict, so the recognition warning shows (B4);
 * - no "Would help" (it is never invented: B3), no split, no "personal" mark, and never a new
 *   topic (spec 06 C12). It never says "nothing to share" either (spec 06 C15): a real blocker
 *   must not be lost because the AI was away.
 *
 * Pure: no database, no clock, no seam.
 */

import { guessTopics, swapPlaceholdersForPlainWords } from '@/connections/ai/word-rules';
import type { Topic } from '@/features/topics';
import { cutHeadline, cutToLength } from '@/lib/headline';
import { MAX_BLOCKER_TEXT_LENGTH } from '@/lib/limits';

import { HEADLINE_WHEN_NONE_CAN_BE_CUT, TOOK_OUT_WORDS } from './copy';
import type { ScrubbedText } from './guardrails';
import type { TidiedBlocker, TidyOutcome } from './types';

/** What the fallback card is made from. */
export interface FallbackInput {
  /** What the founder typed, exactly. */
  readonly typedText: string;
  /** The same text after layer 1, with what was taken out. */
  readonly scrubbed: ScrubbedText;
  /** The current topic list, in its fixed order: the word rules guess among these only. */
  readonly topics: readonly Topic[];
}

/** C7: what our server replaced, as kinds of thing, each once, in the order it stood. */
function tookOutByServer(scrubbed: ScrubbedText): string[] {
  return [...new Set(scrubbed.replacements.map((replacement) => TOOK_OUT_WORDS[replacement.kind]))];
}

/** C8, spec 06 C9: up to three current topics the word rules guess, best first. */
function wordRuleGuesses(scrubbedText: string, topics: readonly Topic[]): Topic[] {
  const topicsById = new Map(topics.map((topic) => [topic.id, topic]));
  return guessTopics(
    scrubbedText,
    topics.map((topic) => topic.id),
  ).flatMap((topicId) => topicsById.get(topicId) ?? []);
}

function buildFallbackCard(input: FallbackInput): TidiedBlocker {
  // The card never shows a placeholder: each is said in plain words. The guesses below still
  // read the scrubbed text, where a placeholder is not a word.
  const shownText = swapPlaceholdersForPlainWords(input.scrubbed.text);
  const headline = cutHeadline(shownText);
  return {
    ownWords: input.typedText,
    headline: headline === '' ? HEADLINE_WHEN_NONE_CAN_BE_CUT : headline,
    // The plain words can be longer than the name they stand for: the limit is applied again.
    wording: cutToLength(shownText, MAX_BLOCKER_TEXT_LENGTH),
    tookOut: tookOutByServer(input.scrubbed),
    wouldHelp: null,
    anonymity: 'not_checked',
    showsRecognitionWarning: true,
    isPersonal: false,
    topic: {
      kind: 'not_sure',
      reason: 'no_verdict',
      guesses: wordRuleGuesses(input.scrubbed.text, input.topics),
      guessedBy: 'rules',
    },
    topicCertainty: 'picked',
  };
}

/**
 * C8: builds the outcome shown when the AI seam gave nothing usable.
 *
 * @returns always a blocker with one card, `source: 'fallback'`, and no split.
 */
export function buildFallbackOutcome(input: FallbackInput): TidyOutcome {
  return { kind: 'blocker', source: 'fallback', asOne: buildFallbackCard(input), split: null };
}
