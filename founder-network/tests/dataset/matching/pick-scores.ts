/**
 * Scores the matching rule against who a person would pick (F7; spec 06 K, L; spec 09 Part C;
 * Laura 20 Nov, L3).
 *
 * For every blocker the dataset lists who a person would choose as helper (`person_would_pick`)
 * and who would be fine (`person_would_accept`). This file runs the rule for each blocker on its
 * own and counts the measures of spec 06 K.
 *
 * Since 23 Nov a blocker is put to two founders over a month, one at a time (E1, E4), so "asked"
 * is counted twice over:
 * - THE FIRST ASK: week 1's run, the best strong match. Every blocker with a strong match gets
 *   it.
 * - BOTH ASKS: week 1's and week 2's. The second goes out only when the first founder has not
 *   said "I can help", and goes to a partial match when no strong one is left. This is the most
 *   the rule sends about a blocker in a month.
 *
 * The draft's own figures (spec 06 K) were counted with up to three strong matches asked in week
 * 1. They are not comparable with either count and are printed beside them only as the record.
 *
 * The main counts use the 50 one-problem blockers, as the draft's do; the eight halves of the
 * four two-problem blockers come into one measure only.
 *
 * Pure counting over plain data: no database, no clock.
 */

import type { MatchingTopic } from '@/features/matching';

import {
  askAlone,
  toBlocker,
  type AskedAlone,
  type DatasetCase,
  type MatchingDataset,
} from './matching-dataset';

/** A topic list to score the rule on, and the topic each blocker has under it. */
export interface TopicListVariant {
  /** A word for the printed lines. */
  readonly name: string;
  readonly topics: readonly MatchingTopic[];
  /** The topic a blocker is filed under on this list; undefined keeps the reference topic. */
  readonly topicIdFor: (datasetCase: DatasetCase) => string | undefined;
}

/**
 * What the pass marks of spec 06 L measure, for one way of counting "asked". Every field is a
 * number of blockers or of asks.
 */
export interface AskedScores {
  /** With a clear pick: at least one pick is asked. */
  readonly atLeastOnePickAsked: number;
  /** With a clear pick: every pick is asked. */
  readonly everyPickAsked: number;
  /** Of all one-problem blockers: someone a person would neither pick nor accept is asked. */
  readonly wrongPersonAsked: number;
  /** Pick nobody: someone a person would neither pick nor accept is asked. */
  readonly pickNobodyWrongPersonAsked: number;
  /** Asks over all one-problem blockers, and whom they go to. */
  readonly asks: number;
  readonly asksToAPick: number;
  readonly asksToAnAcceptable: number;
  readonly asksToNeither: number;
  /** How many of the asks went to a strong match, and how many to a partial one. */
  readonly asksToAStrongMatch: number;
  readonly asksToAPartialMatch: number;
}

/** The counts of spec 06 K for one topic list. Every field is a number of blockers or of asks. */
export interface PickScores {
  /** Real blockers that hold one problem (50). */
  readonly oneProblemBlockers: number;
  /** Of those, the ones a person has a clear pick for (37). */
  readonly withClearPick: number;
  /** Of those, the ones a person would pick nobody for (13). */
  readonly pickNobody: number;
  /** "Asked" is week 1's ask alone: the best strong match. */
  readonly firstAsk: AskedScores;
  /** "Asked" is week 1's ask and week 2's: the blocker's two asks of the month. */
  readonly bothAsks: AskedScores;
  /** With a clear pick: every pick is somewhere in the rule's strong list. */
  readonly everyPickInStrongList: number;
  /** With a clear pick: the strong list has two people or fewer. */
  readonly strongListOfTwoOrFewer: number;
  /** Pick nobody: the rule has a strong match all the same. */
  readonly pickNobodyButStrongMatch: number;
  /** Partial-match places over all one-problem blockers, and how many hold a pick or acceptable. */
  readonly partialPlaces: number;
  readonly partialPlacesWithAPick: number;
  readonly partialPlacesWithAnAcceptable: number;
  /** Blockers and halves with a clear pick, the eight halves counted in. */
  readonly withClearPickHalvesIncluded: number;
  /** Of those, every pick is in the strong list. */
  readonly everyPickInStrongListHalvesIncluded: number;
}

/** One founder the rule asked about a case, with how close a match they are. */
interface AskedFounder {
  readonly helperId: string;
  readonly matchKind: 'strong' | 'partial';
}

/** One blocker with what the rule did for it on its own. */
export interface ScoredCase {
  readonly datasetCase: DatasetCase;
  /** Who is asked in week 1's run: the best strong match, or nobody. */
  readonly askedFirst: readonly AskedFounder[];
  /** Who is asked in week 1's run and in week 2's, in order: none, one or two founders. */
  readonly askedInBothRuns: readonly AskedFounder[];
  /** Founder ids of the whole strong list, in order. */
  readonly strong: readonly string[];
  /** Founder ids of the whole partial list, in order. */
  readonly partial: readonly string[];
}

function toAskedFounder(ask: AskedAlone['everyRun'][number]): AskedFounder {
  return { helperId: ask.helperId, matchKind: ask.reason.matchKind };
}

function helperIdsOf(asks: AskedAlone['everyRun'], matchKind: 'strong' | 'partial'): string[] {
  return asks.filter((ask) => ask.reason.matchKind === matchKind).map((ask) => ask.helperId);
}

