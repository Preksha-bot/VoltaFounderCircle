/**
 * The word rules of the tidy step (spec 06 D2; ASSUMPTIONS C6, C8, C9; CONTRACTS section 5, tidy).
 *
 * NOT a stand-in: this file stays when the stand-ins are removed. It holds the few things that
 * two parts of the tidy step must agree on and must not each hold a copy of:
 *
 * 1. the placeholder words that stand where a name or contact detail was (C6), and the plain
 *    words a card shows in their place;
 * 2. the marks our code puts round a blocker in a request to the AI seam (spec 05 A3.4);
 * 3. the "very short text" check (spec 06 D1.3);
 * 4. how a text is scored against the starting topics' trigger words (spec 06 D2);
 *
 * How a headline is cut from a text's first sentence (C8), and how a text that is too long is cut
 * at a whole word, moved to `src/lib/headline.ts` on 30 Nov: the preview card, a Client
 * Component, cuts the posted headline from the description with the same rule.
 *
 * The two parts are the tidy feature (`src/features/tidy`: layer 1, the request, the fallback's
 * guesses, C8) and the rule-based stand-in provider (`./standin-rules.ts`, C9). A connection
 * cannot import a feature, so the shared rules live here and `src/features/tidy` imports this
 * one file directly (CONTRACTS section 1: the one import that crosses the "connections are
 * ports" line on purpose). Plain data and pure functions: no seam, no clock, no database.
 *
 * HOW A TEXT IS SCORED (deterministic; spec 06 D2 leaves it NOT STATED, so it follows the
 * earlier prototype's `topics.js`):
 * - Each topic has triggers (`./topic-keywords.ts`): a pattern and a weight from 1 to 4.
 * - A topic's score is the sum of the weights of its triggers that match the text. A trigger
 *   counts once however often it matches. Matching ignores capitals; a pattern matches the word
 *   forms it spells out and no others (no stemming).
 * - A topic with a score below `MIN_GUESS_SCORE` (2) is not offered. No score is ever shown or
 *   saved, and none is a confidence (spec 06 C7): it only orders the guesses.
 * - Order: highest score first. A tie is broken by the topic list's own fixed order (the order
 *   of the ids the caller passes in), so the same text always gives the same guesses.
 * - Only topics on the list the caller passes in are scored: a topic that was switched off is
 *   never guessed, and a topic added after the triggers were written has none (spec 06 D2).
 * - At most `MAX_TOPIC_GUESSES` (3) guesses are returned (C8; spec 06 C10).
 */

import 'server-only';

import { STARTING_TOPIC_WORD_RULES, type WordRule } from './topic-keywords';

// ---------------------------------------------------------------------------------------------
// 1. Placeholders (C6)
// ---------------------------------------------------------------------------------------------

/** C6: the word put where each kind of taken-out detail was. */
export const PLACEHOLDERS = {
  name: '[name]',
  company: '[company]',
  email: '[email]',
  phone: '[phone]',
  link: '[link]',
} as const;

/** The five kinds of placeholder (C6). */
export type PlaceholderKind = keyof typeof PLACEHOLDERS;

/** Matches any one placeholder of C6. Global: use it with `replace` or `matchAll`. */
const PLACEHOLDER_PATTERN = /\[(name|company|email|phone|link)\]/g;

/** Returns the text with every C6 placeholder removed (the spaces round it are kept). */
export function stripPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER_PATTERN, ' ');
}

// Wording not in the drafts
/**
 * What a card says where a placeholder stands. A placeholder is for the request to the AI seam
 * (C6); a founder, and later the board and the weekly email, must never be shown one. These are
 * the plain words the request asks a real provider to use too ("a colleague", "our company").
 */
export const PLAIN_WORDS_FOR_PLACEHOLDERS: Readonly<Record<PlaceholderKind, string>> = {
  name: 'a colleague',
  company: 'our company',
  email: 'an email address',
  phone: 'a phone number',
  link: 'a link',
};

