/**
 * Layer 3 of the tidy step: every check on what the AI seam gave back, and the card made from
 * an answer that passes (F2; spec 05 A3.7, A3.8, D3; spec 06 C7, C8, C13, C14, C18, D1.3, D3;
 * ASSUMPTIONS B4, B9, C3, C5, C7, C11, D2, D3).
 *
 * The checks, in order:
 * 1. Shape: the answer is the fixed shape of `schemas.ts`, a blocker has its card, and the card
 *    has a headline and a wording that are not blank. The headline is put on one line (spec 05
 *    A5 part 3).
 * 2. Names and taken-out details in the TEXT parts (headline, wording, "Would help") are
 *    replaced in place, by the same rule as layer 1 (C5), and said in plain words: no card shows
 *    a placeholder. An entry of "what could identify" that holds a name or a detail is dropped,
 *    and the kind of thing it held is listed in its place: that list names kinds of thing, never
 *    a value. An entry the provider wrote with a placeholder in it is dropped too.
 * 3. The topic:
 *    - a very short text is "too vague" whatever the answer says (spec 06 D1.3), so it can
 *      never bring a new topic (spec 06 C13);
 *    - a placed id must be on the current list, or the card says "Topic: pick one" with no
 *      guesses (spec 06 C8);
 *    - a new topic's names and example must be usable names, and must hold no known name, no
 *      taken-out detail, no contact detail and no placeholder that stands for one (spec 06
 *      C14). A new topic every founder would see is not repaired in place: the check FAILS;
 *    - a new topic whose name is already on the list is a placement in that topic (D3);
 *    - 30 Nov (Preksha): the AI step may offer a new SUBTOPIC, under a topic of Laura's main
 *      list, and never a new topic of its own. An offer under any other topic becomes "Topic:
 *      pick one" with the closest listed subtopic as its guess; the founder may then type a
 *      topic of their own.
 * 4. Two problems (B9; spec 06 C18): a split is kept only when each part is a word-for-word
 *    stretch of what the founder typed, the parts do not overlap, each passes checks 2 and 3,
 *    and the two end under different topics. A split that fails is dropped and the card stays
 *    one blocker; it never fails the whole answer.
 *
 * A failed check gives no card here: the service shows the fallback card instead (spec 05
 * A3.8). The reason returned is a fixed word for a log line, never anything of the answer
 * (privacy rule 6).
 *
 * Pure: no database, no clock, no seam. Signing a new topic's offer is handed in as a function.
 */

import {
  isVeryShortText,
  MAX_TOPIC_GUESSES,
  stripPlaceholders,
  swapPlaceholdersForPlainWords,
} from '@/connections/ai/word-rules';
import { normaliseTopicName, newTopicProposalSchema } from '@/features/topics';
import type { NewTopicProposal, Topic } from '@/features/topics';
import { cutToLength } from '@/lib/headline';
import { MAX_BLOCKER_TEXT_LENGTH, MAX_HEADLINE_LENGTH, MAX_WOULD_HELP_LENGTH } from '@/lib/limits';

import { TOOK_OUT_WORDS, type TakenOutKind } from './copy';
import {
  buildScrubber,
  escapeForPattern,
  originalRangeOf,
  type KnownName,
  type Replacement,
  type ScrubbedText,
  type Scrubber,
} from './guardrails';
import {
  tidyAnswerSchema,
  type TidyAnswerCard,
  type TidyAnswerHalf,
  type TidyAnswerTopic,
} from './schemas';
import type {
  Anonymity,
  TidiedBlocker,
  TidyOutcome,
  TidyTopicResult,
  TopicCertainty,
} from './types';

/** Which check an answer failed. A fixed word, safe in a log line. */
export type FailedAnswerCheck =
  /** Not the fixed shape, a blocker without its card, or a blank headline or wording (spec 05 D3.1). */
  | 'shape'
  /** A new topic's name or example is empty once tidied (D2). */
  | 'new_topic_unusable'
  /**
   * A new topic's name or example holds a known name, a taken-out detail, a contact detail or a
   * placeholder (spec 06 C14).
   */
  | 'new_topic_identifies';

