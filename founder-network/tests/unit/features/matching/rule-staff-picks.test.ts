/**
 * Tests for the part of the matching rule that serves the names Volta staff leave on blockers
 * (F7; ASSUMPTIONS E14; Preksha, 11 Dec), one per rule, each on a handful of hand-made records.
 * Nothing here touches a database or a clock: "now" is an input of the rule.
 *
 * The automatic match is tested in `rule.test.ts`. What is tested here is where a name changes
 * it: the named founder is asked and nobody else, what holds a name back, what does not, and
 * that names are served before the automatic match.
 *
 * Ids are short words, not uuids: the rule only compares them.
 */

import { describe, expect, it } from 'vitest';

import { addDays } from '@/lib/clock';
import { MAX_ASKS_PER_HELPER_PER_MONTH, MAX_ASKS_PER_HELPER_PER_WEEK } from '@/lib/limits';

import { isoWeekOf } from '@/features/matching/calendar';
import { planAsksForWeek } from '@/features/matching/rule';
import type {
  AskPlan,
  MatchingBeenThere,
  MatchingBlocker,
  MatchingHelper,
  MatchingInput,
  MatchingTopic,
  PastAsk,
  StaffPick,
} from '@/features/matching/types';

/** A Tuesday at the digest's hour (H8), in ISO week 2026-W47 and in November in Halifax. */
const NOW = new Date('2026-11-17T13:00:00.000Z');
/** The Tuesday before: another ISO week, the same Atlantic month. */
const LAST_WEEK = new Date('2026-11-10T13:00:00.000Z');
/** A Tuesday in the month before, in Halifax as well as in UTC. */
const IN_OCTOBER = new Date('2026-10-20T13:00:00.000Z');
const ASKER_COMPANY = 'asker-company';
const RECORD_DATE = new Date('2026-03-10T12:00:00.000Z');

const B2B = 'b2b-enterprise';
const HIRING = 'hiring';
const SOMETHING_ELSE = 'other';
const NEW_TOPIC = 'cold-chain';

