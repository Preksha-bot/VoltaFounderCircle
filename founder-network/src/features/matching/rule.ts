/**
 * THE MATCHING RULE (F7; spec 06 Part 2, G and J; spec 03 A2; ASSUMPTIONS E1 to E9, D7; Laura 20
 * Nov, L3; Laura's main list, 30 Nov).
 *
 * Which founder is asked about which shared blocker in one weekly run, worked out from plain
 * data. Nothing here reads a database or a clock: "now" is an input, and the week (E3) and the
 * month of the two caps (E2 per helper, E4 per blocker) are worked out from it. That is what lets
 * `tests/dataset/matching/` score the rule against the made-up dataset (spec 06 K, L), and what
 * makes every rule below testable with a handful of hand-made records (`tests/unit/features/matching/rule.test.ts`).
 *
 * Not in the drafts: asks are given out greedily. The blocker served first takes its best
 * founder, even when that founder is a later blocker's only match and the first blocker had
 * another. E6 says who is served first and nothing about swapping, so nothing is swapped.
 *
 * Version 1 is the topic rule alone: no AI, no meaning score and no word score (spec 06 M7, M8).
 *
 * The rule in one paragraph. A blocker waits for an ask unless its topic says nothing ("not
 * sure", "Something else", or a new topic a founder typed that waits for Volta staff), somebody
 * has taken it up, it already had its ask this week, or two founders were already asked about it
 * this calendar month. A founder can be asked about it when
 * they have been through its specific topic (a strong match) or another specific topic under the
 * same broad topic (a partial match), are not at the asker's company, may be asked at all, have
 * not been asked about it before, and have had fewer than 2 asks this month. One run gives a
 * blocker one ask, to its best founder: a strong match only in the blocker's first week, strong
 * before partial after that. So two founders are asked over the month, one at a time, and the
 * second only while the first has not said "I can help". Blockers that have had fewer asks are
 * served first, the oldest first among them, so a blocker gets its first ask before another gets
 * its second.
 *
 * E14 (Preksha, 11 Dec): Volta staff can name one founder to ask about a blocker. While a name is
 * waiting on a blocker the paragraph above does not apply to it: the run asks the named founder
 * and nobody else about it, or nobody at all when the named founder cannot be asked this week.
 * The names are served before the automatic match, so they take the founders' places first.
 * `planStaffPicks` is that part; with no name waiting the plan is the automatic match alone.
 */

import { isNewTopicName, mainListTopicNames, normaliseTopicName } from '@/features/topics';
import type { BeenThereSource } from '@/features/board';
import { MS_PER_DAY } from '@/lib/clock';
import {
  MAX_ASKS_PER_BLOCKER_PER_MONTH,
  MAX_ASKS_PER_HELPER_PER_MONTH,
  MAX_ASKS_PER_HELPER_PER_WEEK,
  MAX_NEW_ASKS_PER_BLOCKER_PER_RUN,
} from '@/lib/limits';

import { atlanticMonthOf, isoWeekOf } from './calendar';
import type {
  AskPlan,
  AskReason,
  MatchingBeenThere,
  MatchingBlocker,
  MatchingInput,
  MatchingTopic,
  MatchKind,
  PastAsk,
  PlannedAsk,
  StaffPick,
  StaffPickNotSentReason,
  StaffPickOutcome,
} from './types';

/**
 * A blocker's "week 1" is its first 7 days after posting (`phase2-build-kit/CONTRACTS.md`,
 * section 7, position 3). The rule is pure, so it cannot ask "was there a run before".
 */
const FIRST_WEEK_DAYS = 7;

/** Spec 06 M2, E4: strong matches are asked before partial ones. Lower is asked first. */
const MATCH_KIND_RANK: Readonly<Record<MatchKind, number>> = { strong: 0, partial: 1 };

/** Spec 06 M4, E5: solved one themselves, then replied to one, then tapped. Lower is first. */
const SOURCE_RANK: Readonly<Record<BeenThereSource, number>> = {
  solved: 0,
  replied: 1,
  tapped: 2,
};

/** Every topic by its id. Built once per run with `indexTopicsById`. */
export type TopicsById = ReadonlyMap<string, MatchingTopic>;

