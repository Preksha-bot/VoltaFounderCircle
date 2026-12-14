/**
 * The tidy step's guardrails on text: layer 1 (before anything leaves) and the text half of
 * layer 3 (on what comes back). F2; spec 05 A3.1, A3.7, D2, D3; ASSUMPTIONS C4, C5, C6.
 *
 * WHAT IS TAKEN OUT, and in which order. A find that lies inside an earlier one goes with it (a
 * name inside an email address goes with the address). A find that reaches past an earlier one
 * it overlaps is joined with it, and the wider of them names the whole: a link that holds an
 * email address is taken out as one link, never left with its host and path showing (`addFind`).
 *
 * 1. Email addresses, links and phone numbers, by shape. Not in the drafts: the shapes
 *    themselves (spec 05 D2 gives one example of each). They are written out below.
 * 2. In layer 3 only: the exact values layer 1 took out of this blocker, wherever they stand
 *    (spec 05 D3.4).
 * 3. The names the OS holds for this founder: their own, their teammates', their company's
 *    (spec 05 C2). Matched the "mixed" way (C4), whole words only:
 *    - a name that is not an everyday word is taken out however it is typed ("tariq", "COLM");
 *    - a name that is also an everyday word (`./everyday-words.ts`) is taken out only when it is
 *      spelt with its capital, as the OS holds it, and is not the first word of a sentence.
 *
 * Not in the drafts (spec 05 C2, D2 leave them NOT STATED):
 * - Which parts of a name count. A person's full name counts, and so does each of its words on
 *   its own that starts with a capital and has two letters or more ("Maeve Sullivan" also gives
 *   "Maeve" and "Sullivan"; the "de" of "de Souza" does not count alone). A company's name
 *   counts as a whole only: its single words are too often what the company makes ("Health",
 *   "Games", "AI"), and what a company makes is not removed (spec 05 A3.3). So "Wardline" typed
 *   alone, for "Wardline Health", is NOT taken out: a known gap.
 * - A name typed without its accents is still found ("Renee" for "Renée").
 * - Where a sentence starts: at the start of the text, after `.`, `!`, `?` or `…`, or on a new
 *   line; opening quotes, brackets and list marks in between are skipped.
 *
 * KNOWN GAPS, accepted (spec 05 D2 "known blind spots"; C5; risk R14): an everyday-word name
 * that opens a sentence or is typed without its capital stays, unless the same text also holds
 * it where it is taken out (`scrubTypedText`: the text has then shown the word is a name, and it
 * goes wherever it stands with its capital); names of people and organisations the OS does not
 * hold are never found (no name-detection tool is built: spec 05 A3.11).
 *
 * Pure functions. Nothing here logs, stores or sends anything (privacy rules 5 and 6). A
 * `Replacement` holds the value that was taken out, so that layer 3 can look for it again: it
 * lives for one request and must never reach a log line, an error or the browser.
 */

import { PLACEHOLDERS, type PlaceholderKind } from '@/connections/ai/word-rules';

import type { TakenOutKind } from './copy';
import { isEverydayWord } from './everyday-words';

// ---------------------------------------------------------------------------------------------
// The names the OS holds for a founder
// ---------------------------------------------------------------------------------------------

/** The three kinds of known name (spec 05 C2). */
export type KnownNameKind = Extract<TakenOutKind, 'own_name' | 'teammate_name' | 'company_name'>;

/** The names the OS holds for one founder, as read from its records. */
export interface KnownNameRecords {
  /** The founder's own full name. */
  readonly ownName: string;
  /** The full names of the other people of their company. */
  readonly teammateNames: readonly string[];
  /** Their company's name, or null when they have none. */
  readonly companyName: string | null;
}

/** One name to look for, ready to match. */
export interface KnownName {
  /** The name as the OS spells it: a full name, or one word of a person's name. */
  readonly text: string;
  readonly kind: KnownNameKind;
  /** C4: true when the mixed rule's narrower matching applies to it. */
  readonly isEverydayWord: boolean;
  /** Matches the name as a whole word. Global: reset `lastIndex` before use. */
  readonly pattern: RegExp;
}

