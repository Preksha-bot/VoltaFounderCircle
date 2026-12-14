/**
 * PROTOTYPE ONLY. The one-line headline of a seeded blocker (ASSUMPTIONS J4, B8).
 *
 * The dataset holds a blocker's text as typed and no headline. The prototype's stand-in for the
 * AI service cannot reword (C9), so a card it makes carries "a headline cut from their first
 * sentence" (C8). A seeded blocker gets the same kind of headline, so seeded cards and cards
 * made in the running prototype look alike.
 *
 * Not in the drafts: exactly where the cut falls. The seed takes the text up to the first full
 * stop, question mark or exclamation mark, drops a closing full stop, and shortens a sentence
 * over the limit at a word boundary with an ellipsis.
 */

import { MAX_HEADLINE_LENGTH } from '@/lib/limits';

const ELLIPSIS = '…';
/** The first sentence: everything up to the first end mark that is followed by a space or the end. */
const FIRST_SENTENCE = /^.*?[.?!](?=\s|$)/s;

/**
 * Cuts a headline from a blocker's first sentence.
 *
 * @param text the blocker as typed. Not empty.
 * @returns one line of 1 to 120 characters (B8; `blockers_headline_length`).
 */
export function headlineFrom(text: string): string {
  const oneLine = text.trim().replace(/\s+/g, ' ');
  const sentence = (FIRST_SENTENCE.exec(oneLine)?.[0] ?? oneLine).replace(/\.$/, '');
  if (sentence.length <= MAX_HEADLINE_LENGTH) return sentence;

  const room = MAX_HEADLINE_LENGTH - ELLIPSIS.length;
  const cut = sentence.slice(0, room);
  const lastSpace = cut.lastIndexOf(' ');
  // A single very long word has no boundary to cut at: it is cut where the room ends.
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}${ELLIPSIS}`;
}
