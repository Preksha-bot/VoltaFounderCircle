/**
 * STAND-IN for the AI service behind the tidy step: local, rule-based, no network call
 * (ASSUMPTIONS A1, C1, C9).
 *
 * It implements `TidyProvider` and answers in the SAME raw JSON shape a real provider is asked
 * for (`tidyAnswerSchema` in `src/features/tidy/schemas.ts`), so its answer goes through every
 * check a real answer would (C9): the shape, the topic id, names coming back. A connection
 * cannot import a feature, so the shape is written out here by hand (`RulesAnswer`);
 * `tests/dataset/tidy` parses every answer it gives for the made-up dataset with the feature's
 * own schema, so the two cannot drift apart unnoticed.
 *
 * What it can do (C9), and how:
 * - Place a topic by the word rules (`./word-rules.ts`): the best-scoring listed topic, when it
 *   reaches `MIN_GUESS_SCORE`. Otherwise it says "not sure".
 * - Say "not sure" for very short text (spec 06 D1.3), with the word rules' guesses.
 * - Spot "nothing this month": a short text that opens with one of a few set phrases, when what
 *   follows the phrase does not read as a problem (spec 06 C15: if in doubt, it is a blocker).
 * - Spot two problems by simple cues: the word "separately", or a later sentence that opens
 *   with "also" ("I'm also ...", "Another thing ..."), when each part gets a different topic
 *   (spec 06 C18). Never in a text of more than 60 words: a long text is one ask with a ramble
 *   round it (spec 05 A4.6), and the stand-in cannot tell the ask from the ramble.
 * - Suggest a new topic from a short made-up list (`./standin-new-topics.ts`), when one of them
 *   scores higher than every listed topic. Once such a topic is on the list it places into it.
 *   It knows its own topic on the list by its name, or by its one-line example. A rename by
 *   Volta staff (D6; Laura 20 Nov, L5) changes the names and leaves the id and the example, so a
 *   renamed topic is still recognised and no second topic is offered beside it. Once staff MERGE
 *   one away it has left the list: the stand-in offers the old name again, and the database
 *   saves the blocker under the topic it was merged into. A real provider reads the whole
 *   current list with every request (spec 06 C17) and has no such limit.
 *
 * What it cannot do: reword. The wording is the text it was sent with each placeholder (C6)
 * said in plain words (`swapPlaceholdersForPlainWords` in `./word-rules.ts`, which the tidy
 * feature's fallback card uses too); the headline is cut from the first sentence, or from what
 * follows a phrase such as "Real blocker:"; "Would help" is never filled; nothing is listed as
 * identifying; and it gives no anonymity verdict (C11), so its cards carry the recognition
 * warning.
 *
 * It reads nothing but the request, keeps nothing, and logs nothing (privacy rules 5 and 6).
 */

import 'server-only';

import { cutHeadline } from '@/lib/headline';

import type { TidyProvider, TidyProviderRequest, TidyTopicOption } from '../types';

import { SUGGESTIBLE_NEW_TOPICS, type SuggestibleTopic } from './standin-new-topics';
import {
  capitaliseFirst,
  countWords,
  guessTopics,
  isVeryShortText,
  MIN_GUESS_SCORE,
  prepareForWordRules,
  readMarkedOffBlockerText,
  scoreAgainstWordRules,
  scoreTopics,
  swapPlaceholdersForPlainWords,
} from './word-rules';

// ---------------------------------------------------------------------------------------------
// The answer, in the shape of `tidyAnswerSchema` (src/features/tidy/schemas.ts)
// ---------------------------------------------------------------------------------------------

type RulesTopicAnswer =
  | { readonly verdict: 'placed'; readonly topic_id: string }
  | { readonly verdict: 'not_sure'; readonly guesses: readonly string[] }
  | {
      readonly verdict: 'nothing_fits';
      readonly closest_topic_id: string | null;
      readonly closest_fit: 'none' | 'loose';
      readonly new_topic: {
        readonly broad_name: string;
        readonly specific_name: string;
        readonly example: string | null;
      };
    };

interface RulesCardAnswer {
  readonly identifying: readonly string[];
  readonly wording: string;
  readonly headline: string;
  readonly would_help: null;
  readonly anonymity: null;
  readonly is_personal: false;
  readonly topic: RulesTopicAnswer;
}

