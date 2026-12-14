/**
 * Why a blocker is asked about ONE founder a week (Preksha, 30 Nov; Laura 20 Nov, L3; ASSUMPTIONS
 * E1, E2, E4, E13): a simulation of the weekly email on the made-up dataset, comparing the rule as
 * built ("one at a time": one ask per blocker per weekly run) with "two at a time" (two asks per
 * blocker per run), the alternative Preksha asked to be weighed.
 *
 * THE SET-UP. November's 52 blockers (56 cards) are posted the day before the first run, all
 * shared, and the real rule (`planAsksForWeek`) runs four times, a week apart: two runs in
 * November and two in December, so each card has two calendar months and each founder's cap of 2
 * asks a month (E2) resets once. After each run every asked founder says "I can help" with the
 * same chance `p`, and otherwise does not answer; an answer always comes within the week (most
 * email replies come within an hour: Kooti et al. 2015). A card with an "I can help" is taken up
 * and gets no more asks. Three values of `p` are tried: 15%, 30% and 50%. The research behind
 * them is in `docs/weekly-asks.md`. Each policy and value runs 300 times with a fixed seed, so
 * the figures are the same on every machine.
 *
 * "Two at a time" is the same rule with `MAX_NEW_ASKS_PER_BLOCKER_PER_RUN` set to 2; everything
 * else (strong matches first, the caps of 2 a month per card and per founder, oldest card first)
 * is unchanged, so the two policies differ in that one number only.
 *
 * THE SECOND LEVER: the cap per founder. The same month is run with the rule as built (one ask
 * per card a week) under three caps for each founder: 2 asks a calendar month (Laura's, as
 * built), at most 2 in each weekly email with no monthly cap, and at most 1 in each weekly email
 * with no monthly cap. It shows how much help the cap holds back, and how many asks the busiest
 * founder then gets in a month: the figures for Laura to weigh. The rule as built keeps her cap.
 *
 * WHAT IT SHOWS (the figures are printed: `npx vitest run tests/dataset/matching --silent=false`):
 * helpers who have been through a topic are scarce, so a second ask in the same week takes a
 * founder away from another card that has nobody. "Two at a time" helps a few cards a week sooner
 * but leaves more cards with no "I can help" at all by the end, sends more asks per card helped,
 * and gives a card two helpers at once in the same week (a collision) in about p² of the cards
 * asked twice. "One at a time" never has a same-week collision.
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { AskPlan, MatchingBlocker, MatchingInput, PastAsk } from '@/features/matching';
import { addDays } from '@/lib/clock';
import type * as LimitsModule from '@/lib/limits';
import { consoleLogger } from '@/lib/logger';

import { loadMatchingDataset, RUN_AT, toBlocker, type MatchingDataset } from './matching-dataset';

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
/** Four weekly runs: two in November, two in December (each card's caps reset once). */
const RUNS = 4;
const TRIALS = 300;
const SEED = 20261130;
/** The chances that an asked founder says "I can help" within the week. */
const REPLY_CHANCES = [0.15, 0.3, 0.5] as const;

type PlanAsks = (input: MatchingInput) => AskPlan;

/** One policy's averages over the trials, for one reply chance. */
interface PolicyFigures {
  /** Share of cards with an "I can help" after the first run. */
  readonly helpedAfterWeekOne: number;
  /** Share of cards with an "I can help" after all four runs. */
  readonly helpedAfterFourWeeks: number;
  /** Asks sent in the four runs, on average. */
  readonly asksSent: number;
  /** Asks sent for each card that got an "I can help": the cost of a helped card. */
  readonly asksPerCardHelped: number;
  /** Share of cards where two founders said "I can help" from asks of the same week. */
  readonly sameWeekCollisions: number;
  /** The most asks one founder had in one run, over every trial. */
  readonly mostAsksForOneFounderInOneRun: number;
  /** The most asks one founder had in one calendar month, over every trial. */
  readonly mostAsksForOneFounderInOneMonth: number;
  /** The busiest founder's asks in the busiest month, averaged over the trials. */
  readonly busiestFounderMonthOnAverage: number;
}

