/**
 * How a blocker's headline is cut from its text (ASSUMPTIONS B8, C8; Preksha 30 Nov).
 *
 * A headline is what the help board and the weekly email show of a blocker. Since 30 Nov the
 * preview card has no headline of its own: the topic and subtopic say what the blocker is about,
 * and the founder edits only the description. The headline that is posted is cut from the
 * description's first sentence, so it is always words the founder saw on the card (spec 02
 * A6.10: what is posted is what is on the card).
 *
 * The same cut makes the headline of the fallback card (C8) and of the rule-based stand-in (C9).
 * It lives here, not in the AI seam's word rules, because the preview card is a Client Component
 * and the word rules are server-only. Pure: no database, no clock, no seam.
 *
 * Because the headline is the description's own first sentence, a screen that shows both would
 * say that sentence twice. `descriptionAfterHeadline` gives what is left to show (B20; Preksha
 * 11 Dec).
 */

import { MAX_HEADLINE_LENGTH } from './limits';

/** A first sentence: up to ., ! or ? before white space or the end, or else the whole line. */
const FIRST_SENTENCE = /^[^\n]*?[.!?]+(?=\s|$)|^[^\n]+/;
/** The mark put where a text was cut short. One character, counted in the limit. */
const CUT_MARK = '…';
/** The full stops, question marks and exclamation marks that end a text. */
const END_MARKS_AT_END = /[.!?]+$/;
/**
 * Where a sentence or a line ends, at the start of what follows a headline: end marks before
 * white space or the end, or nothing but the rest of the line. White space in the middle of a
 * line is not an end: the sentence goes on.
 */
const SENTENCE_END_AT_START = /^(?:[.!?…]+(?=\s|$)|[^\S\n]*(?=\n|$))/;
/** What a cut drops before its mark (`cutToLength`), and the mark itself. */
const CUT_LEFTOVERS_AT_START = /^[\s,;:…]+/;
/** The characters with a meaning of their own in a regular expression. */
const PATTERN_CHARACTERS = /[\\^$.*+?()[\]{}|]/g;

/**
 * Returns the first sentence of a text, on one line, without the full stop that ends it. A
 * question mark or exclamation mark is kept: it is part of what the sentence says.
 *
 * Not in the drafts: how a sentence end is found. An abbreviation with a full stop ("St. John's")
 * ends the sentence early.
 */
export function firstSentenceOf(text: string): string {
  const sentence = FIRST_SENTENCE.exec(text.trim())?.[0] ?? '';
  return sentence.replace(/\s+/g, ' ').replace(/\.+$/, '').trim();
}

/** The first half of a character that takes two UTF-16 units (an emoji), left alone at the end. */
const HALF_CHARACTER_AT_END = /[\uD800-\uDBFF]$/;

/**
 * Cuts a text to at most `maxLength` characters: at the last whole word that fits, ending in "…".
 * A text that already fits is returned as it is.
 *
 * A word fits when the room for it ends exactly where the word does, so the last word is kept
 * when white space follows it in the text. A text with no space to cut at is cut mid-word, and
 * never through the middle of a two-unit character.
 *
 * @example
 * cutToLength('aaaa bbbb cccc', 10); // 'aaaa bbbb…'
 * cutToLength('short', 10); // 'short'
 */
export function cutToLength(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const room = text.slice(0, maxLength - CUT_MARK.length);
  const endsOnWholeWord = /\s/.test(text.charAt(room.length));
  const lastSpace = room.search(/\s\S*$/);
  const kept = endsOnWholeWord || lastSpace <= 0 ? room : room.slice(0, lastSpace);
  return `${kept.replace(HALF_CHARACTER_AT_END, '').replace(/[\s,;:]+$/, '')}${CUT_MARK}`;
}

/**
 * C8: cuts a headline from a text's first sentence, at most 120 characters (B8).
 *
 * A longer sentence is cut at the last whole word that fits and ends in "…".
 *
 * @returns the headline, or `''` when the text has nothing to cut one from (only spaces or
 *   full stops). The caller decides what to show then.
 */
export function cutHeadline(text: string): string {
  return cutToLength(firstSentenceOf(text), MAX_HEADLINE_LENGTH);
}

/**
 * The headline posted with a blocker: cut from its description's first sentence (Preksha
 * 30 Nov). A description with no sentence to cut from (only full stops) gives the description
 * itself, on one line and within the limit, because a posted blocker always has a headline.
 */
export function headlineOf(description: string): string {
  const headline = cutHeadline(description);
  if (headline !== '') return headline;
  return cutToLength(description.replace(/\s+/g, ' ').trim(), MAX_HEADLINE_LENGTH);
}

/**
 * What follows `start` in a text, or null when the text does not start with it. Capital letters
 * are ignored, and any run of white space counts as one space, because a headline is on one line
 * and the description it was cut from may not be.
 */
function textAfterStart(text: string, start: string): string | null {
  const words = start
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(PATTERN_CHARACTERS, '\\$&'));
  const found = new RegExp(`^\\s*${words.join('\\s+')}`, 'iu').exec(text);
  return found === null ? null : text.slice(found[0].length);
}

/**
 * B20 (Preksha 11 Dec): what to show of a blocker's description under its headline, so that the
 * same sentence is never shown twice and no word is lost.
 *
 * - The two say the same (the same words, ignoring capital letters, spacing and the full stop,
 *   question mark or exclamation mark at the end): nothing. The headline is shown alone.
 * - The description starts with the headline as a whole sentence or line and goes on: the rest.
 * - The headline was cut short ("…") inside the description's first sentence: the rest from
 *   where the cut fell, after "…". The headline and this line then read as one text, each word
 *   once. Showing the whole description instead would repeat up to 120 characters.
 * - Anything else (a headline that is not the start of the description, or one that stops in
 *   the middle of a sentence without "…", or one with other punctuation inside): the whole
 *   description. A comma or a decimal point can change what is said, so it is never ignored.
 *
 * @param headline the blocker's headline, as shown above the description.
 * @param description the blocker's description (the drafts' "wording"), as posted.
 * @returns the text to show under the headline, with its own line breaks, or `null` when there
 *   is nothing left to show.
 */
export function descriptionAfterHeadline(headline: string, description: string): string | null {
  const whole = description.trim();
  const said = headline.trim().replace(END_MARKS_AT_END, '');
  const isCutShort = said.endsWith(CUT_MARK);
  const start = isCutShort ? said.slice(0, -CUT_MARK.length) : said;

  const after = textAfterStart(whole, start);
  if (after === null) return whole === '' ? null : whole;

  const sentenceEnd = SENTENCE_END_AT_START.exec(after);
  if (sentenceEnd !== null) {
    const rest = after.slice(sentenceEnd[0].length).trimStart();
    return rest === '' ? null : rest;
  }
  if (!isCutShort || start.trim() === '') return whole;
  const rest = after.replace(CUT_LEFTOVERS_AT_START, '');
  return rest === '' ? null : `${CUT_MARK}${rest}`;
}