interface RulesHalfAnswer extends RulesCardAnswer {
  readonly own_words: string;
}

interface RulesAnswer {
  readonly is_blocker: boolean;
  readonly blocker: RulesCardAnswer | null;
  readonly split: readonly [RulesHalfAnswer, RulesHalfAnswer] | null;
}

// ---------------------------------------------------------------------------------------------
// "Nothing this month"
// ---------------------------------------------------------------------------------------------

/** The longest text that can be read as "nothing to share". A real blocker says more. */
const NOTHING_TO_SHARE_MAX_WORDS = 12;

/**
 * How a "nothing to share" text opens: one of a few set phrases, then at most a "this month" or
 * "right now", then the end of the clause. Kept narrow on purpose: a real blocker read as
 * nothing to share would be lost without a word (spec 06 C15), so "Nothing is working", "None
 * of our pilots converted" and "All good candidates want more money" must not match.
 */
const NOTHING_TO_SHARE_OPENING =
  /^\W*(?:nothing(?: new)?|none|no (?:new |real )?blockers?|nope|n\/a|all good|not this (?:month|time))(?: (?:this (?:month|time|week)|right now|at the moment|for now|to (?:share|report|add)|from (?:me|us)))*\s*(?:[.,;:!…–—-]|$)/i;

/** A word that takes back what the opening said ("Nothing new, but cash is tight"). */
const TAKES_IT_BACK = /\b(?:but|except|although|though|however|apart from|other than)\b/i;

/**
 * Words that say something is wrong or asked for. After the opening phrase they mean the
 * founder went on to describe a problem ("Nothing new. Still can't hire a developer.").
 */
const PROBLEM_CUE =
  /\?|\b(?:can't|cannot|can not|won't|stuck|struggl\w*|need(?:s|ed)?|help|problems?|issues?|worr\w+|los[te]|losing|fail\w*|unsure|not sure|how (?:do|can|to))\b/i;

/**
 * Does what follows a "nothing to share" opening read as a problem after all: it holds a
 * question or a problem word, or the word rules can place it under a topic.
 */
function readsAsAProblem(text: string, topicOptions: readonly TidyTopicOption[]): boolean {
  if (PROBLEM_CUE.test(prepareForWordRules(text))) return true;
  const listedIds = topicOptions.map((option) => option.id);
  return guessTopics(text, listedIds).length > 0 || bestNewTopic(text) !== null;
}

/**
 * Spec 06 C15: a real blocker read as "nothing to share" would be lost without a word, so every
 * doubt ends in a card. "Nothing to share" needs all of: a short text, a set opening phrase,
 * nothing taking it back, and nothing after the phrase that reads as a problem.
 */
function isNothingToShare(text: string, topicOptions: readonly TidyTopicOption[]): boolean {
  if (countWords(text) > NOTHING_TO_SHARE_MAX_WORDS || TAKES_IT_BACK.test(text)) return false;
  const opening = NOTHING_TO_SHARE_OPENING.exec(text);
  if (opening === null) return false;
  return !readsAsAProblem(text.slice(opening[0].length), topicOptions);
}

// ---------------------------------------------------------------------------------------------
// The headline: cut from the wording, which is the text sent with its placeholders swapped
// ---------------------------------------------------------------------------------------------

/** A phrase a founder uses to say "here is the actual ask", up to its colon. */
const REAL_ASK_CUE =
  /\b(?:real (?:thing|blocker|problem|issue|question)|what (?:i'm|i am|we're|we are) (?:actually|really) stuck on)\b[^:.!?\n]{0,40}:\s*/i;

/**
 * Cuts a headline from the wording: from the sentence after a "real ask" phrase when there is
 * one, otherwise from the first sentence.
 */
function headlineFor(wording: string): string {
  const cue = REAL_ASK_CUE.exec(wording);
  const afterCue = cue === null ? '' : cutHeadline(wording.slice(cue.index + cue[0].length));
  const headline = afterCue === '' ? cutHeadline(wording) : afterCue;
  return capitaliseFirst(headline);
}