/** A small, fast, seeded random number generator (mulberry32): the same figures every run. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function monthOf(date: Date): string {
  return date.toISOString().slice(0, 7);
}

/** Runs one trial of four weekly runs and returns what happened. */
function runTrial(
  planAsks: PlanAsks,
  facts: Omit<MatchingInput, 'now' | 'pastAsks'>,
  replyChance: number,
  random: () => number,
): {
  helpedAfterWeekOne: number;
  helped: number;
  asks: number;
  collisions: number;
  mostInARun: number;
  mostInAMonth: number;
} {
  const pastAsks: PastAsk[] = [];
  const helpedCards = new Set<string>();
  const asksByFounderMonth = new Map<string, number>();
  let helpedAfterWeekOne = 0;
  let collisions = 0;
  let mostInARun = 0;

  for (let run = 0; run < RUNS; run += 1) {
    const now = addDays(RUN_AT, run * DAYS_PER_WEEK);
    const plan = planAsks({ ...facts, now, pastAsks });
    const asksByFounder = new Map<string, number>();
    const canHelpByCard = new Map<string, number>();
    for (const ask of plan.asks) {
      const saysYes = random() < replyChance;
      pastAsks.push({
        blockerId: ask.blockerId,
        helperId: ask.helperId,
        askedAt: now,
        week: plan.week,
        answer: saysYes ? 'can_help' : 'none',
      });
      asksByFounder.set(ask.helperId, (asksByFounder.get(ask.helperId) ?? 0) + 1);
      const monthKey = `${ask.helperId}|${monthOf(now)}`;
      asksByFounderMonth.set(monthKey, (asksByFounderMonth.get(monthKey) ?? 0) + 1);
      if (saysYes) canHelpByCard.set(ask.blockerId, (canHelpByCard.get(ask.blockerId) ?? 0) + 1);
    }
    for (const [cardId, count] of canHelpByCard) {
      helpedCards.add(cardId);
      if (count > 1) collisions += 1;
    }
    mostInARun = Math.max(mostInARun, ...asksByFounder.values(), 0);
    if (run === 0) helpedAfterWeekOne = helpedCards.size;
  }
  return {
    helpedAfterWeekOne,
    helped: helpedCards.size,
    asks: pastAsks.length,
    collisions,
    mostInARun,
    mostInAMonth: Math.max(...asksByFounderMonth.values(), 0),
  };
}

/** Averages one policy over the trials for one reply chance. */
function figuresFor(
  planAsks: PlanAsks,
  facts: Omit<MatchingInput, 'now' | 'pastAsks'>,
  replyChance: number,
): PolicyFigures {
  const random = seededRandom(SEED + Math.round(replyChance * 1000));
  const cards = facts.blockers.length;
  let helpedAfterWeekOne = 0;
  let helped = 0;
  let asks = 0;
  let collisions = 0;
  let mostInARun = 0;
  let mostInAMonth = 0;
  let busiestMonths = 0;
  for (let trial = 0; trial < TRIALS; trial += 1) {
    const result = runTrial(planAsks, facts, replyChance, random);
    helpedAfterWeekOne += result.helpedAfterWeekOne;
    helped += result.helped;
    asks += result.asks;
    collisions += result.collisions;
    mostInARun = Math.max(mostInARun, result.mostInARun);
    mostInAMonth = Math.max(mostInAMonth, result.mostInAMonth);
    busiestMonths += result.mostInAMonth;
  }
  return {
    helpedAfterWeekOne: helpedAfterWeekOne / (TRIALS * cards),
    helpedAfterFourWeeks: helped / (TRIALS * cards),
    asksSent: asks / TRIALS,
    asksPerCardHelped: helped === 0 ? 0 : asks / helped,
    sameWeekCollisions: collisions / (TRIALS * cards),
    mostAsksForOneFounderInOneRun: mostInARun,
    mostAsksForOneFounderInOneMonth: mostInAMonth,
    busiestFounderMonthOnAverage: busiestMonths / TRIALS,
  };
}

/** The rule with some of `src/lib/limits.ts` replaced, loaded afresh. */
async function ruleWith(limits: Readonly<Record<string, number>>): Promise<PlanAsks> {
  vi.resetModules();
  vi.doMock('@/lib/limits', async (importOriginal) => ({
    ...(await importOriginal<typeof LimitsModule>()),
    ...limits,
  }));
  const { planAsksForWeek } = await import('@/features/matching');
  vi.doUnmock('@/lib/limits');
  return planAsksForWeek;
}

/** A monthly cap so high it never bites: the weekly cap is then the only one. */
const NO_MONTHLY_CAP = 99;

function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}