/** What checking an answer gives: the outcome to show, or which check failed. */
export type AnswerCheck =
  | { readonly ok: true; readonly outcome: TidyOutcome }
  | { readonly ok: false; readonly failedCheck: FailedAnswerCheck };

/** Everything the checks need for one blocker. */
export interface AnswerCheckInput {
  /** The provider's raw answer, as `TidyProvider.complete` resolved it. */
  readonly rawAnswer: unknown;
  /** What the founder typed, exactly. */
  readonly typedText: string;
  /** The same text after layer 1, with what was taken out. It is what the provider was sent. */
  readonly scrubbed: ScrubbedText;
  /** The names the OS holds for this founder (`buildKnownNames`). */
  readonly knownNames: readonly KnownName[];
  /** The topic list that was sent with the request, in its fixed order. */
  readonly topics: readonly Topic[];
  /** Makes the signed offer of a new topic for this founder (`new-topic-offer.ts`). */
  readonly signOffer: (proposal: NewTopicProposal) => string;
}

type Checked<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly failedCheck: FailedAnswerCheck };

function passed<Value>(value: Value): Checked<Value> {
  return { ok: true, value };
}

function failed(failedCheck: FailedAnswerCheck): Checked<never> {
  return { ok: false, failedCheck };
}

/** What every card of one answer is checked against. */
interface CheckContext {
  /**
   * Finds, in one part of the answer, the names the OS holds for this founder, every contact
   * detail, and everything layer 1 took out of the whole typed text (spec 05 D3.4). Built once
   * for the answer (`buildScrubber`), so no pattern is compiled again for each part.
   */
  readonly scrub: Scrubber;
  readonly topics: readonly Topic[];
  readonly topicsById: ReadonlyMap<string, Topic>;
  readonly signOffer: (proposal: NewTopicProposal) => string;
}

// ---------------------------------------------------------------------------------------------
// Check 2: names and taken-out details in the text parts (C5)
// ---------------------------------------------------------------------------------------------

/**
 * Replaces what layer 3 finds in one text part, and notes the kinds of thing it replaced.
 *
 * What it replaced is said in plain words ("a colleague", "our company"), and so is a
 * placeholder the provider wrote back although the request asks it not to: the card is what the
 * founder posts, so it never shows a placeholder.
 */
function scrubPart(text: string, check: CheckContext, kindsFound: TakenOutKind[]): string {
  const result = check.scrub(text);
  kindsFound.push(...result.replacements.map((replacement) => replacement.kind));
  return swapPlaceholdersForPlainWords(result.text);
}

/** Does the text hold a known name, a taken-out detail or a contact detail. */
function identifies(text: string, check: CheckContext): boolean {
  return check.scrub(text).replacements.length > 0;
}

/**
 * Does the text hold a C6 placeholder. In a new topic's name a placeholder stands exactly where
 * a known name was, so the name still points to one person or company (spec 06 C14). In an entry
 * of "We took out" it is a value's stand-in where a kind of thing belongs (C7).
 */
function holdsPlaceholder(text: string): boolean {
  return stripPlaceholders(text) !== text;
}

/** The form two entries of "We took out" are compared in: capitals, spacing and a full stop ignored. */
function comparableEntry(entry: string): string {
  return entry.trim().replace(/\.+$/, '').replace(/\s+/g, ' ').toLowerCase();
}

/**
 * C7: "We took out: ...": what our server replaced, then what the AI listed, repeats removed.
 * Every entry is a kind of thing. An entry of the AI's list that holds a name or a detail is
 * left out; the kind of thing it held is listed instead. An entry the AI wrote with a placeholder
 * in it ("[name]'s employer") is left out as well: the list is shown as it is, and a card never
 * shows a placeholder. What a placeholder of the request stood for was taken out by our server,
 * so its kind is on the list already.
 */
function mergeTookOut(
  ourKinds: readonly TakenOutKind[],
  listedByAi: readonly string[],
  check: CheckContext,
): string[] {
  const kinds = [...ourKinds];
  const safeEntries: string[] = [];
  for (const entry of listedByAi) {
    const found = check.scrub(entry).replacements;
    if (found.length > 0) kinds.push(...found.map((replacement) => replacement.kind));
    else if (!holdsPlaceholder(entry)) safeEntries.push(entry.trim().replace(/\.+$/, ''));
  }

  const entries = new Map<string, string>();
  for (const entry of [...kinds.map((kind) => TOOK_OUT_WORDS[kind]), ...safeEntries]) {
    const key = comparableEntry(entry);
    if (key !== '' && !entries.has(key)) entries.set(key, entry);
  }
  return [...entries.values()];
}

