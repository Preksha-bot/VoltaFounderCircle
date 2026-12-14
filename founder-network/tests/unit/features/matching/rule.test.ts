/**
 * Tests for the matching rule (F7; spec 06 M2 to M12, J; ASSUMPTIONS E1 to E9, D7; Laura 20 Nov,
 * L3; Laura's main list, 30 Nov), one per rule, each on a handful of hand-made records. Nothing here touches a database or a
 * clock: "now" is an input of the rule.
 *
 * One run asks ONE founder about a blocker (E1), so a test that is about who is left out makes
 * the founder who must be left out the one the rule would otherwise pick first, and a test that
 * is about the order reads it one pick at a time (`preferenceOrder`).
 *
 * Ids are short words, not uuids: the rule only compares them.
 */

import { describe, expect, it } from 'vitest';

import { addDays } from '@/lib/clock';
import {
  MAX_ASKS_PER_BLOCKER_PER_MONTH,
  MAX_ASKS_PER_HELPER_PER_MONTH,
  MAX_NEW_ASKS_PER_BLOCKER_PER_RUN,
} from '@/lib/limits';

import { isoWeekOf } from '@/features/matching/calendar';
import { explainMatch, indexTopicsById, planAsksForWeek } from '@/features/matching/rule';
import type {
  AskAnswer,
  AskPlan,
  MatchingBeenThere,
  MatchingBlocker,
  MatchingHelper,
  MatchingInput,
  MatchingTopic,
  PastAsk,
} from '@/features/matching/types';

/** A Tuesday at the digest's hour (H8), in ISO week 2026-W47 and in November in Halifax. */
const NOW = new Date('2026-11-17T13:00:00.000Z');
/** The first Tuesday of November 2026 at the digest's hour: four more runs follow in the month. */
const FIRST_TUESDAY_OF_NOVEMBER = new Date('2026-11-03T13:00:00.000Z');
/** A Tuesday in the month before, in Halifax as well as in UTC. */
const IN_OCTOBER = new Date('2026-10-20T13:00:00.000Z');
const DAYS_PER_WEEK = 7;
const ASKER_COMPANY = 'asker-company';
const RECORD_DATE = new Date('2026-03-10T12:00:00.000Z');

const B2B = 'b2b-enterprise';
const FIRST_CUSTOMER = 'first-customer';
const HIRING = 'hiring';
const SOMETHING_ELSE = 'other';

/** A topic of Laura's main list, unless the overrides say otherwise. */
function topic(
  id: string,
  broadName: string,
  overrides: Partial<MatchingTopic> = {},
): MatchingTopic {
  return { id, broadName, isCatchAll: false, isActive: true, isListed: true, ...overrides };
}

/** A topic or subtopic a founder added that waits off the main list for Volta staff (30 Nov). */
function waitingTopic(id: string, broadName: string): MatchingTopic {
  return topic(id, broadName, { isListed: false });
}

const TOPICS: readonly MatchingTopic[] = [
  topic(B2B, 'Sales'),
  topic(FIRST_CUSTOMER, 'Sales'),
  topic(HIRING, 'Talent and team'),
  topic(SOMETHING_ELSE, 'Something else', { isCatchAll: true }),
];

/** A shared, open blocker on B2B sales, posted yesterday (so in its first week). */
function blocker(blockerId: string, overrides: Partial<MatchingBlocker> = {}): MatchingBlocker {
  return {
    blockerId,
    companyId: ASKER_COMPANY,
    topicId: B2B,
    isTopicNotSure: false,
    postedAt: addDays(NOW, -1),
    hasHelp: false,
    ...overrides,
  };
}

/** The same blocker, posted eight days ago: past its first week, so partial matches count. */
function olderBlocker(
  blockerId: string,
  overrides: Partial<MatchingBlocker> = {},
): MatchingBlocker {
  return blocker(blockerId, { postedAt: addDays(NOW, -8), ...overrides });
}

/** A founder at a company of their own, who may be asked. */
function helper(personId: string, overrides: Partial<MatchingHelper> = {}): MatchingHelper {
  return { personId, companyId: `company-of-${personId}`, isAskable: true, ...overrides };
}

/** A been-there record: by default "solved one on B2B sales in March". */
function record(personId: string, overrides: Partial<MatchingBeenThere> = {}): MatchingBeenThere {
  return { personId, topicId: B2B, source: 'solved', happenedAt: RECORD_DATE, ...overrides };
}

/**
 * An ask sent earlier, in the ISO week of the day it was sent. A null blocker is an ask whose
 * blocker was since deleted (migration 0024).
 */
function pastAsk(
  blockerId: string | null,
  helperId: string,
  askedAt: Date,
  answer: AskAnswer = 'none',
): PastAsk {
  return { blockerId, helperId, askedAt, week: isoWeekOf(askedAt), answer };
}

