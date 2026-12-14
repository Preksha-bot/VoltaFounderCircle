/**
 * How every search of the app compares what is typed with what an item says: on the network
 * page, Find help's answers, the "How can I help?" board and the Founder directory (Preksha, 11
 * Dec: a search should also work with general, related words, and an item should come up when
 * ANY of the typed words meets a word of its description, its topic, its subtopic or its names);
 * on the staff dashboard, the table of blockers and the pilot list (ASSUMPTIONS I6).
 *
 * It sits in `src/lib` because two features use it in the browser, and a feature's `index.ts`
 * is server-only: a Client Component of the staff feature could not reach it in the board
 * feature, where it was first written.
 *
 * The rules, the same in every place:
 * - Capitals, accents and punctuation are ignored ("cafe" finds "Café", "b2b" finds "B2B").
 * - What is typed is split into words. Small joining words ("the", "and", "how", "to") and
 *   single letters are left out, unless nothing else was typed.
 * - An item matches when AT LEAST ONE of the typed words is found in it. A typed word is found
 *   when it is part of a word of the item ("procure" finds "procurement", "smith" finds
 *   "Claimsmith"), or when the two are forms of the same word ("pricing" finds "price" and
 *   "prices"; "hired" finds "hiring"; `stemOf`). A word of one or two letters must start a word
 *   of the item, so "ai" finds "AI" and not "paid".
 * - The items that hold more of the typed words come first; items that hold equally many keep
 *   the order they were given in (newest first, or the list's own order).
 *
 * What it does not do: it knows no synonyms ("money" does not find "funding") and asks no
 * service. Every item is already in the browser, an item's search text is worked out once
 * (`searchTextOf`), and a keystroke only compares strings, so nothing is sent while typing.
 *
 * Pure, and it imports nothing: safe in a Client Component.
 */

/** Letters that do not come apart into a base letter and an accent, written as the base. */
const FOLDED_LETTERS: Readonly<Record<string, string>> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ı: 'i',
};

/**
 * Not in the drafts: the words a search leaves out when anything else was typed, because nearly
 * every description holds them and they say nothing about what the founder is looking for.
 */
const JOINING_WORDS: ReadonlySet<string> = new Set([
  'a',
  'about',
  'am',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'be',
  'been',
  'but',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'should',
  'so',
  'some',
  'that',
  'the',
  'their',
  'them',
  'there',
  'they',
  'this',
  'to',
  'us',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
  'would',
  'you',
  'your',
]);

/** A typed word this short must start a word of the item ("ai" finds "AI", not "paid"). */
const LONGEST_WORD_START_ONLY = 2;

/** A word this short is its own stem: "use", "ads" and "b2b" are compared as they are. */
const LONGEST_WORD_NOT_STEMMED = 3;

/** What is left of a word after an ending is taken off must be at least this long. */
const SHORTEST_STEM = 3;

const HAS_A_VOWEL = /[aeiouy]/u;
const ONLY_PLAIN_LETTERS = /^[a-z]+$/u;
const NOT_A_PLURAL_S = /(?:ss|us|is)$/u;
/** A doubled last letter that a verb ending left behind: "plann(ing)", "shipp(ed)". */
const DOUBLED_LAST_LETTER = /([bdgmnprt])\1$/u;

/**
 * Writes a text the way the searches compare it: lower case, accents taken off, every run of
 * spaces made one space, no space at either end. "  Léa   MORIN " gives "lea morin".
 */
export function normaliseForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('en-CA')
    .replace(/[ßæœøłđðþı]/gu, (letter) => FOLDED_LETTERS[letter] ?? letter)
    .replace(/\s+/gu, ' ')
    .trim();
}

