/**
 * The matching rule against the made-up dataset: a whole month of blockers at once, where the
 * same few founders match many of them (F7; spec 06 M5, M6, M12, J8; ASSUMPTIONS E1, E2, E4, E6;
 * Laura 20 Nov, L3).
 *
 * The other dataset tests run the rule for one blocker at a time. Here November's 52 blockers
 * (56 cards: four of them hold two problems) are all open at once, all taken as shared and
 * posted in file order, and the rule runs for them TWICE, a week apart and both times in
 * November: week 1's run, when every card is in its first week, and week 2's, when nobody has
 * said "I can help" and partial matches count. Two runs are a card's whole month: one ask per
 * run and two asks per calendar month (E1, E4).
 *
 * THE RE-COUNT. The draft's reference figures for this set-up (spec 06 J, last paragraph: 79
 * asks wanted, 41 sent, 12 of 45 with nobody) were counted when one run asked up to three
 * founders about a card. Spec 06 says they "have NOT been re-counted"; the figures in `RECOUNT`
 * below are the re-count, pinned so a change to the rule or to the dataset shows up here. They
 * are a record, not agreed marks. The draft's own figures are printed beside them and compared
 * with nothing. One of them has no counterpart any more: "17 get nobody without the
 * first-asks-first rule". Inside one run no card can get a second ask now, so there is nothing
 * to compare with.
 *
 * Not in the drafts: which card is served first when two have had the same number of asks, and
 * the tie between two founders of the same kind, are positions of ASSUMPTIONS E5 and E6, not
 * agreed rules. A change to either one may move the figures.
 *
 * The figures are also printed: `npx vitest run tests/dataset/matching --silent=false`.
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';

import {
  isoWeekOf,
  planAsksForWeek,
  type AskPlan,
  type MatchingBlocker,
  type PastAsk,
  type PlannedAsk,
} from '@/features/matching';
import { addDays } from '@/lib/clock';
import { consoleLogger } from '@/lib/logger';

import {
  askAlone,
  loadMatchingDataset,
  RUN_AT,
  toBlocker,
  type MatchingDataset,
} from './matching-dataset';

// The rule reads no setting. The settings feature is another builder's, so it is replaced here
// and must not be reached (CONTRACTS section 0, rule 3).
vi.mock('@/features/settings', () => ({
  listDigestPreferencesForJob: () => {
    throw new Error('The matching rule must not read the settings.');
  },
}));

const NOVEMBER = '2026-11';
const MS_PER_MINUTE = 60_000;
const DAYS_PER_WEEK = 7;
/** Week 2's run: the Tuesday after `RUN_AT`, still in November in Atlantic time. */
const SECOND_RUN_AT = addDays(RUN_AT, DAYS_PER_WEEK);

/** What does not depend on how many founders a run asks: the dataset's own counts. */
const DATASET = { blockers: 52, cards: 56, cardsWithAStrongMatch: 45 } as const;

/**
 * The draft's figures for one run of this set-up (spec 06 J), counted with up to three founders
 * asked about a card in week 1. Printed as the record; nothing is compared with them.
 */
const DRAFT_WITH_THREE_ASKS = {
  asksWanted: 79,
  foundersWanted: 23,
  foundersWantedMoreThanTwice: 12,
  asksWantedFromTheFiveBusiest: 35,
  asksSentWithTheCap: 41,
  cardsLeftWithNobody: 12,
} as const;

/** The re-count with one ask per card per run and two per card per month (L3). */
const RECOUNT = {
  /** Week 1, before the cap per founder: one ask for every card with a strong match. */
  asksWanted: 45,
  foundersWanted: 18,
  foundersWantedMoreThanTwice: 8,
  asksWantedFromTheFiveBusiest: 24,
  /** Week 1, with the cap of 2 a month per founder (E2). */
  asksSentInWeekOne: 33,
  cardsWithAStrongMatchLeftWithNobodyInWeekOne: 12,
  /** Week 2: nobody said "I can help", and partial matches count. */
  asksSentInWeekTwo: 15,
  /** The month: both runs together. */
  asksSentInTheMonth: 48,
  cardsAskedAboutTwice: 6,
  cardsAskedAboutOnce: 36,
  cardsNobodyWasAskedAbout: 14,
  cardsWithAStrongMatchNobodyWasAskedAbout: 7,
  foundersAtTheCap: 23,
} as const;

/** What the rule would send for each card in week 1 if no other card competed for its helpers. */
interface Wanted {
  /** Week-1 asks summed over every card: one for each card with a strong match. */
  readonly asks: number;
  /** How many of those asks each founder would get. */
  readonly asksByFounder: ReadonlyMap<string, number>;
  /** The cards with at least one strong match who may be asked. */
  readonly cardsWithAStrongMatch: ReadonlySet<string>;
}

function countBy(
  asks: readonly PlannedAsk[],
  keyOf: (ask: PlannedAsk) => string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const ask of asks) counts.set(keyOf(ask), (counts.get(keyOf(ask)) ?? 0) + 1);
  return counts;
}