// ---------------------------------------------------------------------------------------------
// The topic
// ---------------------------------------------------------------------------------------------

/** The lowest score at which a new topic from the made-up list is suggested. */
const NEW_TOPIC_MIN_SCORE = 3;

interface ScoredNewTopic {
  readonly topic: SuggestibleTopic;
  readonly score: number;
}

/** Compares topic names the way the list does: capitals and spacing ignored (D3). */
function normaliseName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The best-scoring topic of the made-up list, or null when none scores. A tie keeps list order. */
function bestNewTopic(text: string): ScoredNewTopic | null {
  const preparedText = prepareForWordRules(text);
  let best: ScoredNewTopic | null = null;
  for (const topic of SUGGESTIBLE_NEW_TOPICS) {
    const score = scoreAgainstWordRules(preparedText, topic.rules);
    if (score > 0 && (best === null || score > best.score)) best = { topic, score };
  }
  return best;
}

/**
 * Finds a topic of the made-up list on the current list (D3): by its name, or by its one-line
 * example. The example is the stand-in's own line, saved with the topic when a founder accepted
 * it, and a rename by Volta staff leaves it as it was (D6; Laura 20 Nov, L5). So a renamed
 * topic is placed into, and the old name is not offered a second time beside it.
 */
function findOnList(
  topic: SuggestibleTopic,
  topicOptions: readonly TidyTopicOption[],
): TidyTopicOption | undefined {
  const name = normaliseName(topic.specificName);
  const example = normaliseName(topic.example);
  return topicOptions.find(
    (option) =>
      normaliseName(option.specificName) === name ||
      (option.example !== null && normaliseName(option.example) === example),
  );
}

/**
 * Decides the topic part of an answer: very short text first (spec 06 D1.3), then a new topic
 * that outscores every listed one, then the best listed topic, then "not sure".
 */
function topicFor(text: string, topicOptions: readonly TidyTopicOption[]): RulesTopicAnswer {
  const listedIds = topicOptions.map((option) => option.id);
  if (isVeryShortText(text)) return { verdict: 'not_sure', guesses: guessTopics(text, listedIds) };

  const [bestListed] = scoreTopics(text, listedIds);
  const bestListedScore = bestListed?.score ?? 0;
  const bestNew = bestNewTopic(text);

  if (bestNew !== null && bestNew.score >= NEW_TOPIC_MIN_SCORE && bestNew.score > bestListedScore) {
    const alreadyListed = findOnList(bestNew.topic, topicOptions);
    if (alreadyListed !== undefined) return { verdict: 'placed', topic_id: alreadyListed.id };
    const hasCloseTopic = bestListed !== undefined && bestListedScore >= MIN_GUESS_SCORE;
    return {
      verdict: 'nothing_fits',
      closest_topic_id: hasCloseTopic ? bestListed.topicId : null,
      closest_fit: hasCloseTopic ? 'loose' : 'none',
      new_topic: {
        broad_name: bestNew.topic.broadName,
        specific_name: bestNew.topic.specificName,
        example: bestNew.topic.example,
      },
    };
  }

  if (bestListed !== undefined && bestListedScore >= MIN_GUESS_SCORE) {
    return { verdict: 'placed', topic_id: bestListed.topicId };
  }
  return { verdict: 'not_sure', guesses: guessTopics(text, listedIds) };
}

// ---------------------------------------------------------------------------------------------
// One card, and two problems
// ---------------------------------------------------------------------------------------------

function cardFor(text: string, topicOptions: readonly TidyTopicOption[]): RulesCardAnswer {
  // Spec 05 A4.3: where nothing was swapped the wording is the founder's own text, letter for
  // letter. A text typed without its first capital keeps it that way; only the headline gets one.
  const wording = swapPlaceholdersForPlainWords(text.trim());
  return {
    identifying: [],
    wording,
    headline: headlineFor(wording),
    would_help: null,
    anonymity: null,
    is_personal: false,
    topic: topicFor(text, topicOptions),
  };
}

/** Spec 05 A4.6: over this many words a text is one ask with a ramble round it. Never split. */
const SPLIT_MAX_WORDS = 60;