/** A letter or digit on either side means the find is part of a longer word. */
const NOT_AFTER_A_WORD = '(?<![\\p{L}\\p{N}])';
const NOT_BEFORE_A_WORD = '(?![\\p{L}\\p{N}])';

/**
 * Escapes a text so that it stands for itself, character for character, inside a pattern.
 * `answer-check.ts` uses the same one to find a split's own words (B9).
 */
export function escapeForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds the whole-word pattern of a name: any white space where the name has a space, either
 * kind of apostrophe where it has one, and capitals ignored unless `matchCase` is set.
 */
function wholeWordPattern(name: string, matchCase: boolean): RegExp {
  const body = name
    .split(/\s+/)
    .map((word) => escapeForPattern(word).replace(/['’]/g, "['’]"))
    .join('\\s+');
  return new RegExp(`${NOT_AFTER_A_WORD}${body}${NOT_BEFORE_A_WORD}`, matchCase ? 'gu' : 'giu');
}

/** Returns the name without its accents ("Renée" gives "Renee"). */
function withoutAccents(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '');
}

/** A word of a person's name that counts on its own: capitalised, two letters or more. */
function countsOnItsOwn(word: string): boolean {
  return /^\p{Lu}/u.test(word) && (word.match(/\p{L}/gu)?.length ?? 0) >= 2;
}

/**
 * Trims a name and puts one space where it has a run of white space. Not `topics.collapseSpaces`,
 * which tidies a topic name a founder typed by the topic list's own rule.
 */
function squeezeSpaces(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** The spellings one person's name is looked for in: whole, each word, each without accents. */
function spellingsOfPerson(fullName: string): string[] {
  const whole = squeezeSpaces(fullName);
  const words = whole.split(' ').filter(countsOnItsOwn);
  const spellings = [whole, ...words];
  return [...spellings, ...spellings.map(withoutAccents)];
}

/** The spellings a company's name is looked for in: whole, and whole without accents. */
function spellingsOfCompany(companyName: string): string[] {
  const whole = squeezeSpaces(companyName);
  return [whole, withoutAccents(whole)];
}

/**
 * Turns the OS's records into the list of names to look for (spec 05 C2, D2 steps 1 and 2).
 *
 * A spelling held twice is kept once, as the first kind that has it: the founder's own name
 * before a teammate's, a person's before the company's. The longest names come first, so a full
 * name is found before one of its words.
 */
export function buildKnownNames(records: KnownNameRecords): KnownName[] {
  const spellingsByKind: readonly (readonly [KnownNameKind, readonly string[]])[] = [
    ['own_name', spellingsOfPerson(records.ownName)],
    ['teammate_name', records.teammateNames.flatMap(spellingsOfPerson)],
    ['company_name', records.companyName === null ? [] : spellingsOfCompany(records.companyName)],
  ];

  const namesBySpelling = new Map<string, KnownName>();
  for (const [kind, spellings] of spellingsByKind) {
    for (const text of spellings) {
      const key = text.toLowerCase();
      if (text === '' || namesBySpelling.has(key)) continue;
      const isEveryday = !text.includes(' ') && isEverydayWord(text);
      namesBySpelling.set(key, {
        text,
        kind,
        isEverydayWord: isEveryday,
        pattern: wholeWordPattern(text, isEveryday),
      });
    }
  }
  // Array.prototype.sort is stable, so names of one length keep the order above.
  return [...namesBySpelling.values()].sort(
    (first, second) => second.text.length - first.text.length,
  );
}

// ---------------------------------------------------------------------------------------------
// Contact details, by shape
// ---------------------------------------------------------------------------------------------

/** An email address: something@domain.tld. */
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

/** What a link may not end with: the full stop or bracket that closes the sentence round it. */
const LINK_END = '[^\\s.,;:!?)\\]}\'"’”>]';
/** Endings a bare address (no "http", no "www.") must have to be read as a link. */
const BARE_LINK_ENDINGS = 'com|ca|org|net|io|co|ai|app|dev|edu|gov|info|biz|example';
/**
 * A link: with a scheme, starting "www.", or a bare address ending in a usual ending, with or
 * without a path ("cal.example.com/someone/30min").
 */
const LINK = new RegExp(
  `(?:https?:\\/\\/|www\\.)\\S*${LINK_END}` +
    `|${NOT_AFTER_A_WORD}(?:[a-z0-9-]+\\.)+(?:${BARE_LINK_ENDINGS})(?![\\p{L}\\p{N}-])(?:\\/\\S*${LINK_END})?`,
  'giu',
);

/**
 * A phone number: ten digits written the North American way ("902-555-0142",
 * "(902) 555 0142", "+1 902.555.0142"), or an international number starting with "+".
 */
const PHONE =
  /(?<![\p{L}\p{N}])(?:(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}|\+\d[\d\s().-]{7,}\d)(?!\d)/gu;

/** The shapes, in the order they are looked for. */
const CONTACT_SHAPES: readonly (readonly [
  Extract<TakenOutKind, 'email' | 'link' | 'phone'>,
  RegExp,
])[] = [
  ['email', EMAIL],
  ['link', LINK],
  ['phone', PHONE],
];

// ---------------------------------------------------------------------------------------------
// Taking things out
// ---------------------------------------------------------------------------------------------

/** One thing taken out of a text. Holds the value: never log it or send it anywhere. */
export interface Replacement {
  /** Where the value started in the text that was given. */
  readonly start: number;
  /** Just past where it ended in the text that was given. */
  readonly end: number;
  readonly kind: TakenOutKind;
  /** The value that was taken out, exactly as it was typed. */
  readonly value: string;
  /** Where its placeholder starts in the scrubbed text. */
  readonly scrubbedStart: number;
  /** Just past where its placeholder ends in the scrubbed text. */
  readonly scrubbedEnd: number;
}

/** A text with its known names and contact details replaced by placeholders (C6). */
export interface ScrubbedText {
  /** The text with a placeholder where each detail was. */
  readonly text: string;
  /** What was taken out, in the order it stood in the text. */
  readonly replacements: readonly Replacement[];
}

/** C6: which placeholder stands for each kind of detail. */
const PLACEHOLDER_BY_KIND: Readonly<Record<TakenOutKind, PlaceholderKind>> = {
  own_name: 'name',
  teammate_name: 'name',
  company_name: 'company',
  email: 'email',
  phone: 'phone',
  link: 'link',
};

interface Find {
  readonly start: number;
  readonly end: number;
  readonly kind: TakenOutKind;
}

/** What may stand between the end of one sentence and the first word of the next. */
const BEFORE_A_FIRST_WORD = /[\s"'“‘([{*•·–—-]*$/u;

/**
 * C4: is the word at `index` the first word of its sentence. True at the start of the text,
 * after a sentence end, and on a new line.
 */
export function isFirstWordOfSentence(text: string, index: number): boolean {
  const gap = BEFORE_A_FIRST_WORD.exec(text.slice(0, index))?.[0] ?? '';
  const before = text.slice(0, index - gap.length);
  return before === '' || gap.includes('\n') || /[.!?…]$/u.test(before);
}

function lengthOf(find: Find): number {
  return find.end - find.start;
}

/**
 * Adds one find to the finds so far, which never overlap each other.
 *
 * - A find that lies inside an earlier one is left out: the earlier find wins, so a name inside
 *   an email address goes with the address, once.
 * - A find that reaches past an earlier one it overlaps is joined with it: one find from the
 *   first character of either to the last, named by the widest of them (the earliest, when two
 *   are as wide). Leaving it out instead would leave the rest of it in the text: a link that
 *   holds an email address ("https://site.example/invite?email=someone@site.example") would keep
 *   its host and its path, with only the address replaced.
 */
function addFind(finds: Find[], found: Find): void {
  const overlapped = finds.filter((find) => found.start < find.end && find.start < found.end);
  if (overlapped.some((find) => find.start <= found.start && found.end <= find.end)) return;

  const joined = [...overlapped, found];
  const widest = joined.reduce((widestSoFar, find) =>
    lengthOf(find) > lengthOf(widestSoFar) ? find : widestSoFar,
  );
  for (const find of overlapped) finds.splice(finds.indexOf(find), 1);
  finds.push({
    start: Math.min(...joined.map((find) => find.start)),
    end: Math.max(...joined.map((find) => find.end)),
    kind: widest.kind,
  });
}

/** Adds every match of `pattern` that `accepts` (see `addFind` for a match that overlaps). */
function collectFinds(
  finds: Find[],
  text: string,
  pattern: RegExp,
  kind: TakenOutKind,
  accepts: (index: number) => boolean = () => true,
): void {
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    if (accepts(start)) addFind(finds, { start, end: start + match[0].length, kind });
  }
}

/** Builds the scrubbed text from the finds, with where each placeholder landed. */
function replaceFinds(text: string, finds: readonly Find[]): ScrubbedText {
  const inOrder = [...finds].sort((first, second) => first.start - second.start);
  const replacements: Replacement[] = [];
  let scrubbed = '';
  let copiedUpTo = 0;
  for (const find of inOrder) {
    scrubbed += text.slice(copiedUpTo, find.start);
    const placeholder = PLACEHOLDERS[PLACEHOLDER_BY_KIND[find.kind]];
    replacements.push({
      start: find.start,
      end: find.end,
      kind: find.kind,
      value: text.slice(find.start, find.end),
      scrubbedStart: scrubbed.length,
      scrubbedEnd: scrubbed.length + placeholder.length,
    });
    scrubbed += placeholder;
    copiedUpTo = find.end;
  }
  return { text: scrubbed + text.slice(copiedUpTo), replacements };
}

/** One exact value that was taken out before, ready to be looked for again (spec 05 D3.4). */
interface TakenOutValue {
  readonly kind: TakenOutKind;
  /** Matches the value as it was typed, capitals included, as a whole word. Global. */
  readonly pattern: RegExp;
}

/**
 * The values to look for again, each once, under the kind it was first taken out as. A value
 * that was taken out twice would only be found twice in the same places.
 */
function takenOutValuesOf(takenOut: readonly Replacement[]): TakenOutValue[] {
  const valuesByText = new Map<string, TakenOutValue>();
  for (const { value, kind } of takenOut) {
    if (!valuesByText.has(value)) {
      valuesByText.set(value, { kind, pattern: wholeWordPattern(value, true) });
    }
  }
  return [...valuesByText.values()];
}

/** Scrubs one text by the names and values it was built with. Made by `buildScrubber`. */
export type Scrubber = (text: string) => ScrubbedText;

/**
 * Prepares `scrubText` for several texts that are checked against the same names and the same
 * taken-out values: the parts of one answer in layer 3.
 *
 * The pattern of each taken-out value is compiled here, once per value. Calling `scrubText` for
 * each of P parts compiled one pattern per taken-out value per part (P x V compilations, repeats
 * of a value included); a scrubber compiles one per different value (U, with U <= V) however
 * many parts it is given.
 *
 * @param knownNames from `buildKnownNames`.
 * @param takenOutBefore what layer 1 replaced in this founder's blocker; see `scrubText`.
 * @returns a function that gives, for any text, exactly what `scrubText` gives for it.
 */
export function buildScrubber(
  knownNames: readonly KnownName[],
  takenOutBefore: readonly Replacement[] = [],
): Scrubber {
  const takenOutValues = takenOutValuesOf(takenOutBefore);
  return (text) => {
    const finds: Find[] = [];
    for (const [kind, shape] of CONTACT_SHAPES) collectFinds(finds, text, shape, kind);
    for (const { kind, pattern } of takenOutValues) collectFinds(finds, text, pattern, kind);
    for (const name of knownNames) {
      collectFinds(
        finds,
        text,
        name.pattern,
        name.kind,
        name.isEverydayWord ? (index) => !isFirstWordOfSentence(text, index) : undefined,
      );
    }
    return replaceFinds(text, finds);
  };
}

/**
 * Replaces contact details and known names in a text with placeholders (C4, C6).
 *
 * Layer 1 calls it, through `scrubTypedText`, on what the founder typed, before anything is sent
 * to the AI seam (spec 05 A3.1; privacy rule 7). Layer 3 does the same to each part of the
 * answer, through `buildScrubber`, with what layer 1 took out as `takenOutBefore`, so that those
 * exact values are found wherever they stand (spec 05 A3.7, D3.3, D3.4; C5).
 *
 * @param knownNames from `buildKnownNames`.
 * @param takenOutBefore the values to find again wherever they stand, exactly as they were
 *   typed: what layer 1 replaced in this founder's blocker.
 * @returns the scrubbed text and what was replaced. A text with nothing to take out comes back
 *   unchanged, with no replacements.
 */
export function scrubText(
  text: string,
  knownNames: readonly KnownName[],
  takenOutBefore: readonly Replacement[] = [],
): ScrubbedText {
  return buildScrubber(knownNames, takenOutBefore)(text);
}

const KNOWN_NAME_KINDS: ReadonlySet<TakenOutKind> = new Set<KnownNameKind>([
  'own_name',
  'teammate_name',
  'company_name',
]);

/**
 * Layer 1 on what the founder typed (spec 05 A3.1; C4, C6): `scrubText`, and then once more for
 * the names it found.
 *
 * The mixed rule (C4) leaves an everyday-word name that opens a sentence: "Will is right. I told
 * Will so." loses its second "Will" only. But the text itself has then shown that "Will" is a
 * name, so the second pass takes that exact value out wherever it stands, as layer 3 does in an
 * answer (spec 05 D3.4). Without it the first "Will" was sent to the AI seam, and stayed in the
 * wording of the fallback card, while a card made from an answer had it removed.
 *
 * The value is looked for as it was typed, capitals included: "nobody will pay" stays. A text in
 * which the first pass finds no name comes back as the first pass left it, so an everyday-word
 * name that only ever opens a sentence is still the known gap (C5, R14).
 *
 * @param knownNames from `buildKnownNames`.
 * @returns the scrubbed text and what was replaced, placed on the text as typed.
 */
export function scrubTypedText(text: string, knownNames: readonly KnownName[]): ScrubbedText {
  const firstPass = scrubText(text, knownNames);
  const namesFound = firstPass.replacements.filter((replacement) =>
    KNOWN_NAME_KINDS.has(replacement.kind),
  );
  return namesFound.length === 0 ? firstPass : scrubText(text, knownNames, namesFound);
}

/**
 * Maps one position of a scrubbed text back onto the text it was made from. A position inside
 * a placeholder becomes the start or the end of the value the placeholder stands for.
 */
function toOriginalIndex(
  scrubbed: ScrubbedText,
  scrubbedIndex: number,
  edge: 'start' | 'end',
): number {
  let shift = 0;
  for (const replacement of scrubbed.replacements) {
    if (scrubbedIndex <= replacement.scrubbedStart) break;
    if (scrubbedIndex < replacement.scrubbedEnd) {
      return edge === 'start' ? replacement.start : replacement.end;
    }
    shift = replacement.end - replacement.scrubbedEnd;
  }
  return scrubbedIndex + shift;
}

/**
 * Maps a stretch of a scrubbed text back onto the text it was made from: what the founder
 * typed. A stretch that starts or ends inside a placeholder is widened to the whole value the
 * placeholder stands for.
 *
 * @param scrubbedStart where the stretch starts in `scrubbed.text`.
 * @param scrubbedEnd just past where it ends.
 * @returns the same stretch as `[start, end)` in the original text.
 */
export function originalRangeOf(
  scrubbed: ScrubbedText,
  scrubbedStart: number,
  scrubbedEnd: number,
): { readonly start: number; readonly end: number } {
  return {
    start: toOriginalIndex(scrubbed, scrubbedStart, 'start'),
    end: toOriginalIndex(scrubbed, scrubbedEnd, 'end'),
  };
}