/** Runs the rule on the parts a test cares about; everything else is empty. */
function plan(input: Partial<MatchingInput>): AskPlan {
  return planAsksForWeek({
    now: NOW,
    topics: TOPICS,
    blockers: [],
    helpers: [],
    beenThere: [],
    pastAsks: [],
    ...input,
  });
}

/** Who the plan asks about one blocker. */
function askedAbout(askPlan: AskPlan, blockerId: string): string[] {
  return askPlan.asks.filter((ask) => ask.blockerId === blockerId).map((ask) => ask.helperId);
}

/** The plan as pairs "blocker:helper", in the order the asks were given out. */
function pairs(askPlan: AskPlan): string[] {
  return askPlan.asks.map((ask) => `${ask.blockerId}:${ask.helperId}`);
}

/**
 * The order the rule prefers the founders in for one blocker: who a run asks, then who it asks
 * when that founder is not there, and so on until it asks nobody. A run asks one founder about a
 * blocker (E1), so the order can only be read one pick at a time.
 */
function preferenceOrder(input: Partial<MatchingInput>, blockerId: string): string[] {
  const order: string[] = [];
  let helpers = input.helpers ?? [];
  while (helpers.length > 0) {
    const [picked] = askedAbout(plan({ ...input, helpers }), blockerId);
    if (picked === undefined) break;
    order.push(picked);
    helpers = helpers.filter((each) => each.personId !== picked);
  }
  return order;
}

/**
 * Runs the rule once a week from `firstRun`, feeding each run's asks back as asks nobody answered.
 *
 * @returns what each run asked, as pairs "blocker:helper".
 */
function runWeekly(input: Partial<MatchingInput>, firstRun: Date, runs: number): string[][] {
  const pastAsks = [...(input.pastAsks ?? [])];
  const askedByRun: string[][] = [];
  for (let run = 0; run < runs; run += 1) {
    const now = addDays(firstRun, run * DAYS_PER_WEEK);
    const askPlan = plan({ ...input, now, pastAsks });
    askedByRun.push(pairs(askPlan));
    pastAsks.push(...askPlan.asks.map((ask) => pastAsk(ask.blockerId, ask.helperId, now)));
  }
  return askedByRun;
}