/** The words of a text, normalised: runs of letters and digits, everything else a break. */
function wordsOf(text: string): string[] {
  return normaliseForSearch(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
}

/** The word without `ending`, or null when it does not end so or too little would be left. */
function withoutEnding(word: string, ending: string): string | null {
  if (!word.endsWith(ending)) return null;
  const rest = word.slice(0, -ending.length);
  return rest.length >= SHORTEST_STEM && HAS_A_VOWEL.test(rest) ? rest : null;
}

/** "companies" gives "company", "prices" gives "price"; "business" and "status" stay. */
function singularOf(word: string): string {
  if (word.endsWith('ies') && word.length > 'ties'.length) return `${word.slice(0, -3)}y`;
  if (word.endsWith('s') && !NOT_A_PLURAL_S.test(word)) return word.slice(0, -1);
  return word;
}

/** "plann" gives "plan"; a stem of three letters ("add") is left as it is. */
function withoutDoubledLastLetter(stem: string): string {
  return stem.length > SHORTEST_STEM && DOUBLED_LAST_LETTER.test(stem) ? stem.slice(0, -1) : stem;
}

/** "investment" gives "invest", "hiring" gives "hir", "planned" gives "plan"; "need" stays. */
function withoutVerbEnding(word: string): string {
  const withoutMent = withoutEnding(word, 'ment');
  if (withoutMent !== null) return withoutMent;
  const withoutIng = withoutEnding(word, 'ing');
  if (withoutIng !== null) return withoutDoubledLastLetter(withoutIng);
  // "need", "speed" and "feed" end in "ed" without being a past form.
  const withoutEd = word.endsWith('eed') ? null : withoutEnding(word, 'ed');
  return withoutEd === null ? word : withoutDoubledLastLetter(withoutEd);
}

/**
 * The part of a word that its everyday forms share, so that they find each other: "price",
 * "prices", "priced" and "pricing" all give "pric"; "hire", "hires", "hired" and "hiring" all
 * give "hir"; "company" and "companies" give "company".
 *
 * Deliberately small: it takes off a plural ending, then one of "ment", "ing", "ed", then a last
 * "e". It does not join a doer to a deed ("founder" stays apart from "found", "customer" from
 * "custom"), because those are different things to search for. A stem is only ever compared
 * with another stem, never shown.
 *
 * @param word one normalised word (`normaliseForSearch`), without spaces.
 */
export function stemOf(word: string): string {
  if (word.length <= LONGEST_WORD_NOT_STEMMED || !ONLY_PLAIN_LETTERS.test(word)) return word;
  const stem = withoutVerbEnding(singularOf(word));
  return stem.length > SHORTEST_STEM && stem.endsWith('e') ? stem.slice(0, -1) : stem;
}

/** What an item says, made ready to search once: see `searchTextOf`. */
export interface SearchText {
  /** The item's words in order, a space before each and one at the end: " first paying ". */
  readonly paddedWords: string;
  /** The stem of every word (`stemOf`). */
  readonly stems: ReadonlySet<string>;
}

/**
 * Makes the search text of one item from the texts it shows. A part that is null (a detail the
 * item does not have) is skipped.
 */
export function searchTextOf(...parts: readonly (string | null)[]): SearchText {
  const words = parts.flatMap((part) => (part === null ? [] : wordsOf(part)));
  return {
    paddedWords: words.length === 0 ? ' ' : ` ${words.join(' ')} `,
    stems: new Set(words.map(stemOf)),
  };
}

/** One typed word, with its stem. */
export interface SearchTerm {
  readonly word: string;
  readonly stem: string;
}

/**
 * The words of what was typed that the search looks for, each once. Joining words and single
 * letters are left out unless nothing else was typed, so "how to hire" looks for "hire", and
 * "the" alone still looks for "the". Nothing typed, or only spaces and punctuation, gives no
 * terms: every item is then shown.
 */
export function searchTermsOf(typed: string): SearchTerm[] {
  const words = [...new Set(wordsOf(typed))];
  const telling = words.filter((word) => word.length > 1 && !JOINING_WORDS.has(word));
  return (telling.length > 0 ? telling : words).map((word) => ({ word, stem: stemOf(word) }));
}

function holdsTerm(text: SearchText, term: SearchTerm): boolean {
  const isPartOfAWord =
    term.word.length <= LONGEST_WORD_START_ONLY
      ? text.paddedWords.includes(` ${term.word}`)
      : text.paddedWords.includes(term.word);
  return isPartOfAWord || text.stems.has(term.stem);
}

/** How many of the typed words an item holds. */
export function matchCountOf(text: SearchText, terms: readonly SearchTerm[]): number {
  return terms.filter((term) => holdsTerm(text, term)).length;
}

/**
 * The entries that hold at least one of the typed words: those that hold more of them first,
 * and entries that hold equally many in the order given. With no terms, every entry, as given.
 */
export function bestMatchesFirst<Entry>(
  entries: readonly Entry[],
  searchTextOfEntry: (entry: Entry) => SearchText,
  terms: readonly SearchTerm[],
): Entry[] {
  if (terms.length === 0) return [...entries];
  return entries
    .map((entry, position) => ({
      entry,
      position,
      matchCount: matchCountOf(searchTextOfEntry(entry), terms),
    }))
    .filter((scored) => scored.matchCount > 0)
    .sort((left, right) => right.matchCount - left.matchCount || left.position - right.position)
    .map((scored) => scored.entry);
}