describe('one founder a week, or two at a time: the weekly email simulated on the made-up dataset', () => {
  const results = new Map<number, { oneAtATime: PolicyFigures; twoAtATime: PolicyFigures }>();
  const caps = new Map<
    number,
    { twoAMonth: PolicyFigures; twoAWeek: PolicyFigures; oneAWeek: PolicyFigures }
  >();

  beforeAll(async () => {
    const { planAsksForWeek: oneAtATime } = await import('@/features/matching');
    const twoAtATime = await ruleWith({ MAX_NEW_ASKS_PER_BLOCKER_PER_RUN: 2 });
    const twoAWeek = await ruleWith({
      MAX_ASKS_PER_HELPER_PER_MONTH: NO_MONTHLY_CAP,
      MAX_ASKS_PER_HELPER_PER_WEEK: 2,
    });
    const oneAWeek = await ruleWith({
      MAX_ASKS_PER_HELPER_PER_MONTH: NO_MONTHLY_CAP,
      MAX_ASKS_PER_HELPER_PER_WEEK: 1,
    });

    const dataset: MatchingDataset = await loadMatchingDataset();
    const firstPostedAt = addDays(RUN_AT, -1).getTime();
    const blockers: MatchingBlocker[] = dataset.cases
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
    for (const chance of REPLY_CHANCES) {
      const asBuilt = figuresFor(oneAtATime, facts, chance);
      results.set(chance, {
        oneAtATime: asBuilt,
        twoAtATime: figuresFor(twoAtATime, facts, chance),
      });
      caps.set(chance, {
        twoAMonth: asBuilt,
        twoAWeek: figuresFor(twoAWeek, facts, chance),
        oneAWeek: figuresFor(oneAWeek, facts, chance),
      });
    }
    for (const [chance, cap] of caps) {
      consoleLogger.info('matching.helper_cap_simulation', {
        replyChance: percent(chance),
        twoAMonth: `helped after 4 weeks ${percent(cap.twoAMonth.helpedAfterFourWeeks)}, busiest founder ${cap.twoAMonth.busiestFounderMonthOnAverage.toFixed(1)} asks in a month`,
        twoAWeek: `helped after 4 weeks ${percent(cap.twoAWeek.helpedAfterFourWeeks)}, busiest founder ${cap.twoAWeek.busiestFounderMonthOnAverage.toFixed(1)} asks in a month`,
        oneAWeek: `helped after 4 weeks ${percent(cap.oneAWeek.helpedAfterFourWeeks)}, busiest founder ${cap.oneAWeek.busiestFounderMonthOnAverage.toFixed(1)} asks in a month`,
      });
    }

    for (const [chance, { oneAtATime: one, twoAtATime: two }] of results) {
      consoleLogger.info('matching.ask_policy_simulation', {
        replyChance: percent(chance),
        oneAtATime: `helped after week 1 ${percent(one.helpedAfterWeekOne)}, after 4 weeks ${percent(one.helpedAfterFourWeeks)}, asks ${one.asksSent.toFixed(1)}, asks per card helped ${one.asksPerCardHelped.toFixed(2)}, same-week collisions ${percent(one.sameWeekCollisions)}`,
        twoAtATime: `helped after week 1 ${percent(two.helpedAfterWeekOne)}, after 4 weeks ${percent(two.helpedAfterFourWeeks)}, asks ${two.asksSent.toFixed(1)}, asks per card helped ${two.asksPerCardHelped.toFixed(2)}, same-week collisions ${percent(two.sameWeekCollisions)}`,
      });
    }
  });

  it('gives every card one founder at a time: never two "I can help"s from the same week', () => {
    for (const { oneAtATime } of results.values()) {
      expect(oneAtATime.sameWeekCollisions).toBe(0);
    }
  });

  it('helps at least as many cards over four weeks one at a time as two at a time, at every reply chance', () => {
    for (const { oneAtATime, twoAtATime } of results.values()) {
      expect(oneAtATime.helpedAfterFourWeeks).toBeGreaterThanOrEqual(
        twoAtATime.helpedAfterFourWeeks,
      );
    }
  });

  it('costs fewer asks for each card helped one at a time: founders are asked less often for the same help', () => {
    for (const { oneAtATime, twoAtATime } of results.values()) {
      expect(oneAtATime.asksPerCardHelped).toBeLessThan(twoAtATime.asksPerCardHelped);
    }
  });

  it('shows the price of two at a time: collisions in the same week, more of them as founders say yes more often', () => {
    const collisions = REPLY_CHANCES.map(
      (chance) => results.get(chance)?.twoAtATime.sameWeekCollisions ?? 0,
    );
    expect(collisions.every((share) => share > 0)).toBe(true);
    expect([...collisions].sort((left, right) => left - right)).toEqual(collisions);
  });

  it('shows what the cap per founder holds back: a weekly cap helps more cards, and asks the busiest founder more often', () => {
    for (const cap of caps.values()) {
      expect(cap.twoAWeek.helpedAfterFourWeeks).toBeGreaterThan(cap.twoAMonth.helpedAfterFourWeeks);
      expect(cap.twoAWeek.busiestFounderMonthOnAverage).toBeGreaterThan(
        cap.twoAMonth.busiestFounderMonthOnAverage,
      );
      expect(cap.twoAWeek.mostAsksForOneFounderInOneRun).toBeLessThanOrEqual(2);
      expect(cap.oneAWeek.mostAsksForOneFounderInOneRun).toBeLessThanOrEqual(1);
    }
  });

  it('never gives one founder more than 2 asks in one weekly email, nor in one calendar month (E2, E13)', () => {
    for (const { oneAtATime, twoAtATime } of results.values()) {
      for (const figures of [oneAtATime, twoAtATime]) {
        expect(figures.mostAsksForOneFounderInOneRun).toBeLessThanOrEqual(2);
        expect(figures.mostAsksForOneFounderInOneMonth).toBeLessThanOrEqual(2);
      }
    }
  });
});