/**
 * The topics (broad names) of Laura's main list, in the form names are compared in: every active,
 * listed topic but "Something else". Built once per run with `mainListTopicNames`.
 */
type MainListTopicNames = ReadonlySet<string>;

/**
 * Each topic's broad name in the form names are compared in (`normaliseTopicName`; D3), by topic
 * id. One is kept for a run and filled as topics are met, so a name is normalised once a run and
 * never once for every blocker, founder and record that meets it (`broadNameKeyOf`).
 */
type BroadNameKeys = Map<string, string>;

/** One founder who could be asked about one blocker, with the record that explains why. */
interface Candidate {
  readonly helperId: string;
  readonly reason: AskReason;
}

/** One waiting blocker and the founders who could be asked about it in this run. */
interface BlockerQueue {
  readonly blockerId: string;
  /**
   * How many asks this run may give it: the run's own cap (E1), and never more than is left of
   * the month's two (E4).
   */
  readonly asksAllowed: number;
  /** Shrinks as asks are given out. */
  readonly candidates: Candidate[];
}

/**
 * What the asks so far say, in the shapes the rule looks things up by. The two helper maps are
 * updated as the run gives asks out, so the cap (E2) and "asked longest ago" (E5) hold inside a
 * run as well as across runs.
 */
interface AskHistory {
  /** How many asks each helper has had in the Atlantic month of the run (E2). */
  readonly asksThisMonthByHelper: Map<string, number>;
  /** How many asks each helper has had in the ISO week of the run: their one email (E13). */
  readonly asksThisWeekByHelper: Map<string, number>;
  /** When each helper was last asked about anything, in milliseconds. Absent: never asked. */
  readonly lastAskedAtByHelper: Map<string, number>;
  /** Who was already asked about each blocker, in any month, whatever they answered (E4). */
  readonly helpersAskedByBlocker: ReadonlyMap<string, ReadonlySet<string>>;
  /** How many asks about each blocker are dated in the Atlantic month of the run (E4; L3). */
  readonly asksThisMonthByBlocker: ReadonlyMap<string, number>;
  /** Blockers that already had their ask in the week of the run. */
  readonly blockersAskedThisWeek: ReadonlySet<string>;
  /** Blockers somebody said "I can help" to (spec 03 R16). */
  readonly blockersTakenUp: ReadonlySet<string>;
}

/**
 * Orders two numbers, or two texts, smallest first. Text is ordered the same way on every
 * machine: by code unit, never by locale.
 */
function compare<Value extends number | string>(left: Value, right: Value): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Indexes the topic list by id. */
export function indexTopicsById(topics: readonly MatchingTopic[]): Map<string, MatchingTopic> {
  return new Map(topics.map((topic) => [topic.id, topic]));
}

/**
 * True for a NEW topic that waits for Volta staff (30 Nov; migration 0015): not on the main list,
 * and its topic (broad name) is not a topic of the main list either. A founder typed it, and it
 * says no more than "Something else" until Laura has looked at it. A subtopic that waits under a
 * topic of the main list is not one: it is matched like any other.
 *
 * The staff feature tells new topics from the pile with the same rule (`topics.isNewTopicName`).
 */
function isWaitingNewTopic(topic: MatchingTopic, mainList: MainListTopicNames): boolean {
  return !topic.isListed && isNewTopicName(topic.broadName, mainList);
}

/**
 * A topic's broad name as the database compares topic names (D3), read from `keys` when the
 * topic was met before in this run and noted there when it was not.
 */
function broadNameKeyOf(topic: MatchingTopic, keys: BroadNameKeys): string {
  const known = keys.get(topic.id);
  if (known !== undefined) return known;
  const key = normaliseTopicName(topic.broadName);
  keys.set(topic.id, key);
  return key;
}

/**
 * How close one been-there record is to a blocker's topic (spec 06 M2), or null when it is not a
 * match at all.
 */