/** A run's asks as the next run sees them: sent, and not answered. */
function asUnanswered(plan: AskPlan, askedAt: Date): PastAsk[] {
  return plan.asks.map((ask) => ({
    blockerId: ask.blockerId,
    helperId: ask.helperId,
    askedAt,
    week: isoWeekOf(askedAt),
    answer: 'none',
  }));
}

describe("the topic rule on the made-up dataset: November's blockers, all open at once", () => {
  let dataset: MatchingDataset;
  let blockers: MatchingBlocker[];
  let weekOne: AskPlan;
  let weekTwo: AskPlan;
  let month: readonly PlannedAsk[];
  let wanted: Wanted;

  beforeAll(async () => {
    dataset = await loadMatchingDataset();
    const firstPostedAt = addDays(RUN_AT, -1).getTime();
    // File order is posting order (spec 09 (d) 2), a minute apart: E6 serves the oldest first.
    blockers = dataset.cases
      .filter((each) => each.month === NOVEMBER)
      .map((each, index) =>
        toBlocker(dataset, each, { postedAt: new Date(firstPostedAt + index * MS_PER_MINUTE) }),
      );
    const facts = {
      blockers,
      topics: dataset.referenceTopics,
      helpers: dataset.helpers,
      beenThere: dataset.beenThere,
    };
    weekOne = planAsksForWeek({ ...facts, now: RUN_AT, pastAsks: [] });
    weekTwo = planAsksForWeek({
      ...facts,
      now: SECOND_RUN_AT,
      pastAsks: asUnanswered(weekOne, RUN_AT),
    });
    month = [...weekOne.asks, ...weekTwo.asks];

    const alone = blockers.map((blocker) => ({
      blockerId: blocker.blockerId,
      asks: askAlone(dataset, blocker, dataset.referenceTopics).firstRun,
    }));
    wanted = {
      asks: alone.reduce((total, each) => total + each.asks.length, 0),
      asksByFounder: countBy(
        alone.flatMap((each) => each.asks),
        (ask) => ask.helperId,
      ),
      cardsWithAStrongMatch: new Set(
        alone.filter((each) => each.asks.length > 0).map((each) => each.blockerId),
      ),
    };
  });

  it("runs on November's 52 real blockers, which are 56 cards", () => {
    const rowIds = new Set(
      dataset.cases.filter((each) => each.month === NOVEMBER).map((each) => each.rowId),
    );

    expect(rowIds.size).toBe(DATASET.blockers);
    expect(blockers).toHaveLength(DATASET.cards);
  });

  it('asks one founder about a card in one run, however many match (E1; L3)', () => {
    for (const plan of [weekOne, weekTwo]) {
      const asksByCard = countBy(plan.asks, (ask) => ask.blockerId);

      expect(Math.max(...asksByCard.values())).toBe(1);
    }
  });

  it('never asks more than two founders about one card in the month, and never the same founder twice (E4; L3)', () => {
    const asksByCard = countBy(month, (ask) => ask.blockerId);
    const pairs = month.map((ask) => `${ask.blockerId}:${ask.helperId}`);

    expect(Math.max(...asksByCard.values())).toBe(2);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it('never gives one founder more than 2 asks in the month, however many cards they match (E2)', () => {
    const asksByFounder = countBy(month, (ask) => ask.helperId);

    expect(Math.max(...asksByFounder.values())).toBe(2);
  });

  it("never asks anyone at the asker's own company (spec 06 M3)", () => {
    const companyOfCard = new Map(blockers.map((each) => [each.blockerId, each.companyId]));
    const companyOfFounder = new Map(
      dataset.helpers.map((each) => [each.personId, each.companyId]),
    );
    const askedAtOwnCompany = month.filter(
      (ask) => companyOfCard.get(ask.blockerId) === companyOfFounder.get(ask.helperId),
    );

    expect(askedAtOwnCompany).toEqual([]);
  });

  it('asks only strong matches in week 1: every card is in its first week (spec 06 M10)', () => {
    expect(weekOne.asks.filter((ask) => ask.reason.matchKind !== 'strong')).toEqual([]);
  });

  it('widens to partial matches in week 2, strong matches first (E4)', () => {
    const kinds = new Set(weekTwo.asks.map((ask) => ask.reason.matchKind));

    expect(kinds).toEqual(new Set(['strong', 'partial']));
  });

  it('serves the oldest card first in week 1 (E6)', () => {
    const postedAtByCard = new Map(blockers.map((each) => [each.blockerId, each.postedAt]));
    const postedInOrderAsked = weekOne.asks.map((ask) =>
      postedAtByCard.get(ask.blockerId)?.getTime(),
    );

    expect(postedInOrderAsked).toEqual(
      [...postedInOrderAsked].sort((left, right) => (left ?? 0) - (right ?? 0)),
    );
  });

  it('gives every card its first ask before any card gets a second (E6): week 2 serves the cards nobody was asked about first', () => {
    const askedInWeekOne = new Set(weekOne.asks.map((ask) => ask.blockerId));
    const isSecondAsk = weekTwo.asks.map((ask) => askedInWeekOne.has(ask.blockerId));
    const firstSecondAsk = isSecondAsk.indexOf(true);

    expect(isSecondAsk).toContain(true);
    expect(isSecondAsk).toContain(false);
    // Once a second ask has gone out, no first ask follows it.
    expect(isSecondAsk.slice(firstSecondAsk)).not.toContain(false);
  });

  it('re-counts what week 1 wants before the cap: 45 asks, one per card with a strong match, to 18 founders, 8 of them more than twice', () => {
    const asksPerFounder = [...wanted.asksByFounder.values()].sort((left, right) => right - left);

    expect(wanted.cardsWithAStrongMatch.size).toBe(DATASET.cardsWithAStrongMatch);
    expect(wanted.asks).toBe(RECOUNT.asksWanted);
    expect(asksPerFounder).toHaveLength(RECOUNT.foundersWanted);
    expect(asksPerFounder.filter((asks) => asks > 2)).toHaveLength(
      RECOUNT.foundersWantedMoreThanTwice,
    );
    expect(asksPerFounder.slice(0, 5).reduce((total, asks) => total + asks, 0)).toBe(
      RECOUNT.asksWantedFromTheFiveBusiest,
    );
  });

  it('re-counts week 1 with the cap: 33 asks go out, and 12 of the 45 cards with a strong match get nobody that week', () => {
    const cardsAsked = new Set(weekOne.asks.map((ask) => ask.blockerId));
    const leftWithNobody = [...wanted.cardsWithAStrongMatch].filter((id) => !cardsAsked.has(id));

    expect(weekOne.asks).toHaveLength(RECOUNT.asksSentInWeekOne);
    expect(leftWithNobody).toHaveLength(RECOUNT.cardsWithAStrongMatchLeftWithNobodyInWeekOne);
  });

  it('re-counts the month: 48 asks in the two runs, 6 cards asked about twice, 36 once, and nobody asked about 14 of the 56', () => {
    const asksByCard = countBy(month, (ask) => ask.blockerId);
    const asksByFounder = countBy(month, (ask) => ask.helperId);
    const timesAsked = [...asksByCard.values()];
    const strongMatchButNobodyAsked = [...wanted.cardsWithAStrongMatch].filter(
      (id) => !asksByCard.has(id),
    );
    const foundersAtTheCap = [...asksByFounder.values()].filter((asks) => asks === 2).length;

    consoleLogger.info('matching.dataset_november_recount', {
      asksWantedInWeekOne: `${wanted.asks} (draft, with up to three asks: ${DRAFT_WITH_THREE_ASKS.asksWanted})`,
      foundersWanted: `${wanted.asksByFounder.size} (draft: ${DRAFT_WITH_THREE_ASKS.foundersWanted}; more than twice: ${DRAFT_WITH_THREE_ASKS.foundersWantedMoreThanTwice}; the five busiest: ${DRAFT_WITH_THREE_ASKS.asksWantedFromTheFiveBusiest})`,
      asksSentInWeekOne: `${weekOne.asks.length} (draft: ${DRAFT_WITH_THREE_ASKS.asksSentWithTheCap})`,
      cardsWithAStrongMatchLeftWithNobodyInWeekOne: `${wanted.cardsWithAStrongMatch.size - weekOne.asks.length} of ${wanted.cardsWithAStrongMatch.size} (draft: ${DRAFT_WITH_THREE_ASKS.cardsLeftWithNobody} of 45)`,
      asksSentInWeekTwo: weekTwo.asks.length,
      asksSentInTheMonth: month.length,
      cardsAskedAboutTwice: timesAsked.filter((asks) => asks === 2).length,
      cardsAskedAboutOnce: timesAsked.filter((asks) => asks === 1).length,
      cardsNobodyWasAskedAbout: blockers.length - asksByCard.size,
      cardsWithAStrongMatchNobodyWasAskedAbout: strongMatchButNobodyAsked.length,
      foundersAtTheCap: `${foundersAtTheCap} of ${dataset.helpers.length}`,
    });

    expect(weekTwo.asks).toHaveLength(RECOUNT.asksSentInWeekTwo);
    expect(month).toHaveLength(RECOUNT.asksSentInTheMonth);
    expect(timesAsked.filter((asks) => asks === 2)).toHaveLength(RECOUNT.cardsAskedAboutTwice);
    expect(timesAsked.filter((asks) => asks === 1)).toHaveLength(RECOUNT.cardsAskedAboutOnce);
    expect(blockers.length - asksByCard.size).toBe(RECOUNT.cardsNobodyWasAskedAbout);
    expect(strongMatchButNobodyAsked).toHaveLength(
      RECOUNT.cardsWithAStrongMatchNobodyWasAskedAbout,
    );
    expect(foundersAtTheCap).toBe(RECOUNT.foundersAtTheCap);
  });
});