// ---------------------------------------------------------------------------------------------
// Check 3: the topic
// ---------------------------------------------------------------------------------------------

/** The current topics among the ids given, in the order given, each once, at most three. */
function listedTopics(topicIds: readonly (string | null)[], check: CheckContext): Topic[] {
  const found = new Map<string, Topic>();
  for (const topicId of topicIds) {
    const topic = topicId === null ? undefined : check.topicsById.get(topicId);
    if (topic !== undefined) found.set(topic.id, topic);
  }
  return [...found.values()].slice(0, MAX_TOPIC_GUESSES);
}

/** Spec 06 D1.3, C13: a very short text is "too vague"; what the AI named becomes the guesses. */
function tooVagueFrom(answer: TidyAnswerTopic, check: CheckContext): TidyTopicResult {
  const namedIds =
    answer.verdict === 'placed'
      ? [answer.topic_id]
      : answer.verdict === 'not_sure'
        ? answer.guesses
        : [answer.closest_topic_id];
  return {
    kind: 'not_sure',
    reason: 'too_vague',
    guesses: listedTopics(namedIds, check),
    guessedBy: 'ai',
  };
}

/** Spec 06 C8: a placed id must be on the current list, or the card says "Topic: pick one". */
function placedTopic(topicId: string, check: CheckContext): TidyTopicResult {
  const topic = check.topicsById.get(topicId);
  return topic === undefined
    ? { kind: 'not_sure', reason: 'no_verdict', guesses: [], guessedBy: 'ai' }
    : { kind: 'placed', topic };
}

/** D2: a new topic under a current broad topic takes that broad topic's own spelling. */
function withListedBroadName(proposal: NewTopicProposal, check: CheckContext): NewTopicProposal {
  const wanted = normaliseTopicName(proposal.broadName);
  const listed = check.topics.find((topic) => normaliseTopicName(topic.broadName) === wanted);
  return listed === undefined ? proposal : { ...proposal, broadName: listed.broadName };
}

/**
 * True when the name is one of the main list's topics (broad topics), "Something else" aside.
 * `check.topics` is the main list (`topics.listActiveTopics`).
 */
function isListedTopicName(broadName: string, check: CheckContext): boolean {
  const wanted = normaliseTopicName(broadName);
  return check.topics.some(
    (topic) => !topic.isCatchAll && normaliseTopicName(topic.broadName) === wanted,
  );
}

/** 30 Nov: a new topic offered by the AI step is not offered; its closest subtopic is a guess. */
function notSureInstead(closestTopicId: string | null, check: CheckContext): TidyTopicResult {
  return {
    kind: 'not_sure',
    reason: 'no_verdict',
    guesses: listedTopics([closestTopicId], check),
    guessedBy: 'ai',
  };
}

/** Spec 06 C11, C14, D3: checks a suggested new subtopic and turns it into an offer. */
function offeredTopic(
  answer: Extract<TidyAnswerTopic, { verdict: 'nothing_fits' }>,
  check: CheckContext,
): Checked<TidyTopicResult> {
  const parsed = newTopicProposalSchema.safeParse({
    broadName: answer.new_topic.broad_name,
    specificName: answer.new_topic.specific_name,
    example: answer.new_topic.example,
  });
  if (!parsed.success) return failed('new_topic_unusable');

  const proposal = withListedBroadName(parsed.data, check);

  // D3: checked against the list when the card is made. The database checks again at the save.
  const wanted = normaliseTopicName(proposal.specificName);
  const alreadyListed = check.topics.find(
    (topic) => normaliseTopicName(topic.specificName) === wanted,
  );
  if (alreadyListed !== undefined) return passed({ kind: 'placed', topic: alreadyListed });

  // 30 Nov: a new subtopic only, under a topic of the main list. Nothing of a new topic of the
  // AI step's own is shown, so its names need no further check.
  if (!isListedTopicName(proposal.broadName, check)) {
    return passed(notSureInstead(answer.closest_topic_id, check));
  }

  const shownToEveryFounder = [proposal.broadName, proposal.specificName, proposal.example ?? ''];
  if (shownToEveryFounder.some((text) => identifies(text, check) || holdsPlaceholder(text))) {
    return failed('new_topic_identifies');
  }

  return passed({
    kind: 'nothing_fits',
    proposal,
    offerToken: check.signOffer(proposal),
    closestTopic:
      answer.closest_topic_id === null
        ? null
        : (check.topicsById.get(answer.closest_topic_id) ?? null),
  });
}