/** "..., and separately we ...": the connective is dropped; the two parts lie either side. */
const SEPARATELY_CUE = /[,;.]?\s*(?:\b(?:and|but)\s+)?\bseparately\b[,:]?\s+/i;

/** How a later sentence opens when it starts a second problem. The sentence itself is kept. */
const ALSO_CUE =
  /^(?:also\b|another (?:thing|problem|issue|blocker)\b|second(?:ly)?[,:]|on top of that\b|(?:i'm|i am|we're|we are|i|we) also\b)/i;

/** "Two things." and the like, opening the text. Not part of either problem. */
const COUNT_PREAMBLE =
  /^\s*(?:two|2|a couple of|a few) (?:things|problems|issues|blockers)\s*[.:!]\s*/i;

/** The start of each sentence after the first, as an index into the text. */
function laterSentenceStarts(text: string): number[] {
  return [...text.matchAll(/[.!?]+\s+(?=\S)/g)].map((end) => end.index + end[0].length);
}

/** Cuts the text in two at the first cue, or returns null when there is none. */
function cutAtCue(text: string): readonly [string, string] | null {
  const separately = SEPARATELY_CUE.exec(text);
  if (separately !== null) {
    return [text.slice(0, separately.index), text.slice(separately.index + separately[0].length)];
  }
  const start = laterSentenceStarts(text).find((index) => ALSO_CUE.test(text.slice(index)));
  return start === undefined ? null : [text.slice(0, start), text.slice(start)];
}

/** What makes two topic answers "different topics": the listed id, or the new topic's name. */
function topicKey(topic: RulesTopicAnswer): string | null {
  if (topic.verdict === 'placed') return `listed:${topic.topic_id}`;
  if (topic.verdict === 'nothing_fits')
    return `new:${normaliseName(topic.new_topic.specific_name)}`;
  return null;
}

/**
 * Spec 06 C18: finds two problems in one text. Two only when a cue cuts the text in two, each
 * part is long enough to place, and the parts get different topics.
 */
function findTwoProblems(
  text: string,
  topicOptions: readonly TidyTopicOption[],
): readonly [RulesHalfAnswer, RulesHalfAnswer] | null {
  if (countWords(text) > SPLIT_MAX_WORDS) return null;
  const parts = cutAtCue(text);
  if (parts === null) return null;

  const first = parts[0].replace(COUNT_PREAMBLE, '').trim();
  const second = parts[1].trim();
  if (isVeryShortText(first) || isVeryShortText(second)) return null;

  const firstCard = cardFor(first, topicOptions);
  const secondCard = cardFor(second, topicOptions);
  const firstKey = topicKey(firstCard.topic);
  const secondKey = topicKey(secondCard.topic);
  if (firstKey === null || secondKey === null || firstKey === secondKey) return null;

  return [
    { own_words: first, ...firstCard },
    { own_words: second, ...secondCard },
  ];
}

// ---------------------------------------------------------------------------------------------
// The provider
// ---------------------------------------------------------------------------------------------

function answerByRules(request: TidyProviderRequest): RulesAnswer {
  const text = readMarkedOffBlockerText(request.blockerText);
  if (isNothingToShare(text, request.topicOptions)) {
    return { is_blocker: false, blocker: null, split: null };
  }
  return {
    is_blocker: true,
    blocker: cardFor(text, request.topicOptions),
    split: findTwoProblems(text, request.topicOptions),
  };
}

/** Thrown when a request was abandoned before the stand-in answered. Carries nothing of it. */
export class TidyRequestAbandonedError extends Error {
  constructor() {
    super('The tidy request was abandoned.');
    this.name = 'TidyRequestAbandonedError';
  }
}

/**
 * Builds the rule-based stand-in for the AI service (C9). It answers at once, from the request
 * alone, and never makes a network call.
 *
 * @returns a `TidyProvider` named `standin-rules`. `complete` resolves to plain JSON data in
 *   the tidy step's answer shape, and rejects only when the request's signal was already
 *   aborted.
 */
export function createRulesTidyProvider(): TidyProvider {
  return {
    name: 'standin-rules',
    complete(request) {
      if (request.signal.aborted) return Promise.reject(new TidyRequestAbandonedError());
      return Promise.resolve(answerByRules(request));
    },
  };
}