describe('who matches a blocker (spec 06 M2)', () => {
  it('asks a founder who has been through the same specific topic, and says why (M15)', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('h1')],
      beenThere: [record('h1')],
    });

    expect(askPlan.asks).toEqual([
      {
        blockerId: 'b1',
        helperId: 'h1',
        reason: { matchKind: 'strong', source: 'solved', topicId: B2B, happenedAt: RECORD_DATE },
      },
    ]);
  });

  it('counts another specific topic under the same broad topic as a partial match', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers: [helper('h1')],
      beenThere: [record('h1', { topicId: FIRST_CUSTOMER, source: 'replied' })],
    });

    expect(askPlan.asks).toEqual([
      {
        blockerId: 'b1',
        helperId: 'h1',
        reason: {
          matchKind: 'partial',
          source: 'replied',
          topicId: FIRST_CUSTOMER,
          happenedAt: RECORD_DATE,
        },
      },
    ]);
  });

  it('asks nobody who has only been through a topic under another broad topic', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers: [helper('h1')],
      beenThere: [record('h1', { topicId: HIRING })],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('compares broad topic names ignoring capitals and spacing (D3)', () => {
    const askPlan = plan({
      topics: [topic(B2B, 'Sales'), topic(FIRST_CUSTOMER, '  sales ')],
      blockers: [olderBlocker('b1')],
      helpers: [helper('h1')],
      beenThere: [record('h1', { topicId: FIRST_CUSTOMER })],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h1']);
  });

  it('never counts a record under "Something else" as a partial match (D7)', () => {
    const askPlan = plan({
      topics: [
        topic('odd-one-out', 'Something else'),
        topic(SOMETHING_ELSE, 'Something else', { isCatchAll: true }),
      ],
      blockers: [olderBlocker('b1', { topicId: 'odd-one-out' })],
      helpers: [helper('h1')],
      beenThere: [record('h1', { topicId: SOMETHING_ELSE })],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('asks a founder with both a strong and a partial record once, as a strong match', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers: [helper('h1')],
      beenThere: [
        record('h1', { topicId: FIRST_CUSTOMER, source: 'solved' }),
        record('h1', { topicId: B2B, source: 'tapped' }),
      ],
    });

    expect(askPlan.asks).toHaveLength(1);
    expect(askPlan.asks[0]?.reason).toMatchObject({
      matchKind: 'strong',
      source: 'tapped',
      topicId: B2B,
    });
  });

  it('asks nobody when nobody has been anywhere, as at launch (M9)', () => {
    const askPlan = plan({
      blockers: [blocker('b1'), olderBlocker('b2')],
      helpers: [helper('h1')],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('names the ISO week of the run (E3)', () => {
    expect(plan({}).week).toBe('2026-W47');
  });
});

describe('two founders over a month, one at a time (E1, E4; Laura 20 Nov, L3)', () => {
  const everyone = ['h1', 'h2', 'h3', 'h4', 'h5'];
  const helpers = everyone.map((id) => helper(id));
  const beenThere = everyone.map((id) => record(id));
  /** Posted the day before November's first run. */
  const postedInNovember = blocker('b1', { postedAt: addDays(FIRST_TUESDAY_OF_NOVEMBER, -1) });

  it('asks one founder about a blocker in one run, however many match', () => {
    const askPlan = plan({ blockers: [blocker('b1')], helpers, beenThere });

    expect(MAX_NEW_ASKS_PER_BLOCKER_PER_RUN).toBe(1);
    expect(askedAbout(askPlan, 'b1')).toEqual(['h1']);
  });

  it('asks the second founder only at a later run', () => {
    const askedByRun = runWeekly(
      { blockers: [postedInNovember], helpers, beenThere },
      FIRST_TUESDAY_OF_NOVEMBER,
      2,
    );

    expect(askedByRun).toEqual([['b1:h1'], ['b1:h2']]);
  });

  it('asks nobody else about a blocker once two founders were asked in the calendar month', () => {
    const askedByRun = runWeekly(
      { blockers: [postedInNovember], helpers, beenThere },
      FIRST_TUESDAY_OF_NOVEMBER,
      4,
    );

    expect(MAX_ASKS_PER_BLOCKER_PER_MONTH).toBe(2);
    // The four Tuesdays of November 2026 after the blocker was posted: 3, 10, 17 and 24.
    expect(askedByRun).toEqual([['b1:h1'], ['b1:h2'], [], []]);
  });

  it('counts "Not this time" towards the two of the month: the ask was sent', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers,
      beenThere,
      pastAsks: [
        pastAsk('b1', 'h1', new Date('2026-11-03T13:00:00Z'), 'not_this_time'),
        pastAsk('b1', 'h2', new Date('2026-11-10T13:00:00Z'), 'not_this_time'),
      ],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('asks about a blocker again the next month, under the same rule: two more, one at a time', () => {
    const askedByRun = runWeekly(
      { blockers: [postedInNovember], helpers, beenThere },
      FIRST_TUESDAY_OF_NOVEMBER,
      7,
    );

    // 1, 8 and 15 December are the fifth, sixth and seventh runs.
    expect(askedByRun.slice(4)).toEqual([['b1:h3'], ['b1:h4'], []]);
  });

  it("counts the blocker's month in Atlantic time, not in UTC", () => {
    // The first hours of 1 December in UTC are still 30 November in Halifax.
    const stillNovemberInHalifax = [
      pastAsk('b1', 'h1', new Date('2026-12-01T01:00:00.000Z')),
      pastAsk('b1', 'h2', new Date('2026-12-01T02:00:00.000Z')),
    ];
    const alreadyDecemberInHalifax = [
      pastAsk('b1', 'h1', new Date('2026-12-01T05:00:00.000Z')),
      pastAsk('b1', 'h2', new Date('2026-12-01T06:00:00.000Z')),
    ];
    // The run of the week after, so "one ask a week" is not what decides.
    const secondTuesdayOfDecember = new Date('2026-12-08T13:00:00.000Z');
    const input = {
      now: secondTuesdayOfDecember,
      blockers: [postedInNovember],
      helpers,
      beenThere,
    };

    expect(askedAbout(plan({ ...input, pastAsks: stillNovemberInHalifax }), 'b1')).toEqual(['h3']);
    expect(plan({ ...input, pastAsks: alreadyDecemberInHalifax }).asks).toEqual([]);
  });
});

describe('week 1, then later weeks (spec 06 M10; E4)', () => {
  const beenThere = [
    record('strong-one'),
    record('partial-one', { topicId: FIRST_CUSTOMER }),
    record('partial-two', { topicId: FIRST_CUSTOMER }),
  ];
  const helpers = [helper('strong-one'), helper('partial-one'), helper('partial-two')];

  it('asks the best strong match in week 1, even if that is the only one', () => {
    const askPlan = plan({ blockers: [blocker('b1')], helpers, beenThere });

    expect(askedAbout(askPlan, 'b1')).toEqual(['strong-one']);
  });

  it('asks nobody in week 1 when there is no strong match: no topping up with partial matches', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('partial-one'), helper('partial-two')],
      beenThere,
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('counts the first 7 days after posting as week 1', () => {
    const onlyPartialMatches = [helper('partial-one'), helper('partial-two')];
    const justInside = plan({
      blockers: [blocker('b1', { postedAt: new Date(addDays(NOW, -7).getTime() + 1) })],
      helpers: onlyPartialMatches,
      beenThere,
    });
    const justOutside = plan({
      blockers: [blocker('b1', { postedAt: addDays(NOW, -7) })],
      helpers: onlyPartialMatches,
      beenThere,
    });

    expect(justInside.asks).toEqual([]);
    expect(askedAbout(justOutside, 'b1')).toEqual(['partial-one']);
  });

  it('keeps to strong matches for a second ask that still falls inside the first 7 days', () => {
    // Posted on Sunday and asked about that day; the next run is on Tuesday, in a new ISO week
    // but only two days on. The founder left is a partial match, so nobody is asked.
    const sunday = new Date('2026-11-15T13:00:00.000Z');
    const askPlan = plan({
      blockers: [blocker('b1', { postedAt: sunday })],
      helpers,
      beenThere,
      pastAsks: [pastAsk('b1', 'strong-one', sunday)],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('widens to partial matches for the second ask, a week after the first', () => {
    const askedByRun = runWeekly({ blockers: [blocker('b1')], helpers, beenThere }, NOW, 2);

    expect(askedByRun).toEqual([['b1:strong-one'], ['b1:partial-one']]);
  });

  it('asks a strong match before a partial one for the second ask, whatever their sources', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers: [helper('asked-last-week'), helper('partial-solved'), helper('strong-tapped')],
      beenThere: [
        record('asked-last-week'),
        record('partial-solved', { topicId: FIRST_CUSTOMER, source: 'solved' }),
        record('strong-tapped', { source: 'tapped' }),
      ],
      pastAsks: [pastAsk('b1', 'asked-last-week', addDays(NOW, -7))],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['strong-tapped']);
  });

  it('prefers every strong match to every partial one after week 1, then goes by source', () => {
    const order = preferenceOrder(
      {
        blockers: [olderBlocker('b1')],
        helpers: [
          helper('partial-solved'),
          helper('partial-tapped'),
          helper('partial-replied'),
          helper('strong-tapped'),
        ],
        beenThere: [
          record('partial-solved', { topicId: FIRST_CUSTOMER, source: 'solved' }),
          record('partial-tapped', { topicId: FIRST_CUSTOMER, source: 'tapped' }),
          record('partial-replied', { topicId: FIRST_CUSTOMER, source: 'replied' }),
          record('strong-tapped', { source: 'tapped' }),
        ],
      },
      'b1',
    );

    expect(order).toEqual(['strong-tapped', 'partial-solved', 'partial-replied', 'partial-tapped']);
  });
});

describe('who is left out (spec 06 M3, M5, J4; E2, E4)', () => {
  it("leaves out everyone at the asker's own company", () => {
    // "co-founder" comes before "h1" by id, so only the company keeps them from being asked.
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('co-founder', { companyId: ASKER_COMPANY }), helper('h1')],
      beenThere: [record('co-founder'), record('h1')],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h1']);
  });

  it('leaves out anyone who may not be asked: asks switched off, no network, already emailed', () => {
    // "a-switched-off" comes first by id, so only the switch keeps them from being asked.
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('a-switched-off', { isAskable: false }), helper('h1')],
      beenThere: [record('a-switched-off'), record('h1')],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h1']);
  });

  it('leaves out a founder who has records but is not among the helpers given', () => {
    const askPlan = plan({ blockers: [blocker('b1')], helpers: [], beenThere: [record('h1')] });

    expect(askPlan.asks).toEqual([]);
  });

  it('leaves out anyone already asked twice this calendar month; "Not this time" counts (E2)', () => {
    // The founder at the cap solved one, the other only tapped: without the cap the first is asked.
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('asked-twice'), helper('asked-once')],
      beenThere: [record('asked-twice'), record('asked-once', { source: 'tapped' })],
      pastAsks: [
        pastAsk('earlier-1', 'asked-twice', new Date('2026-11-03T13:00:00Z'), 'not_this_time'),
        pastAsk('earlier-2', 'asked-twice', new Date('2026-11-10T13:00:00Z'), 'not_this_time'),
        pastAsk('earlier-1', 'asked-once', new Date('2026-11-03T13:00:00Z')),
      ],
    });

    expect(MAX_ASKS_PER_HELPER_PER_MONTH).toBe(2);
    expect(askedAbout(askPlan, 'b1')).toEqual(['asked-once']);
  });

  it('still counts an ask whose blocker was since taken down: no third ask in the month (E2)', () => {
    // As above, with one of the two asks kept without its blocker (migration 0024).
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('asked-twice'), helper('asked-once')],
      beenThere: [record('asked-twice'), record('asked-once', { source: 'tapped' })],
      pastAsks: [
        pastAsk(null, 'asked-twice', new Date('2026-11-03T13:00:00Z')),
        pastAsk('earlier-2', 'asked-twice', new Date('2026-11-10T13:00:00Z'), 'not_this_time'),
        pastAsk(null, 'asked-once', new Date('2026-11-03T13:00:00Z')),
      ],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['asked-once']);
  });

  it('counts an ask with no blocker for its helper only, never against a blocker', () => {
    // Two asks this week and this month that belong to no blocker any more, one answered "I can
    // help". They use up h2's month. They must not make b1 look asked this week, taken up, or
    // at its own cap of two.
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('h1'), helper('h2')],
      beenThere: [record('h1', { source: 'tapped' }), record('h2')],
      pastAsks: [pastAsk(null, 'h2', NOW, 'can_help'), pastAsk(null, 'h2', NOW)],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h1']);
  });

  it("counts the founder's month in Atlantic time, not in UTC (E2)", () => {
    // The first hours of Tuesday 1 December 2026 in UTC are still 30 November in Halifax, so two
    // asks sent then leave December's two untouched. The run is the next week's (8 December), so
    // the cap of one weekly email (E13) is not what is tested here.
    const nextTuesday = new Date('2026-12-08T13:00:00.000Z');
    const input = {
      now: nextTuesday,
      blockers: [blocker('b1', { postedAt: addDays(nextTuesday, -1) })],
      helpers: [helper('h1')],
      beenThere: [record('h1')],
    };
    const stillNovemberInHalifax = [
      pastAsk('earlier-1', 'h1', new Date('2026-12-01T01:00:00.000Z')),
      pastAsk('earlier-2', 'h1', new Date('2026-12-01T02:00:00.000Z')),
    ];
    const alreadyDecemberInHalifax = [
      pastAsk('earlier-1', 'h1', new Date('2026-12-01T05:00:00.000Z')),
      pastAsk('earlier-2', 'h1', new Date('2026-12-01T06:00:00.000Z')),
    ];

    expect(askedAbout(plan({ ...input, pastAsks: stillNovemberInHalifax }), 'b1')).toEqual(['h1']);
    expect(plan({ ...input, pastAsks: alreadyDecemberInHalifax }).asks).toEqual([]);
  });

  it('puts no more than 2 asks in one weekly email, even with asks left in the month (E13)', () => {
    // Both earlier asks are in this ISO week's email but still November in Halifax: December's
    // two are untouched, and yet a third ask this week would make one email carry three.
    const firstOfDecember = new Date('2026-12-01T13:00:00.000Z');
    const askPlan = plan({
      now: firstOfDecember,
      blockers: [blocker('b1', { postedAt: addDays(firstOfDecember, -1) })],
      helpers: [helper('h1')],
      beenThere: [record('h1')],
      pastAsks: [
        pastAsk('earlier-1', 'h1', new Date('2026-12-01T01:00:00.000Z')),
        pastAsk('earlier-2', 'h1', new Date('2026-12-01T02:00:00.000Z')),
      ],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('never asks a founder about the same blocker twice, whatever they answered, even in a later month (E4)', () => {
    // Both were asked in October, so November's two asks are still to give. They solved one and
    // the third founder only tapped: without this rule one of them is asked again.
    const askPlan = plan({
      blockers: [blocker('b1', { postedAt: addDays(IN_OCTOBER, -1) })],
      helpers: [helper('no-answer'), helper('passed'), helper('h3')],
      beenThere: [record('no-answer'), record('passed'), record('h3', { source: 'tapped' })],
      pastAsks: [
        pastAsk('b1', 'no-answer', IN_OCTOBER),
        pastAsk('b1', 'passed', addDays(IN_OCTOBER, DAYS_PER_WEEK), 'not_this_time'),
      ],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h3']);
  });
});

describe('the order founders are asked in (spec 06 M4; E5)', () => {
  it('prefers those who solved one, then those who replied, then those who tapped', () => {
    const order = preferenceOrder(
      {
        blockers: [blocker('b1')],
        helpers: [helper('a-tapped'), helper('b-replied'), helper('c-solved')],
        beenThere: [
          record('a-tapped', { source: 'tapped' }),
          record('b-replied', { source: 'replied' }),
          record('c-solved', { source: 'solved' }),
        ],
      },
      'b1',
    );

    expect(order).toEqual(['c-solved', 'b-replied', 'a-tapped']);
  });

  it('ranks a founder by their strongest source for the topic', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('a-replied'), helper('b-tapped-and-solved')],
      beenThere: [
        record('a-replied', { source: 'replied' }),
        record('b-tapped-and-solved', { source: 'tapped' }),
        record('b-tapped-and-solved', { source: 'solved' }),
      ],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['b-tapped-and-solved']);
    expect(askPlan.asks[0]?.reason.source).toBe('solved');
  });

  it('then prefers whoever was asked longest ago, never-asked first (spec 03 R8)', () => {
    const order = preferenceOrder(
      {
        blockers: [blocker('b1')],
        helpers: [helper('a-asked-recently'), helper('b-asked-long-ago'), helper('c-never-asked')],
        beenThere: [
          record('a-asked-recently'),
          record('b-asked-long-ago'),
          record('c-never-asked'),
        ],
        pastAsks: [
          pastAsk('earlier-1', 'a-asked-recently', addDays(NOW, -7)),
          pastAsk('earlier-2', 'b-asked-long-ago', addDays(NOW, -60)),
        ],
      },
      'b1',
    );

    expect(order).toEqual(['c-never-asked', 'b-asked-long-ago', 'a-asked-recently']);
  });

  it('then goes by id, so the order is the same on every run', () => {
    const input = {
      blockers: [blocker('b1')],
      helpers: [helper('h-b'), helper('h-c'), helper('h-a')],
      beenThere: [record('h-c'), record('h-a'), record('h-b')],
    };

    expect(preferenceOrder(input, 'b1')).toEqual(['h-a', 'h-b', 'h-c']);
    expect(plan(input)).toEqual(plan(input));
  });
});

describe('sharing scarce helpers (spec 06 M12; E6)', () => {
  const oldest = blocker('oldest', { postedAt: addDays(NOW, -3) });
  const middle = blocker('middle', { postedAt: addDays(NOW, -2), companyId: 'another-company' });
  const newest = blocker('newest', { postedAt: addDays(NOW, -1), companyId: 'a-third-company' });
  const earlierThisMonth = new Date('2026-11-03T13:00:00Z');

  it('serves the oldest blocker first, whatever order the blockers arrive in', () => {
    const askPlan = plan({
      blockers: [newest, oldest],
      helpers: [helper('only-helper')],
      beenThere: [record('only-helper')],
      // One ask already this month, so one is left.
      pastAsks: [pastAsk('earlier-1', 'only-helper', earlierThisMonth)],
    });

    expect(pairs(askPlan)).toEqual(['oldest:only-helper']);
  });

  it('gives every waiting blocker its one ask of the run, oldest first', () => {
    const askPlan = plan({
      blockers: [newest, oldest],
      helpers: [helper('h1'), helper('h2')],
      beenThere: [record('h1'), record('h2')],
      // Each helper has one ask left this month: two asks for two blockers.
      pastAsks: [
        pastAsk('earlier-1', 'h1', earlierThisMonth),
        pastAsk('earlier-2', 'h2', earlierThisMonth),
      ],
    });

    expect(pairs(askPlan)).toEqual(['oldest:h1', 'newest:h2']);
  });

  it('gives a blocker its first ask before an older blocker gets its second', () => {
    // The older blocker was asked about once, last week, and that founder is at the newer
    // blocker's company. The one founder left matches both and can take one more ask this month:
    // it goes to the blocker nobody was asked about yet.
    const askedBefore = olderBlocker('asked-before');
    const askPlan = plan({
      blockers: [askedBefore, newest],
      helpers: [helper('asked-last-week', { companyId: newest.companyId }), helper('only-helper')],
      beenThere: [record('asked-last-week'), record('only-helper')],
      pastAsks: [
        pastAsk('asked-before', 'asked-last-week', addDays(NOW, -7)),
        pastAsk('earlier-1', 'only-helper', earlierThisMonth),
      ],
    });

    expect(pairs(askPlan)).toEqual(['newest:only-helper']);
  });

  it('still gives the older blocker its second ask when there are founders enough', () => {
    const askedBefore = olderBlocker('asked-before');
    const askPlan = plan({
      blockers: [askedBefore, newest],
      helpers: [helper('asked-last-week'), helper('h1'), helper('h2')],
      beenThere: [record('asked-last-week'), record('h1'), record('h2')],
      pastAsks: [pastAsk('asked-before', 'asked-last-week', addDays(NOW, -7))],
    });

    expect(pairs(askPlan)).toEqual(['newest:h1', 'asked-before:h2']);
  });

  it('puts a founder asked earlier in the same run behind one who was not (spec 03 R8)', () => {
    const askPlan = plan({
      blockers: [oldest, newest],
      helpers: [helper('h1'), helper('h2')],
      beenThere: [record('h1'), record('h2')],
    });

    expect(pairs(askPlan)).toEqual(['oldest:h1', 'newest:h2']);
  });

  it('never gives one founder more than 2 asks in a month, counting asks of the same run', () => {
    const askPlan = plan({
      blockers: [oldest, middle, newest],
      helpers: [helper('only-helper')],
      beenThere: [record('only-helper')],
    });

    expect(pairs(askPlan)).toEqual(['oldest:only-helper', 'middle:only-helper']);
  });
});

describe('blockers that get no asks (spec 06 M11a; E7 rule 2; D7)', () => {
  const helpers = [helper('h1')];
  const beenThere = [record('h1'), record('h1', { topicId: SOMETHING_ELSE })];

  it('sends no ask for a blocker whose topic is "not sure"', () => {
    const askPlan = plan({
      blockers: [blocker('b1', { isTopicNotSure: true })],
      helpers,
      beenThere,
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('sends no ask for a blocker under "Something else"', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1', { topicId: SOMETHING_ELSE })],
      helpers,
      beenThere,
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('sends no ask for a blocker whose topic is not on the list given', () => {
    const askPlan = plan({
      blockers: [blocker('b1', { topicId: 'no-such-topic' })],
      helpers,
      beenThere: [record('h1', { topicId: 'no-such-topic' })],
    });

    expect(askPlan.asks).toEqual([]);
  });
});

describe("topics waiting off the main list (Laura's main list, 30 Nov)", () => {
  const CERTIFICATION = 'hardware-certification';
  const TOOLING = 'hardware-tooling';
  const PILOT_TO_PAID = 'pilot-to-paid';
  const helpers = [helper('h1')];

  it('sends no ask for a blocker under a new topic that waits for Volta staff, even to a strong match', () => {
    const askPlan = plan({
      topics: [...TOPICS, waitingTopic(CERTIFICATION, 'Hardware')],
      blockers: [olderBlocker('b1', { topicId: CERTIFICATION })],
      helpers,
      beenThere: [record('h1', { topicId: CERTIFICATION })],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('sends no ask for a blocker under a waiting new topic when a sibling waits too', () => {
    const askPlan = plan({
      topics: [
        ...TOPICS,
        waitingTopic(CERTIFICATION, 'Hardware'),
        waitingTopic(TOOLING, 'Hardware'),
      ],
      blockers: [olderBlocker('b1', { topicId: CERTIFICATION })],
      helpers,
      beenThere: [record('h1', { topicId: TOOLING })],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('asks a strong match about a blocker under a waiting subtopic of a listed topic', () => {
    const askPlan = plan({
      topics: [...TOPICS, waitingTopic(PILOT_TO_PAID, 'Sales')],
      blockers: [blocker('b1', { topicId: PILOT_TO_PAID })],
      helpers,
      beenThere: [record('h1', { topicId: PILOT_TO_PAID })],
    });

    expect(askPlan.asks).toEqual([
      {
        blockerId: 'b1',
        helperId: 'h1',
        reason: {
          matchKind: 'strong',
          source: 'solved',
          topicId: PILOT_TO_PAID,
          happenedAt: RECORD_DATE,
        },
      },
    ]);
  });

  it('still gives a blocker under a waiting subtopic of a listed topic a partial match', () => {
    const askPlan = plan({
      topics: [...TOPICS, waitingTopic(PILOT_TO_PAID, 'Sales')],
      blockers: [olderBlocker('b1', { topicId: PILOT_TO_PAID })],
      helpers,
      beenThere: [record('h1', { topicId: FIRST_CUSTOMER })],
    });

    expect(askPlan.asks).toEqual([
      {
        blockerId: 'b1',
        helperId: 'h1',
        reason: {
          matchKind: 'partial',
          source: 'solved',
          topicId: FIRST_CUSTOMER,
          happenedAt: RECORD_DATE,
        },
      },
    ]);
  });

  it('counts a record under a waiting subtopic as a partial match for a listed sibling', () => {
    const askPlan = plan({
      topics: [...TOPICS, waitingTopic(PILOT_TO_PAID, 'Sales')],
      blockers: [olderBlocker('b1')],
      helpers,
      beenThere: [record('h1', { topicId: PILOT_TO_PAID })],
    });

    expect(askPlan.asks[0]?.reason).toMatchObject({ matchKind: 'partial', topicId: PILOT_TO_PAID });
  });

  it('compares a waiting subtopic’s topic with the main list ignoring capitals and spacing (D3)', () => {
    const askPlan = plan({
      topics: [...TOPICS, waitingTopic(PILOT_TO_PAID, '  SALES ')],
      blockers: [blocker('b1', { topicId: PILOT_TO_PAID })],
      helpers,
      beenThere: [record('h1', { topicId: PILOT_TO_PAID })],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h1']);
  });

  it('treats a topic typed under "Something else" as new: the catch-all is not a topic of the list', () => {
    const askPlan = plan({
      topics: [...TOPICS, waitingTopic('typed-under-catch-all', 'Something else')],
      blockers: [blocker('b1', { topicId: 'typed-under-catch-all' })],
      helpers,
      beenThere: [record('h1', { topicId: 'typed-under-catch-all' })],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('does not count a hidden topic as a topic of the main list', () => {
    const askPlan = plan({
      topics: [
        ...TOPICS,
        topic('old-hardware', 'Hardware', { isActive: false }),
        waitingTopic(CERTIFICATION, 'Hardware'),
      ],
      blockers: [blocker('b1', { topicId: CERTIFICATION })],
      helpers,
      beenThere: [record('h1', { topicId: CERTIFICATION })],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('matches a blocker under a new topic once staff have added it to the main list', () => {
    const askPlan = plan({
      topics: [...TOPICS, topic(CERTIFICATION, 'Hardware')],
      blockers: [blocker('b1', { topicId: CERTIFICATION })],
      helpers,
      beenThere: [record('h1', { topicId: CERTIFICATION })],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h1']);
  });

  it('matches a blocker under a waiting subtopic once a sibling under its topic joins the main list', () => {
    const askPlan = plan({
      topics: [...TOPICS, topic(TOOLING, 'Hardware'), waitingTopic(CERTIFICATION, 'Hardware')],
      blockers: [olderBlocker('b1', { topicId: CERTIFICATION })],
      helpers,
      beenThere: [record('h1', { topicId: TOOLING })],
    });

    expect(askPlan.asks[0]?.reason).toMatchObject({ matchKind: 'partial', topicId: TOOLING });
  });
});

describe('a blocker somebody has taken up (spec 03 R16; E4)', () => {
  const helpers = [helper('h1'), helper('h2')];
  const beenThere = [record('h1'), record('h2')];

  it('sends no more asks once the blocker has a reply or a call offer', () => {
    const askPlan = plan({ blockers: [blocker('b1', { hasHelp: true })], helpers, beenThere });

    expect(askPlan.asks).toEqual([]);
  });

  it('asks no second founder once the first said "I can help"', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers,
      beenThere,
      pastAsks: [pastAsk('b1', 'h1', addDays(NOW, -7), 'can_help')],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('asks the second founder after "Not this time": nobody took it up', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers,
      beenThere,
      pastAsks: [pastAsk('b1', 'h1', addDays(NOW, -7), 'not_this_time')],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h2']);
  });
});

describe('one ask a week (spec 07 A4.4; E3)', () => {
  const helpers = [helper('h1'), helper('h2')];
  const beenThere = [record('h1'), record('h2')];

  it('sends nothing more for a blocker that already had its ask in this ISO week', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers,
      beenThere,
      pastAsks: [pastAsk('b1', 'h1', new Date('2026-11-16T09:00:00Z'))],
    });

    expect(askPlan.asks).toEqual([]);
  });

  it('asks the next founder once the week has turned', () => {
    const askPlan = plan({
      blockers: [olderBlocker('b1')],
      helpers,
      beenThere,
      pastAsks: [pastAsk('b1', 'h1', new Date('2026-11-15T23:00:00Z'))],
    });

    expect(askedAbout(askPlan, 'b1')).toEqual(['h2']);
  });
});

describe('explainMatch: why a founder matches a topic (spec 06 M15)', () => {
  const topicsById = indexTopicsById([...TOPICS, topic('pilot-to-paid', 'Sales')]);
  const earlier = new Date('2026-02-01T12:00:00.000Z');
  const later = new Date('2026-06-01T12:00:00.000Z');

  it('names the strongest record on the same specific topic', () => {
    const reason = explainMatch(
      B2B,
      [
        record('h1', { source: 'tapped', happenedAt: later }),
        record('h1', { source: 'replied', happenedAt: earlier }),
        record('h1', { topicId: FIRST_CUSTOMER, source: 'solved', happenedAt: later }),
      ],
      topicsById,
    );

    expect(reason).toEqual({
      matchKind: 'strong',
      source: 'replied',
      topicId: B2B,
      happenedAt: earlier,
    });
  });

  it('names the most recent sibling record of the strongest source for a partial match', () => {
    const reason = explainMatch(
      B2B,
      [
        record('h1', { topicId: FIRST_CUSTOMER, source: 'solved', happenedAt: earlier }),
        record('h1', { topicId: 'pilot-to-paid', source: 'solved', happenedAt: later }),
        record('h1', { topicId: 'pilot-to-paid', source: 'tapped', happenedAt: later }),
      ],
      topicsById,
    );

    expect(reason).toEqual({
      matchKind: 'partial',
      source: 'solved',
      topicId: 'pilot-to-paid',
      happenedAt: later,
    });
  });

  it('settles two equal sibling records by topic id, so the answer never changes', () => {
    const records = [
      record('h1', { topicId: 'pilot-to-paid', happenedAt: later }),
      record('h1', { topicId: FIRST_CUSTOMER, happenedAt: later }),
    ];

    expect(explainMatch(B2B, records, topicsById)?.topicId).toBe(FIRST_CUSTOMER);
    expect(explainMatch(B2B, [...records].reverse(), topicsById)?.topicId).toBe(FIRST_CUSTOMER);
  });

  it('gives null when no record matches, or the topic is not on the list', () => {
    expect(explainMatch(B2B, [record('h1', { topicId: HIRING })], topicsById)).toBeNull();
    expect(explainMatch(B2B, [], topicsById)).toBeNull();
    expect(explainMatch('no-such-topic', [record('h1')], topicsById)).toBeNull();
  });
});