/** Runs the rule for one case on its own, on the given topic list. */
export function scoreCase(
  dataset: MatchingDataset,
  datasetCase: DatasetCase,
  variant: TopicListVariant,
): ScoredCase {
  const topicId = variant.topicIdFor(datasetCase);
  const blocker = toBlocker(dataset, datasetCase, topicId === undefined ? {} : { topicId });
  const { firstRun, secondRun, everyRun } = askAlone(dataset, blocker, variant.topics);
  return {
    datasetCase,
    askedFirst: firstRun.map(toAskedFounder),
    askedInBothRuns: [...firstRun, ...secondRun].map(toAskedFounder),
    strong: helperIdsOf(everyRun, 'strong'),
    partial: helperIdsOf(everyRun, 'partial'),
  };
}

function count<Item>(items: readonly Item[], isCounted: (item: Item) => boolean): number {
  return items.filter(isCounted).length;
}

function sum<Item>(items: readonly Item[], amountOf: (item: Item) => number): number {
  return items.reduce((total, item) => total + amountOf(item), 0);
}

function hasClearPick(scored: ScoredCase): boolean {
  return scored.datasetCase.wouldPick.length > 0;
}

function picksIn(scored: ScoredCase, helperIds: readonly string[]): number {
  return count(helperIds, (id) => scored.datasetCase.wouldPick.includes(id));
}

function acceptablesIn(scored: ScoredCase, helperIds: readonly string[]): number {
  return count(helperIds, (id) => scored.datasetCase.wouldAccept.includes(id));
}

/** The founders among `helperIds` that a person would neither pick nor accept for the case. */
function neitherPickedNorAccepted(scored: ScoredCase, helperIds: readonly string[]): string[] {
  const { wouldPick, wouldAccept } = scored.datasetCase;
  return helperIds.filter((id) => !wouldPick.includes(id) && !wouldAccept.includes(id));
}

function hasEveryPickIn(scored: ScoredCase, helperIds: readonly string[]): boolean {
  return scored.datasetCase.wouldPick.every((pick) => helperIds.includes(pick));
}

/**
 * Counts the measures of the pass marks for one way of counting "asked".
 *
 * @param oneProblem the 50 one-problem blockers, scored.
 * @param askedOf who counts as asked about a case: its first ask, or both.
 */
function scoreAsked(
  oneProblem: readonly ScoredCase[],
  askedOf: (scored: ScoredCase) => readonly AskedFounder[],
): AskedScores {
  const idsAskedOf = (scored: ScoredCase): string[] =>
    askedOf(scored).map((asked) => asked.helperId);
  const withClearPick = oneProblem.filter(hasClearPick);
  const pickNobody = oneProblem.filter((scored) => !hasClearPick(scored));
  const isWrongPersonAsked = (scored: ScoredCase): boolean =>
    neitherPickedNorAccepted(scored, idsAskedOf(scored)).length > 0;

  return {
    atLeastOnePickAsked: count(withClearPick, (scored) => picksIn(scored, idsAskedOf(scored)) > 0),
    everyPickAsked: count(withClearPick, (scored) => hasEveryPickIn(scored, idsAskedOf(scored))),
    wrongPersonAsked: count(oneProblem, isWrongPersonAsked),
    pickNobodyWrongPersonAsked: count(pickNobody, isWrongPersonAsked),
    asks: sum(oneProblem, (scored) => askedOf(scored).length),
    asksToAPick: sum(oneProblem, (scored) => picksIn(scored, idsAskedOf(scored))),
    asksToAnAcceptable: sum(oneProblem, (scored) => acceptablesIn(scored, idsAskedOf(scored))),
    asksToNeither: sum(
      oneProblem,
      (scored) => neitherPickedNorAccepted(scored, idsAskedOf(scored)).length,
    ),
    asksToAStrongMatch: sum(oneProblem, (scored) =>
      count(askedOf(scored), (asked) => asked.matchKind === 'strong'),
    ),
    asksToAPartialMatch: sum(oneProblem, (scored) =>
      count(askedOf(scored), (asked) => asked.matchKind === 'partial'),
    ),
  };
}

/**
 * Counts every measure of spec 06 K for one topic list.
 *
 * @returns the counts. Nothing is judged here: the tests compare them with the agreed marks.
 */
export function scorePicks(dataset: MatchingDataset, variant: TopicListVariant): PickScores {
  const everyCase = dataset.cases.map((each) => scoreCase(dataset, each, variant));
  const oneProblem = everyCase.filter((scored) => !scored.datasetCase.isSplitHalf);
  const withClearPick = oneProblem.filter(hasClearPick);
  const pickNobody = oneProblem.filter((scored) => !hasClearPick(scored));

  return {
    oneProblemBlockers: oneProblem.length,
    withClearPick: withClearPick.length,
    pickNobody: pickNobody.length,
    firstAsk: scoreAsked(oneProblem, (scored) => scored.askedFirst),
    bothAsks: scoreAsked(oneProblem, (scored) => scored.askedInBothRuns),
    everyPickInStrongList: count(withClearPick, (scored) => hasEveryPickIn(scored, scored.strong)),
    strongListOfTwoOrFewer: count(withClearPick, (scored) => scored.strong.length <= 2),
    pickNobodyButStrongMatch: count(pickNobody, (scored) => scored.strong.length > 0),
    partialPlaces: sum(oneProblem, (scored) => scored.partial.length),
    partialPlacesWithAPick: sum(oneProblem, (scored) => picksIn(scored, scored.partial)),
    partialPlacesWithAnAcceptable: sum(oneProblem, (scored) =>
      acceptablesIn(scored, scored.partial),
    ),
    withClearPickHalvesIncluded: count(everyCase, hasClearPick),
    everyPickInStrongListHalvesIncluded: count(
      everyCase,
      (scored) => hasClearPick(scored) && hasEveryPickIn(scored, scored.strong),
    ),
  };
}