function checkTopic(
  answer: TidyAnswerTopic,
  isVeryShort: boolean,
  check: CheckContext,
): Checked<TidyTopicResult> {
  if (isVeryShort) return passed(tooVagueFrom(answer, check));
  switch (answer.verdict) {
    case 'placed':
      return passed(placedTopic(answer.topic_id, check));
    case 'not_sure':
      return passed(tooVagueFrom(answer, check));
    case 'nothing_fits':
      return offeredTopic(answer, check);
  }
}

/** What to save as `topic_certainty` for each topic result (spec 06 C7). */
function certaintyOf(topic: TidyTopicResult): TopicCertainty {
  if (topic.kind !== 'not_sure') return 'placed';
  return topic.reason === 'too_vague' ? 'not_sure' : 'picked';
}

// ---------------------------------------------------------------------------------------------
// One card
// ---------------------------------------------------------------------------------------------

/** The part of the founder's text one card is about. */
interface CardSource {
  /** The founder's own words for this card, exactly as typed. */
  readonly ownWords: string;
  /** The same stretch as the provider was sent it: what the "very short" check reads. */
  readonly sentText: string;
  /** What layer 1 took out of this stretch. */
  readonly takenOutHere: readonly Replacement[];
}

/** Spec 05 A5 part 3: a headline is one line. A line break or a run of spaces becomes one space. */
function onOneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function buildCard(
  card: TidyAnswerCard,
  source: CardSource,
  check: CheckContext,
): Checked<TidiedBlocker> {
  const topic = checkTopic(card.topic, isVeryShortText(source.sentText), check);
  if (!topic.ok) return topic;

  const kindsFound = source.takenOutHere.map((replacement) => replacement.kind);
  const wording = scrubPart(card.wording, check, kindsFound).trim();
  const headline = onOneLine(scrubPart(card.headline, check, kindsFound));
  // The shape asks for one character or more; a card of spaces alone is no card (spec 05 D3.1).
  if (wording === '' || headline === '') return failed('shape');
  const wouldHelp = scrubPart(card.would_help ?? '', check, kindsFound).trim();
  // C11: no verdict from the provider is saved as "not checked", and the warning shows (B4).
  const anonymity: Anonymity = card.anonymity ?? 'not_checked';

  return passed({
    ownWords: source.ownWords,
    // The plain words can be longer than the name they stand for: the limits are applied again.
    headline: cutToLength(headline, MAX_HEADLINE_LENGTH),
    wording: cutToLength(wording, MAX_BLOCKER_TEXT_LENGTH),
    tookOut: mergeTookOut(kindsFound, card.identifying, check),
    wouldHelp: wouldHelp === '' ? null : cutToLength(wouldHelp, MAX_WOULD_HELP_LENGTH),
    anonymity,
    showsRecognitionWarning: anonymity !== 'yes',
    isPersonal: card.is_personal,
    topic: topic.value,
    topicCertainty: certaintyOf(topic.value),
  });
}

// ---------------------------------------------------------------------------------------------
// Check 4: two problems (B9; spec 06 C18)
// ---------------------------------------------------------------------------------------------

/**
 * Finds a part's `own_words` in the text the provider was sent, word for word. Only the white
 * space between words may differ (a provider often turns a line break into a space).
 *
 * @returns the stretch as `[start, end)` in the sent text, or null when it is not there.
 */