function matchKindOf(
  blockerTopic: MatchingTopic,
  record: MatchingBeenThere,
  topicsById: TopicsById,
  broadNameKeys: BroadNameKeys,
): MatchKind | null {
  if (record.topicId === blockerTopic.id) return 'strong';
  const recordTopic = topicsById.get(record.topicId);
  // Not in the drafts: a record under "Something else" never makes a partial match. Blockers
  // under the catch-all have nothing in common with each other, so having been through one says
  // nothing about a sibling topic (D7).
  if (recordTopic === undefined || recordTopic.isCatchAll) return null;
  const isSameBroadTopic =
    broadNameKeyOf(recordTopic, broadNameKeys) === broadNameKeyOf(blockerTopic, broadNameKeys);
  return isSameBroadTopic ? 'partial' : null;
}

/**
 * True when `candidate` explains a match better than `best`: strong before partial (spec 06 M2),
 * then the stronger source (E5).
 *
 * Not in the drafts: a founder can hold records of the same source on several sibling topics, and
 * one of them has to be named in the "Why you" line. The most recent one is named, and the topic
 * id settles a tie so the answer never changes between runs.
 */
function isBetterReason(candidate: AskReason, best: AskReason): boolean {
  const order =
    compare(MATCH_KIND_RANK[candidate.matchKind], MATCH_KIND_RANK[best.matchKind]) ||
    compare(SOURCE_RANK[candidate.source], SOURCE_RANK[best.source]) ||
    compare(best.happenedAt.getTime(), candidate.happenedAt.getTime()) ||
    compare(candidate.topicId, best.topicId);
  return order < 0;
}

/**
 * `explainMatch`, with the broad names it has already put in the form they are compared in. The
 * run hands every call the same `broadNameKeys`.
 */
function bestReasonToAsk(
  blockerTopicId: string,
  records: readonly MatchingBeenThere[],
  topicsById: TopicsById,
  broadNameKeys: BroadNameKeys,
): AskReason | null {
  const blockerTopic = topicsById.get(blockerTopicId);
  if (blockerTopic === undefined) return null;

  let best: AskReason | null = null;
  for (const record of records) {
    const matchKind = matchKindOf(blockerTopic, record, topicsById, broadNameKeys);
    if (matchKind === null) continue;
    const reason: AskReason = {
      matchKind,
      source: record.source,
      topicId: record.topicId,
      happenedAt: record.happenedAt,
    };
    if (best === null || isBetterReason(reason, best)) best = reason;
  }
  return best;
}

/**
 * Says why one founder matches a blocker's topic: the been-there record behind the match (spec
 * 06 M15; E7 rule 5).
 *
 * A founder with records on the blocker's own topic AND on a sibling is a strong match, never
 * both. Among records of one kind the strongest source explains it: solved, then replied, then
 * tapped (E5).
 *
 * The rule builds the candidate list with the same code (`bestReasonToAsk`), and
 * `listAsksForDigest` uses this again when the email is built, so the "Why you" line always
 * agrees with the reason the founder was asked for.
 *
 * Cost, with R records given and L the length of a broad name. Before 12 Dec every record on
 * another topic had its broad name and the blocker's normalised (two passes over each name), so
 * a run over B waiting blockers and the R records of every askable founder did O(B x R x L)
 * work. Now a name is normalised once and looked up after that:
 * - one call here: O(R) look-ups, and O(D x L) for the D different topics among the records;
 * - a whole run: still O(B x R) record visits, each a map look-up, and O(T x L) once for the T
 *   topics met. The records are still read once per blocker: an index of each founder's best
 *   record by topic would end that, at the price of a second way to work a reason out.
 *
 * @param blockerTopicId the blocker's specific topic.
 * @param records the been-there records of ONE founder.
 * @returns null when the founder has no record that matches, or the topic is not on the list.
 */
export function explainMatch(
  blockerTopicId: string,
  records: readonly MatchingBeenThere[],
  topicsById: TopicsById,
): AskReason | null {
  return bestReasonToAsk(blockerTopicId, records, topicsById, new Map());
}