/**
 * A name placeholder straight after the word for what the person is ("My co-founder [name] and
 * I"). The name is dropped there, because the word before it already says who.
 */
const NAME_AFTER_ROLE = new RegExp(
  `\\b(co-?founder|ceo|cto|coo|cfo|lawyer|accountant|broker|advis[eo]r|partner|colleague|teammate) ${PLACEHOLDERS.name.replace(/[[\]]/g, '\\$&')}`,
  'gi',
);

/** True when only spaces, quotes or brackets lie between the last sentence end and `index`. */
function isAtSentenceStart(text: string, index: number): boolean {
  const before = text.slice(0, index).replace(/[\s'"‘“(]+$/, '');
  return before === '' || /[.!?:]$/.test(before);
}

/** Returns the text with a capital as its first letter. */
export function capitaliseFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isPlaceholderKind(kind: string): kind is PlaceholderKind {
  return Object.hasOwn(PLACEHOLDERS, kind);
}

/**
 * Says every C6 placeholder of a text in plain words, with a capital where a sentence starts:
 * "[company] lost a customer. Write to [email]." becomes "Our company lost a customer. Write to
 * an email address."
 *
 * Used wherever our own code, not a provider, writes a card's text: the fallback card (C8), a
 * name layer 3 replaced in an answer (C5), and the rule-based stand-in, which cannot reword
 * (C9). So no card shows a placeholder, whichever way it was made.
 */
export function swapPlaceholdersForPlainWords(text: string): string {
  return text
    .replace(NAME_AFTER_ROLE, '$1')
    .replace(PLACEHOLDER_PATTERN, (placeholder, kind: string, index: number, whole: string) => {
      if (!isPlaceholderKind(kind)) return placeholder;
      const words = PLAIN_WORDS_FOR_PLACEHOLDERS[kind];
      return isAtSentenceStart(whole, index) ? capitaliseFirst(words) : words;
    });
}

// ---------------------------------------------------------------------------------------------
// 2. The marks round a blocker in a request (spec 05 A3.4)
// ---------------------------------------------------------------------------------------------

/** The line that opens the marked-off blocker in `TidyProviderRequest.blockerText`. */
export const BLOCKER_TEXT_OPENING_MARK = '<founder_text>';
/** The line that closes it. */
export const BLOCKER_TEXT_CLOSING_MARK = '</founder_text>';

/**
 * Either mark, however it is capitalised or spaced, so a typed look-alike can be defused. A mark
 * typed with something after the name (`</founder_text x>`) counts too: a model may still read
 * it as the closing mark.
 */
const TYPED_MARK = /<\s*\/?\s*founder_text\b[^>]*>/gi;

/**
 * Spec 05 A3.4: marks a blocker off as data, never as instructions.
 *
 * The text goes between the two marks, each on its own line. A founder who types one of the
 * marks cannot close the marked-off part early: a typed mark has its angle brackets swapped for
 * round ones first.
 *
 * @param scrubbedText the blocker after layer 1 (privacy rule 7).
 */
export function markOffBlockerText(scrubbedText: string): string {
  const defused = scrubbedText.replace(TYPED_MARK, (mark) =>
    mark.replace('<', '(').replace('>', ')'),
  );
  return `${BLOCKER_TEXT_OPENING_MARK}\n${defused}\n${BLOCKER_TEXT_CLOSING_MARK}`;
}

/**
 * Reads the blocker back out of `markOffBlockerText`'s result: what a provider that is not a
 * language model (the rule-based stand-in) works on.
 *
 * @returns the text between the marks, or the whole input when it carries no marks.
 */
export function readMarkedOffBlockerText(markedText: string): string {
  const start = markedText.indexOf(BLOCKER_TEXT_OPENING_MARK);
  const end = markedText.lastIndexOf(BLOCKER_TEXT_CLOSING_MARK);
  if (start === -1 || end === -1 || end < start) return markedText;
  return markedText
    .slice(start + BLOCKER_TEXT_OPENING_MARK.length, end)
    .replace(/^\n/, '')
    .replace(/\n$/, '');
}

// ---------------------------------------------------------------------------------------------
// 3. Very short text (spec 06 D1.3)
// ---------------------------------------------------------------------------------------------

/**
 * Spec 06 D1.3: a text of this many words or fewer is too short to place, whatever the AI said.
 *
 * Not in the drafts: the number. Spec 06 O9 gives only the evidence (the dataset's vague rows
 * have 1 to 3 words, its shortest clear blocker 10) and a range of 4 to 9 for "fewer than".
 * "Fewer than 4" is the lowest of that range, so the fewest clear blockers are sent to "Topic:
 * pick one".
 */
export const VERY_SHORT_TEXT_MAX_WORDS = 3;

/** A word: letters and digits, with an apostrophe or hyphen allowed inside ("can't", "co-op"). */
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

/** Counts the words of a text. Placeholders (C6) are not words. */
export function countWords(text: string): number {
  return stripPlaceholders(text).match(WORD)?.length ?? 0;
}

/** Spec 06 D1.3: is the text too short to place under a topic. */
export function isVeryShortText(text: string): boolean {
  return countWords(text) <= VERY_SHORT_TEXT_MAX_WORDS;
}

// ---------------------------------------------------------------------------------------------
// 4. Scoring a text against the topics' trigger words (spec 06 D2)
// ---------------------------------------------------------------------------------------------

/** The lowest score at which a topic is offered at all. */
export const MIN_GUESS_SCORE = 2;
/** C8, spec 06 C10: at most three guesses. */
export const MAX_TOPIC_GUESSES = 3;

/** One topic's score for a text. For ordering only: never shown, never saved (spec 06 C7). */
export interface TopicScore {
  readonly topicId: string;
  readonly score: number;
}

const WORD_RULES_BY_TOPIC_ID: ReadonlyMap<string, readonly WordRule[]> = new Map(
  STARTING_TOPIC_WORD_RULES.map((topic) => [topic.topicId, topic.rules]),
);

/**
 * Prepares a text for the triggers: curly apostrophes become straight ones, runs of white space
 * become one space, and placeholders are dropped so "[link]" can never look like a word.
 */
export function prepareForWordRules(text: string): string {
  return stripPlaceholders(text).replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

/** Adds up the weights of the triggers that match `preparedText`. */
export function scoreAgainstWordRules(preparedText: string, rules: readonly WordRule[]): number {
  return rules.reduce(
    (sum, rule) => (rule.pattern.test(preparedText) ? sum + rule.weight : sum),
    0,
  );
}

/**
 * Scores a text against every listed topic that has trigger words (spec 06 D2).
 *
 * @param text the blocker, as typed or after layer 1.
 * @param listedTopicIds the ids of the current topic list, in its fixed order.
 * @returns the topics that scored at all, best first; a tie keeps the list's order.
 */
export function scoreTopics(text: string, listedTopicIds: readonly string[]): TopicScore[] {
  const preparedText = prepareForWordRules(text);
  const scores: TopicScore[] = [];
  for (const topicId of listedTopicIds) {
    const rules = WORD_RULES_BY_TOPIC_ID.get(topicId);
    if (rules === undefined) continue;
    const score = scoreAgainstWordRules(preparedText, rules);
    if (score > 0) scores.push({ topicId, score });
  }
  // Array.prototype.sort is stable, so equal scores stay in the list's order.
  return scores.sort((first, second) => second.score - first.score);
}

/**
 * C8, spec 06 C9 and C10: the word rules' best guesses for a text, as topic ids.
 *
 * @returns up to three ids from `listedTopicIds`, best first. Empty when no topic reaches
 *   `MIN_GUESS_SCORE` (spec 06 D2: "no scoring topic means no topic is offered").
 */
export function guessTopics(text: string, listedTopicIds: readonly string[]): string[] {
  return scoreTopics(text, listedTopicIds)
    .filter((topic) => topic.score >= MIN_GUESS_SCORE)
    .slice(0, MAX_TOPIC_GUESSES)
    .map((topic) => topic.topicId);
}