const TOPICS: readonly MatchingTopic[] = [
  { id: B2B, broadName: 'Sales', isCatchAll: false, isActive: true, isListed: true },
  { id: HIRING, broadName: 'Talent and team', isCatchAll: false, isActive: true, isListed: true },
  {
    id: SOMETHING_ELSE,
    broadName: 'Something else',
    isCatchAll: true,
    isActive: true,
    isListed: true,
  },
  // A new topic a founder typed, waiting for Volta staff (30 Nov).
  { id: NEW_TOPIC, broadName: 'Logistics', isCatchAll: false, isActive: true, isListed: false },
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

/** A founder with a been-there record, at a company of their own, who may be asked. */
function helper(personId: string): MatchingHelper {
  return { personId, companyId: `company-of-${personId}`, isAskable: true };
}

/** "Solved one on B2B sales in March". */
function record(personId: string): MatchingBeenThere {
  return { personId, topicId: B2B, source: 'solved', happenedAt: RECORD_DATE };
}

/**
 * A name staff left on a blocker a day ago: a founder of another company who has the network,
 * has asks switched on and has not had this week's email.
 */
function pick(blockerId: string, helperId: string, overrides: Partial<StaffPick> = {}): StaffPick {
  return {
    blockerId,
    helperId,
    requestedAt: addDays(NOW, -1),
    helperCompanyId: `company-of-${helperId}`,
    hasNetwork: true,
    hasAsksOn: true,
    hadDigestThisWeek: false,
    ...overrides,
  };
}

/** An unanswered ask sent earlier, in the ISO week of the day it was sent. */
function pastAsk(blockerId: string, helperId: string, askedAt: Date): PastAsk {
  return { blockerId, helperId, askedAt, week: isoWeekOf(askedAt), answer: 'none' };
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

/** The automatic asks of a plan as pairs "blocker:helper". */
function automaticPairs(askPlan: AskPlan): string[] {
  return askPlan.asks.map((ask) => `${ask.blockerId}:${ask.helperId}`);
}

/** What the plan decided about its names: "blocker:helper sent" or "blocker:helper <reason>". */
function pickLines(askPlan: AskPlan): string[] {
  return askPlan.staffPicks.map(
    (each) => `${each.blockerId}:${each.helperId} ${each.kind === 'sent' ? 'sent' : each.reason}`,
  );
}

describe('with no name waiting, the plan is the automatic match alone (E14)', () => {
  const input = {
    blockers: [blocker('b1'), blocker('b2', { companyId: 'another-company' })],
    helpers: [helper('h1'), helper('h2')],
    beenThere: [record('h1'), record('h2')],
  };

  it('plans the same asks whether the names are left out or given as an empty list', () => {
    const leftOut = plan(input);
    const empty = plan({ ...input, staffPicks: [] });

    expect(empty).toEqual(leftOut);
    expect(automaticPairs(leftOut)).toEqual(['b1:h1', 'b2:h2']);
    expect(leftOut.staffPicks).toEqual([]);
  });
});

describe('a name waiting on a blocker (E14)', () => {
  it('asks the named founder, who needs no been-there record at all', () => {
    const askPlan = plan({ blockers: [blocker('b1')], staffPicks: [pick('b1', 'named')] });

    expect(askPlan.staffPicks).toEqual([{ kind: 'sent', blockerId: 'b1', helperId: 'named' }]);
    expect(askPlan.asks).toEqual([]);
  });

  it('asks nobody else about that blocker: the automatic match is off for it', () => {
    const askPlan = plan({
      blockers: [blocker('b1'), blocker('b2', { companyId: 'another-company' })],
      helpers: [helper('match-1'), helper('match-2')],
      beenThere: [record('match-1'), record('match-2')],
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named sent']);
    // The other blocker is matched as on any week; nobody is matched to the one with a name.
    expect(automaticPairs(askPlan)).toEqual(['b2:match-1']);
  });

  it('asks nobody about the blocker when the named founder cannot be asked this week', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('strong-match')],
      beenThere: [record('strong-match')],
      staffPicks: [pick('b1', 'named', { hasAsksOn: false })],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named asks_switched_off']);
    expect(askPlan.asks).toEqual([]);
  });
});

describe('what does not hold a name back: the blocker’s own side of the rule (E14)', () => {
  it.each<[string, Partial<MatchingBlocker>]>([
    ['a topic that is "not sure"', { isTopicNotSure: true }],
    ['the catch-all "Something else"', { topicId: SOMETHING_ELSE }],
    ['a new topic that waits for Volta staff', { topicId: NEW_TOPIC }],
    ['a reply or a call offer it already has', { hasHelp: true }],
  ])('asks the named founder about a blocker with %s', (_what, overrides) => {
    const askPlan = plan({
      blockers: [blocker('b1', overrides)],
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named sent']);
  });

  it('asks a named founder in the blocker’s first week, though they are no strong match (M10)', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      helpers: [helper('named')],
      beenThere: [{ ...record('named'), topicId: HIRING }],
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named sent']);
  });

  it('asks the named founder though two founders were already asked about it this month (E4)', () => {
    const askPlan = plan({
      blockers: [blocker('b1', { postedAt: addDays(NOW, -15) })],
      pastAsks: [
        pastAsk('b1', 'first', new Date('2026-11-03T13:00:00.000Z')),
        pastAsk('b1', 'second', LAST_WEEK),
      ],
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named sent']);
  });

  it('asks the named founder though somebody already said "I can help" to it', () => {
    const askPlan = plan({
      blockers: [blocker('b1', { postedAt: addDays(NOW, -8) })],
      pastAsks: [{ ...pastAsk('b1', 'first', LAST_WEEK), answer: 'can_help' }],
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named sent']);
  });
});

describe('what holds a name back: the promises to the founder being asked (E14)', () => {
  it.each<[string, Partial<StaffPick>, string]>([
    ['is of the blocker’s own company (M3)', { helperCompanyId: ASKER_COMPANY }, 'same_company'],
    ['is no longer a founder the OS knows', { helperCompanyId: null }, 'not_a_founder'],
    ['no longer has the network (I3)', { hasNetwork: false }, 'not_on_pilot_list'],
    ['has asks switched off (M11b)', { hasAsksOn: false }, 'asks_switched_off'],
    ['already had this week’s email', { hadDigestThisWeek: true }, 'had_this_weeks_email'],
  ])('does not ask a named founder who %s', (_why, overrides, reason) => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      staffPicks: [pick('b1', 'named', overrides)],
    });

    expect(pickLines(askPlan)).toEqual([`b1:named ${reason}`]);
  });

  it('does not ask a founder twice about the same blocker, whatever they answered (E4)', () => {
    const askPlan = plan({
      blockers: [blocker('b1', { postedAt: addDays(NOW, -40) })],
      pastAsks: [{ ...pastAsk('b1', 'named', IN_OCTOBER), answer: 'not_this_time' }],
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named already_asked']);
  });

  it('keeps the named founder’s cap of asks a calendar month (E2)', () => {
    const asksThisMonth = Array.from({ length: MAX_ASKS_PER_HELPER_PER_MONTH }, (_, index) =>
      pastAsk(`earlier-${index}`, 'named', LAST_WEEK),
    );

    const atTheCap = plan({
      blockers: [blocker('b1')],
      pastAsks: asksThisMonth,
      staffPicks: [pick('b1', 'named')],
    });
    const underTheCap = plan({
      blockers: [blocker('b1')],
      pastAsks: asksThisMonth.slice(1),
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(atTheCap)).toEqual(['b1:named monthly_cap_reached']);
    expect(pickLines(underTheCap)).toEqual(['b1:named sent']);
  });

  it('does not count last month’s asks towards the cap: a new month starts it again', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      pastAsks: [pastAsk('x1', 'named', IN_OCTOBER), pastAsk('x2', 'named', IN_OCTOBER)],
      staffPicks: [pick('b1', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named sent']);
  });

  it('keeps the named founder’s cap of asks in one weekly email (E13)', () => {
    // A Tuesday whose ISO week began in November: two asks from the Monday count for this week's
    // email, and for last month, so only the weekly cap can be what holds the name back.
    const tuesdayInDecember = new Date('2026-12-01T13:00:00.000Z');
    const mondayInNovember = new Date('2026-11-30T13:00:00.000Z');
    const asksThisWeek = Array.from({ length: MAX_ASKS_PER_HELPER_PER_WEEK }, (_, index) =>
      pastAsk(`earlier-${index}`, 'named', mondayInNovember),
    );

    const askPlan = plan({
      now: tuesdayInDecember,
      blockers: [blocker('b1', { postedAt: addDays(tuesdayInDecember, -1) })],
      pastAsks: asksThisWeek,
      staffPicks: [pick('b1', 'named', { requestedAt: mondayInNovember })],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named weekly_cap_reached']);
  });

  it('gives the first reason that applies, so the same facts always give the same word', () => {
    const askPlan = plan({
      blockers: [blocker('b1')],
      staffPicks: [
        pick('b1', 'named', { hasNetwork: false, hasAsksOn: false, hadDigestThisWeek: true }),
      ],
    });

    expect(pickLines(askPlan)).toEqual(['b1:named not_on_pilot_list']);
  });

  it('asks nobody when the blocker is not one the run asks about (its founder is off the pilot list: I3)', () => {
    const askPlan = plan({ blockers: [], staffPicks: [pick('not-asking', 'named')] });

    expect(pickLines(askPlan)).toEqual(['not-asking:named blocker_not_asking']);
    expect(askPlan.asks).toEqual([]);
  });
});

describe('names are served before the automatic match (E14)', () => {
  it('gives a founder’s last place of the month to staff’s pick, not to the automatic match', () => {
    const busy = helper('busy');
    const input = {
      blockers: [
        blocker('matched', { postedAt: addDays(NOW, -3) }),
        blocker('picked', { postedAt: addDays(NOW, -1), companyId: 'another-company' }),
      ],
      helpers: [busy],
      beenThere: [record('busy')],
      // One ask already this month: one place left under the cap of 2.
      pastAsks: [pastAsk('earlier', 'busy', LAST_WEEK)],
    };

    const withoutAName = plan(input);
    const withAName = plan({ ...input, staffPicks: [pick('picked', 'busy')] });

    expect(automaticPairs(withoutAName)).toEqual(['matched:busy']);
    expect(pickLines(withAName)).toEqual(['picked:busy sent']);
    expect(automaticPairs(withAName)).toEqual([]);
  });

  it('counts the asks of names towards each other: a founder named three times is asked twice', () => {
    const askPlan = plan({
      blockers: [
        blocker('b1'),
        blocker('b2', { companyId: 'another-company' }),
        blocker('b3', { companyId: 'a-third-company' }),
      ],
      staffPicks: [
        pick('b3', 'named', { requestedAt: addDays(NOW, -1) }),
        pick('b1', 'named', { requestedAt: addDays(NOW, -3) }),
        pick('b2', 'named', { requestedAt: addDays(NOW, -2) }),
      ],
    });

    // The earliest named are served first, whatever order the names arrive in.
    expect(pickLines(askPlan)).toEqual([
      'b1:named sent',
      'b2:named sent',
      'b3:named monthly_cap_reached',
    ]);
  });

  it('settles two names given at the same instant by blocker id, so the order never changes', () => {
    const picks = [pick('b2', 'named'), pick('b1', 'named'), pick('b3', 'named')];
    const blockers = [
      blocker('b1'),
      blocker('b2', { companyId: 'another-company' }),
      blocker('b3', { companyId: 'a-third-company' }),
    ];

    const forwards = plan({ blockers, staffPicks: picks });
    const backwards = plan({ blockers, staffPicks: [...picks].reverse() });

    expect(pickLines(forwards)).toEqual([
      'b1:named sent',
      'b2:named sent',
      'b3:named monthly_cap_reached',
    ]);
    expect(backwards).toEqual(forwards);
  });

  it('lets the automatic match ask the named founder about another blocker with what is left', () => {
    const askPlan = plan({
      blockers: [blocker('picked'), blocker('matched', { companyId: 'another-company' })],
      helpers: [helper('named')],
      beenThere: [record('named')],
      staffPicks: [pick('picked', 'named')],
    });

    expect(pickLines(askPlan)).toEqual(['picked:named sent']);
    expect(automaticPairs(askPlan)).toEqual(['matched:named']);
  });
});

describe('once a name is used up, the automatic match takes over again (E14)', () => {
  it('asks the next founder the week after, counting the staff ask as one of the blocker’s two', () => {
    const askedByStaffLastWeek = pastAsk('b1', 'named', LAST_WEEK);
    const input = {
      blockers: [blocker('b1', { postedAt: addDays(NOW, -10) })],
      helpers: [helper('match-1'), helper('match-2')],
      beenThere: [record('match-1'), record('match-2')],
    };

    const nextWeek = plan({ ...input, pastAsks: [askedByStaffLastWeek] });
    const afterTwoAsks = plan({
      ...input,
      pastAsks: [askedByStaffLastWeek, pastAsk('b1', 'match-1', addDays(NOW, -1))],
    });

    expect(automaticPairs(nextWeek)).toEqual(['b1:match-1']);
    // E4: two asks about the blocker are dated this month, the staff ask included.
    expect(afterTwoAsks.asks).toEqual([]);
  });

  it('asks nobody more once the named founder said "I can help"', () => {
    const askPlan = plan({
      blockers: [blocker('b1', { postedAt: addDays(NOW, -10) })],
      helpers: [helper('match-1')],
      beenThere: [record('match-1')],
      pastAsks: [{ ...pastAsk('b1', 'named', LAST_WEEK), answer: 'can_help' }],
    });

    expect(askPlan.asks).toEqual([]);
  });
});