/** Adds one to the count kept for a key. */
function countOneMore(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

/** Reads the asks so far into the look-ups the rule needs. */
function readAskHistory(pastAsks: readonly PastAsk[], week: string, month: string): AskHistory {
  const asksThisMonthByHelper = new Map<string, number>();
  const asksThisWeekByHelper = new Map<string, number>();
  const lastAskedAtByHelper = new Map<string, number>();
  const helpersAskedByBlocker = new Map<string, Set<string>>();
  const asksThisMonthByBlocker = new Map<string, number>();
  const blockersAskedThisWeek = new Set<string>();
  const blockersTakenUp = new Set<string>();

  for (const ask of pastAsks) {
    const isThisMonth = atlanticMonthOf(ask.askedAt) === month;
    // E2: the helper's cap counts the asks dated in the month of the run, whatever was answered
    // ("Not this time" still counts: the ask was sent) and whatever became of the blocker. An ask
    // whose blocker was since taken down was still put to the helper.
    if (isThisMonth) countOneMore(asksThisMonthByHelper, ask.helperId);
    if (ask.week === week) countOneMore(asksThisWeekByHelper, ask.helperId);
    const askedAt = ask.askedAt.getTime();
    if (askedAt > (lastAskedAtByHelper.get(ask.helperId) ?? Number.NEGATIVE_INFINITY)) {
      lastAskedAtByHelper.set(ask.helperId, askedAt);
    }

    // The rest is about the blocker, and a deleted blocker is in no run.
    const { blockerId } = ask;
    if (blockerId === null) continue;
    // E4: at most two asks about one blocker in a month.
    if (isThisMonth) countOneMore(asksThisMonthByBlocker, blockerId);
    const helpersAsked = helpersAskedByBlocker.get(blockerId);
    if (helpersAsked === undefined) helpersAskedByBlocker.set(blockerId, new Set([ask.helperId]));
    else helpersAsked.add(ask.helperId);
    if (ask.week === week) blockersAskedThisWeek.add(blockerId);
    if (ask.answer === 'can_help') blockersTakenUp.add(blockerId);
  }

  return {
    asksThisMonthByHelper,
    asksThisWeekByHelper,
    lastAskedAtByHelper,
    helpersAskedByBlocker,
    asksThisMonthByBlocker,
    blockersAskedThisWeek,
    blockersTakenUp,
  };
}

/**
 * How many asks one run may give a blocker (L3): one (E1), and none once two asks about it are
 * dated in the month of the run (E4). A new month starts the count again.
 */
function asksAllowedInThisRun(blockerId: string, history: AskHistory): number {
  const asksThisMonth = history.asksThisMonthByBlocker.get(blockerId) ?? 0;
  return Math.max(
    0,
    Math.min(MAX_NEW_ASKS_PER_BLOCKER_PER_RUN, MAX_ASKS_PER_BLOCKER_PER_MONTH - asksThisMonth),
  );
}

/**
 * True when a blocker may get an ask in this run (E7 rule 2; spec 06 M11a, J1, J2; spec 03 R16;
 * E4).
 */
function isWaitingForAsks(
  blocker: MatchingBlocker,
  topicsById: TopicsById,
  mainList: MainListTopicNames,
  history: AskHistory,
): boolean {
  const topic = topicsById.get(blocker.topicId);
  // Not in the drafts: a blocker whose topic is not on the list given gets no asks. The database
  // ties every blocker to a topic, so this can only be an incomplete input, and asking on a topic
  // nobody can read would be a guess.
  if (topic === undefined) return false;
  // E7 rule 2, D7: "not sure" and "Something else" say too little to ask anyone on. 30 Nov: so
  // does a new topic a founder typed, until Volta staff have added it (or a subtopic of it) to
  // the main list.
  if (blocker.isTopicNotSure || topic.isCatchAll || isWaitingNewTopic(topic, mainList)) {
    return false;
  }
  // Taken up: it has a reply or a call offer, or somebody said "I can help". This is what makes
  // the second ask go out only while the first founder has not said "I can help" (spec 03 R16).
  if (blocker.hasHelp || history.blockersTakenUp.has(blocker.blockerId)) return false;
  // One ask a week: a second run in the same week sends nothing new (spec 07 A4.4).
  if (history.blockersAskedThisWeek.has(blocker.blockerId)) return false;
  // E4 (L3): after two asks in the calendar month, nobody else is asked about it that month.
  return asksAllowedInThisRun(blocker.blockerId, history) > 0;
}

/**
 * Groups the been-there records by the founder they belong to, so `explainMatch` can be handed
 * one founder's records at a time (a founder can hold several for one topic: E5).
 */
export function groupRecordsByPerson(
  beenThere: readonly MatchingBeenThere[],
): Map<string, MatchingBeenThere[]> {
  const recordsByPerson = new Map<string, MatchingBeenThere[]>();
  for (const record of beenThere) {
    const records = recordsByPerson.get(record.personId);
    if (records === undefined) recordsByPerson.set(record.personId, [record]);
    else records.push(record);
  }
  return recordsByPerson;
}

/**
 * Lists who could be asked about one blocker, before the cap of 2 a month is looked at (the cap
 * moves while a run gives asks out, so it is checked at each pick).
 */
function listCandidates(
  blocker: MatchingBlocker,
  input: MatchingInput,
  topicsById: TopicsById,
  broadNameKeys: BroadNameKeys,
  recordsByPerson: ReadonlyMap<string, readonly MatchingBeenThere[]>,
  history: AskHistory,
): Candidate[] {
  // Spec 06 M10: in week 1 strong matches only, even if that is one person or nobody.
  const isFirstWeek =
    input.now.getTime() - blocker.postedAt.getTime() < FIRST_WEEK_DAYS * MS_PER_DAY;
  const alreadyAsked = history.helpersAskedByBlocker.get(blocker.blockerId);

  const candidates: Candidate[] = [];
  for (const helper of input.helpers) {
    if (!helper.isAskable) continue;
    // Spec 06 M3: nobody from the asker's own company.
    if (helper.companyId === blocker.companyId) continue;
    // E4: a helper is asked about a blocker once, whatever they answered.
    if (alreadyAsked?.has(helper.personId) === true) continue;
    const reason = bestReasonToAsk(
      blocker.topicId,
      recordsByPerson.get(helper.personId) ?? [],
      topicsById,
      broadNameKeys,
    );
    if (reason === null) continue;
    if (isFirstWeek && reason.matchKind !== 'strong') continue;
    candidates.push({ helperId: helper.personId, reason });
  }
  return candidates;
}

/**
 * Orders two candidates for one blocker (E4, E5): strong before partial; solved, then replied,
 * then tapped; then whoever was asked longest ago, never-asked first (spec 03 R8); then by id, so
 * the order is the same on every run.
 */
function compareCandidates(left: Candidate, right: Candidate, history: AskHistory): number {
  const lastAsked = (candidate: Candidate): number =>
    history.lastAskedAtByHelper.get(candidate.helperId) ?? Number.NEGATIVE_INFINITY;
  return (
    compare(MATCH_KIND_RANK[left.reason.matchKind], MATCH_KIND_RANK[right.reason.matchKind]) ||
    compare(SOURCE_RANK[left.reason.source], SOURCE_RANK[right.reason.source]) ||
    compare(lastAsked(left), lastAsked(right)) ||
    compare(left.helperId, right.helperId)
  );
}

/**
 * Takes the next founder to ask about one blocker out of its queue: the best candidate who is
 * still under the cap of 2 asks this month (E2) and of 2 asks in this week's email (E13),
 * counting asks given out earlier in this run.
 *
 * @returns undefined when nobody is left who may be asked.
 */
function takeNextCandidate(queue: BlockerQueue, history: AskHistory): Candidate | undefined {
  let best: Candidate | undefined;
  for (const candidate of queue.candidates) {
    const asksThisMonth = history.asksThisMonthByHelper.get(candidate.helperId) ?? 0;
    if (asksThisMonth >= MAX_ASKS_PER_HELPER_PER_MONTH) continue;
    const asksThisWeek = history.asksThisWeekByHelper.get(candidate.helperId) ?? 0;
    if (asksThisWeek >= MAX_ASKS_PER_HELPER_PER_WEEK) continue;
    if (best === undefined || compareCandidates(candidate, best, history) < 0) best = candidate;
  }
  if (best !== undefined) queue.candidates.splice(queue.candidates.indexOf(best), 1);
  return best;
}

/** Notes an ask given out in this run, so the next pick sees it (E2, E13; spec 03 R8). */
function noteAskGiven(history: AskHistory, helperId: string, now: Date): void {
  countOneMore(history.asksThisMonthByHelper, helperId);
  countOneMore(history.asksThisWeekByHelper, helperId);
  history.lastAskedAtByHelper.set(helperId, now.getTime());
}

/**
 * Lines the waiting blockers up in the order they are served (E6; spec 06 M12; spec 03 R10).
 *
 * "Every waiting blocker gets one ask before any gets a second": a blocker that has had fewer
 * asks so far is served first, and among blockers with the same number the oldest first. The id
 * settles two blockers posted at the same instant.
 *
 * Not in the drafts: since 23 Nov a blocker's second ask goes out at a later run than its first
 * (L3), so "first asks before second asks" can only hold ACROSS runs. The drafts describe it
 * within one run only. It is read here as: a blocker still waiting for its first ask is served
 * before an older blocker waiting for its second, counting every ask ever sent about a blocker.
 *
 * @param blockersWithAName the blockers Volta staff left a name on (E14). They are not lined up
 *   at all: the named founder is asked about them, or nobody.
 */
function queueWaitingBlockers(
  input: MatchingInput,
  topicsById: TopicsById,
  history: AskHistory,
  blockersWithAName: ReadonlySet<string>,
): BlockerQueue[] {
  const recordsByPerson = groupRecordsByPerson(input.beenThere);
  const mainList = mainListTopicNames(input.topics);
  // One for the run: each topic's broad name is normalised once, whoever meets it first.
  const broadNameKeys: BroadNameKeys = new Map();
  const asksSoFar = (blocker: MatchingBlocker): number =>
    history.helpersAskedByBlocker.get(blocker.blockerId)?.size ?? 0;

  return (
    input.blockers
      // E14: while a name is waiting on a blocker, the automatic match is off for it.
      .filter((blocker) => !blockersWithAName.has(blocker.blockerId))
      .filter((blocker) => isWaitingForAsks(blocker, topicsById, mainList, history))
      .sort(
        (left, right) =>
          compare(asksSoFar(left), asksSoFar(right)) ||
          compare(left.postedAt.getTime(), right.postedAt.getTime()) ||
          compare(left.blockerId, right.blockerId),
      )
      .map((blocker) => ({
        blockerId: blocker.blockerId,
        asksAllowed: asksAllowedInThisRun(blocker.blockerId, history),
        candidates: listCandidates(
          blocker,
          input,
          topicsById,
          broadNameKeys,
          recordsByPerson,
          history,
        ),
      }))
  );
}

/**
 * Says why the founder staff named cannot be asked in this run, or null when they can (E14).
 *
 * What holds a name back are the promises made to the founder being asked, and nothing about the
 * blocker's own match: not its topic, not its first week, not its two asks a month (E4), not a
 * reply it already has. The first reason that applies is the one given, in this order, so the
 * same facts always give the same word:
 * the blocker is not one the run asks about (I3); the OS no longer knows them as a founder; they
 * are of the blocker's company (spec 06 M3); they do not have the network (I3); they were already
 * asked about this blocker (E4); their asks are switched off (spec 06 M11b); they already had
 * this week's email; their 2 asks this month (E2); their 2 asks in this week's email (E13). The
 * two caps count the asks given out earlier in this same run.
 */
function whyPickCannotBeSent(
  pick: StaffPick,
  blocker: MatchingBlocker | undefined,
  history: AskHistory,
): StaffPickNotSentReason | null {
  if (blocker === undefined) return 'blocker_not_asking';
  if (pick.helperCompanyId === null) return 'not_a_founder';
  if (pick.helperCompanyId === blocker.companyId) return 'same_company';
  if (!pick.hasNetwork) return 'not_on_pilot_list';
  if (history.helpersAskedByBlocker.get(pick.blockerId)?.has(pick.helperId) === true) {
    return 'already_asked';
  }
  if (!pick.hasAsksOn) return 'asks_switched_off';
  if (pick.hadDigestThisWeek) return 'had_this_weeks_email';
  if ((history.asksThisMonthByHelper.get(pick.helperId) ?? 0) >= MAX_ASKS_PER_HELPER_PER_MONTH) {
    return 'monthly_cap_reached';
  }
  if ((history.asksThisWeekByHelper.get(pick.helperId) ?? 0) >= MAX_ASKS_PER_HELPER_PER_WEEK) {
    return 'weekly_cap_reached';
  }
  return null;
}

/**
 * Decides what this run does with each name Volta staff left waiting on a blocker (E14).
 *
 * The names are served in the order staff gave them, the earliest first; the blocker's id settles
 * two given at the same instant. A name that can be asked becomes an ask, and is noted in the
 * history at once, so the next name and the automatic match after it see the founder's place
 * taken (E2, E13). A name that cannot be asked gets its reason and asks nobody.
 *
 * @returns one outcome per name, in the order served.
 */
function planStaffPicks(input: MatchingInput, history: AskHistory): StaffPickOutcome[] {
  const blockersById = new Map(input.blockers.map((blocker) => [blocker.blockerId, blocker]));
  const picks = [...(input.staffPicks ?? [])].sort(
    (left, right) =>
      compare(left.requestedAt.getTime(), right.requestedAt.getTime()) ||
      compare(left.blockerId, right.blockerId),
  );

  return picks.map((pick): StaffPickOutcome => {
    const { blockerId, helperId } = pick;
    const reason = whyPickCannotBeSent(pick, blockersById.get(blockerId), history);
    if (reason !== null) return { kind: 'not_sent', blockerId, helperId, reason };
    noteAskGiven(history, helperId, input.now);
    return { kind: 'sent', blockerId, helperId };
  });
}

/**
 * THE RULE: decides which helpers are asked about which blockers in one weekly run. PURE: plain
 * data in, plain data out, no database and no clock, so `tests/dataset/matching/` can score it
 * against the made-up dataset (spec 06 K, L).
 *
 * CONTRACT (changed 23 Nov; Laura 20 Nov, L3; E1, E4): two founders are asked about a blocker
 * over a month, ONE AT A TIME. The rules marked [L3] below are that change. Kept on 30 Nov after
 * the research and the simulation in `docs/weekly-asks.md` (Preksha asked whether two founders
 * should be asked in week 1): one at a time helps as many blockers or more, asks founders less
 * often for each blocker helped, and never puts two helpers on one blocker in the same week.
 *
 * A blocker gets NO ask when (E7 rule 2; spec 06 M11a, L):
 * - its topic is "not sure" (`isTopicNotSure`), or is the catch-all "Something else" (D7);
 * - [30 Nov] its topic is a NEW topic that waits for Volta staff: not listed (`isListed`), and
 *   its broad name, compared as the database compares names, is the broad name of no active,
 *   listed topic but "Something else". A subtopic that waits under a topic of the main list is
 *   matched as any other: strong on its own id, partial on the same broad name. Once staff add
 *   the new topic, or any subtopic under its broad name, to the main list, it is matched too;
 * - it has been taken up: it has help (`hasHelp`) or an ask answered `can_help` (spec 03 R16);
 * - it already had an ask in this ISO week (one ask a week: running the job twice sends nothing
 *   new, spec 07 A4.4);
 * - [L3] it already has `MAX_ASKS_PER_BLOCKER_PER_MONTH` (2) asks whose `askedAt` falls in the
 *   Atlantic calendar month of `now` (`atlanticMonthOf`), whatever was answered. Nobody else is
 *   asked about it that month. A blocker still open the next month can be asked about again,
 *   under the same rule.
 *
 * A helper is a candidate for a blocker when they have a been-there record on its specific topic
 * (`strong`) or on another specific topic with the same broad name (`partial`), and (spec 06
 * J4):
 * - they are not at the asker's company (spec 06 M3);
 * - they are askable (`isAskable`);
 * - they were not asked about this blocker before, whatever they answered (E4);
 * - they have had fewer than 2 asks in the Atlantic calendar month of `now`, counting asks given
 *   out earlier in this same run; "Not this time" still counts (E2);
 * - [30 Nov] they have had fewer than 2 asks in the ISO week of `now`, which is their one weekly
 *   email (E13). Under the monthly cap of 2 this never bites; it holds if that cap is raised.
 *
 * Which candidates, in which order:
 * - Spec 06 M10: in a blocker's first week (fewer than 7 days since `postedAt`) only strong
 *   matches are asked, even if that is one person or nobody. Never topped up with partials.
 * - E4: from then on strong matches first, then partial ones.
 * - E5: within each, by the helper's strongest source for that match (solved, then replied, then
 *   tapped); then whoever was asked longest ago, never-asked first; then by person id. An ask
 *   given out earlier in this run counts as the most recent one (spec 03 R8).
 * - [L3] E1: at most `MAX_NEW_ASKS_PER_BLOCKER_PER_RUN` (1) ask for one blocker in one run: its
 *   best candidate by the order above. So week 1 asks the best strong match only, and a later
 *   run asks the next founder, strong before partial, only because the first has not said "I
 *   can help" (a blocker that was taken up gets no ask at all).
 * - E6, spec 06 M12: blockers that have had fewer asks so far are served first, and the oldest
 *   first among them. With one ask per blocker there is one round in a run, so "every waiting
 *   blocker gets one ask before any gets a second" is kept across runs: a blocker waiting for
 *   its first ask is served before an older one waiting for its second (`queueWaitingBlockers`
 *   says why).
 * - The three numbers come from `src/lib/limits.ts`; this file declares none of its own.
 *
 * Not built, on purpose (E7): two "Not this time" on a topic moving a founder down (rule 4), and
 * skipping a founder's repeat blocker on the same topic (spec 06 M11c).
 *
 * [E14] (Preksha, 11 Dec) A name Volta staff left waiting on a blocker (`input.staffPicks`)
 * replaces everything above for THAT blocker:
 * - The run asks the named founder about it and nobody else. The blocker is left out of the
 *   automatic match whether or not the named founder can be asked, so when they cannot, nobody
 *   is asked about it this week.
 * - The named founder needs no been-there record. The blocker's side of the rule does not hold a
 *   name back: its topic ("not sure", "Something else", a new topic that waits), its first week
 *   (M10), its two asks a month (E4), an ask it already had this week, a reply it already has.
 * - What does hold a name back is what was promised to the founder being asked: they are of
 *   another company, have the network, have the weekly email and its asks part on, have not had
 *   this week's email, were never asked about this blocker, and are under their own two caps (E2:
 *   2 a calendar month; E13: 2 in one email). `whyPickCannotBeSent` gives the order.
 * - Names are served BEFORE the automatic match, the earliest named first, so a named founder's
 *   two places go to staff's picks first and the automatic match gets what is left.
 * - The asks of a name count as any other ask from then on: towards the founder's caps, towards
 *   the blocker's two a month, and as "asked about this blocker before".
 * With no name waiting (`staffPicks` left out or empty) nothing of this paragraph runs, and the
 * plan is exactly the automatic match.
 *
 * @returns the automatic asks to send, each with the record that explains it (spec 06 M15), and
 *   what was decided about each waiting name. An empty plan is a correct answer: at launch
 *   nobody has been anywhere (spec 06 M9).
 */
export function planAsksForWeek(input: MatchingInput): AskPlan {
  const week = isoWeekOf(input.now);
  const history = readAskHistory(input.pastAsks, week, atlanticMonthOf(input.now));
  // E14: staff's picks first, so they take the founders' places before the automatic match.
  const staffPicks = planStaffPicks(input, history);
  const queues = queueWaitingBlockers(
    input,
    indexTopicsById(input.topics),
    history,
    new Set(staffPicks.map((pick) => pick.blockerId)),
  );

  const asks: PlannedAsk[] = [];
  // E1 (L3): one round, because a run gives a blocker one ask. Written as rounds so that E6 still
  // holds inside a run if the number in `src/lib/limits.ts` is ever raised.
  for (let round = 0; round < MAX_NEW_ASKS_PER_BLOCKER_PER_RUN; round += 1) {
    for (const queue of queues) {
      if (round >= queue.asksAllowed) continue;
      const candidate = takeNextCandidate(queue, history);
      if (candidate === undefined) continue;
      asks.push({
        blockerId: queue.blockerId,
        helperId: candidate.helperId,
        reason: candidate.reason,
      });
      noteAskGiven(history, candidate.helperId, input.now);
    }
  }
  return { week, asks, staffPicks };
}