function findStretch(
  sentText: string,
  ownWords: string,
): { readonly start: number; readonly end: number } | null {
  const words = ownWords.trim().split(/\s+/).map(escapeForPattern);
  if (words.length === 1 && words[0] === '') return null;
  const match = new RegExp(words.join('\\s+'), 'u').exec(sentText);
  return match === null ? null : { start: match.index, end: match.index + match[0].length };
}

/** A stretch of the typed text, as `[start, end)`. */
interface Range {
  readonly start: number;
  readonly end: number;
}

/** The part of the founder's typed text that one half of a split is about. */
function sourceOfHalf(half: TidyAnswerHalf, input: AnswerCheckInput): (CardSource & Range) | null {
  const stretch = findStretch(input.scrubbed.text, half.own_words);
  if (stretch === null) return null;
  const range = originalRangeOf(input.scrubbed, stretch.start, stretch.end);
  return {
    ...range,
    ownWords: input.typedText.slice(range.start, range.end),
    sentText: input.scrubbed.text.slice(stretch.start, stretch.end),
    takenOutHere: input.scrubbed.replacements.filter(
      (replacement) => replacement.start >= range.start && replacement.end <= range.end,
    ),
  };
}

/** What makes two cards "different topics": the listed topic, or the new topic's name. */
function topicKey(topic: TidyTopicResult): string | null {
  if (topic.kind === 'placed') return `listed:${topic.topic.id}`;
  if (topic.kind === 'nothing_fits')
    return `new:${normaliseTopicName(topic.proposal.specificName)}`;
  return null;
}

/**
 * B9, spec 06 C18: the two cards of a split, or null when the split does not hold up. Then the
 * box stays one blocker.
 */
function buildSplit(
  halves: readonly TidyAnswerHalf[],
  input: AnswerCheckInput,
  check: CheckContext,
): readonly [TidiedBlocker, TidiedBlocker] | null {
  const [firstHalf, secondHalf] = halves;
  if (firstHalf === undefined || secondHalf === undefined) return null;

  const firstSource = sourceOfHalf(firstHalf, input);
  const secondSource = sourceOfHalf(secondHalf, input);
  if (firstSource === null || secondSource === null) return null;
  const overlap = firstSource.start < secondSource.end && secondSource.start < firstSource.end;
  if (overlap) return null;

  const first = buildCard(firstHalf, firstSource, check);
  const second = buildCard(secondHalf, secondSource, check);
  if (!first.ok || !second.ok) return null;

  const firstKey = topicKey(first.value.topic);
  const secondKey = topicKey(second.value.topic);
  if (firstKey === null || secondKey === null || firstKey === secondKey) return null;
  return [first.value, second.value];
}

// ---------------------------------------------------------------------------------------------
// The whole answer
// ---------------------------------------------------------------------------------------------

/**
 * Spec 05 A3.7, D3: checks one raw answer of the AI seam and builds what the preview shows.
 *
 * @returns the outcome when the answer passes: "not a blocker", or the card for the whole box
 *   with the two cards of a split when one holds up. Otherwise which check failed; the caller
 *   then shows the fallback card (spec 05 A3.8). Nothing of the answer is in a failure.
 */
export function checkTidyAnswer(input: AnswerCheckInput): AnswerCheck {
  const parsed = tidyAnswerSchema.safeParse(input.rawAnswer);
  if (!parsed.success) return { ok: false, failedCheck: 'shape' };
  const answer = parsed.data;

  if (!answer.is_blocker) return { ok: true, outcome: { kind: 'not_a_blocker', source: 'ai' } };
  if (answer.blocker === null) return { ok: false, failedCheck: 'shape' };

  const check: CheckContext = {
    scrub: buildScrubber(input.knownNames, input.scrubbed.replacements),
    topics: input.topics,
    topicsById: new Map(input.topics.map((topic) => [topic.id, topic])),
    signOffer: input.signOffer,
  };

  const asOne = buildCard(
    answer.blocker,
    {
      ownWords: input.typedText,
      sentText: input.scrubbed.text,
      takenOutHere: input.scrubbed.replacements,
    },
    check,
  );
  if (!asOne.ok) return asOne;

  const split = answer.split === null ? null : buildSplit(answer.split, input, check);
  return { ok: true, outcome: { kind: 'blocker', source: 'ai', asOne: asOne.value, split } };
}
