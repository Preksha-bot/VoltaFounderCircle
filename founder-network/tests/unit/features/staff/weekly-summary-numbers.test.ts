/**
 * The weekly summary's blocker facts, worked out from the dashboard's rows (F14; ASSUMPTIONS I7,
 * I6): its numbers are the dashboard's own, whatever the data, and its list is the "Open 30 days
 * or more" category, oldest first. Made-up data only.
 */

import { describe, expect, it } from 'vitest';

import { daysAgo, ROWS_READ_AT, staffRow } from '../../../integration/staff/staff-rows';

import {
  BLOCKER_CATEGORIES,
  countByCategory,
  isInCategory,
} from '@/features/staff/blocker-categories';
import { summariseDashboard } from '@/features/staff/dashboard-numbers';
import {
  buildStaffBlockerRows,
  buildStaffDashboardView,
  NO_DASHBOARD_FACTS,
  type BlockerFact,
  type DashboardFacts,
  type DashboardNames,
} from '@/features/staff/dashboard-view';
import { buildWeeklySummaryEmail } from '@/features/staff/weekly-summary-email';
import { summariseBlockersForWeeklySummary } from '@/features/staff/weekly-summary-numbers';

const NAMES: DashboardNames = {
  founders: [{ personId: 'person-asker', companyId: 'company-asker', fullName: 'Mei Tanaka' }],
  companies: [{ companyId: 'company-asker', name: 'Brightwater AI' }],
  unknownFounder: 'A founder no longer here',
  unknownCompany: 'Unknown company',
};

/** No names at all: how the weekly job builds its rows, since the email names nobody. */
const NO_NAMES: DashboardNames = { ...NAMES, founders: [], companies: [] };

function blockerFact(
  overrides: Partial<BlockerFact> & Pick<BlockerFact, 'blockerId'>,
): BlockerFact {
  return {
    companyId: 'company-asker',
    founderId: 'person-asker',
    topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
    headline: `Headline of ${overrides.blockerId}`,
    sharingChoice: 'without_name',
    status: 'open',
    postedAt: daysAgo(3),
    closedAt: null,
    asksSentCount: 0,
    ...overrides,
  };
}

/** A made-up programme with a blocker in every category the dashboard counts. */
const FACTS: DashboardFacts = {
  ...NO_DASHBOARD_FACTS,
  blockers: [
    blockerFact({ blockerId: 'new-shared' }),
    blockerFact({ blockerId: 'new-only-volta', sharingChoice: 'volta_only' }),
    blockerFact({ blockerId: 'answered', postedAt: daysAgo(12) }),
    blockerFact({ blockerId: 'day-29', postedAt: daysAgo(29.99) }),
    blockerFact({ blockerId: 'day-30', postedAt: daysAgo(30) }),
    blockerFact({ blockerId: 'day-75', postedAt: daysAgo(75), sharingChoice: 'volta_only' }),
    blockerFact({ blockerId: 'day-44-answered', postedAt: daysAgo(44) }),
    blockerFact({
      blockerId: 'solved',
      status: 'solved',
      postedAt: daysAgo(80),
      closedAt: daysAgo(20),
    }),
    blockerFact({
      blockerId: 'solved-with-help',
      status: 'solved_with_help',
      postedAt: daysAgo(50),
      closedAt: daysAgo(2),
    }),
    blockerFact({
      blockerId: 'dropped',
      status: 'no_longer_priority',
      postedAt: daysAgo(90),
      closedAt: daysAgo(40),
    }),
  ],
  replies: [
    {
      blockerId: 'answered',
      helperId: 'person-helper',
      sentAt: daysAgo(10),
      helpedAt: null,
      talkMoreAt: null,
    },
  ],
  callOffers: [
    {
      blockerId: 'day-44-answered',
      helperId: 'person-helper',
      sentAt: daysAgo(40),
      bookingTappedAt: null,
      didTalkAnswer: null,
    },
  ],
};

/** Reads the number a line of the email carries: "- Open blockers: 12" gives 12. */
function numberOnLine(textBody: string, label: string): number {
  const line = textBody.split('\n').find((each) => each.startsWith(`- ${label}: `));
  if (line === undefined) throw new Error(`The email has no line "${label}".`);
  return Number(line.slice(`- ${label}: `.length));
}

describe('summariseBlockersForWeeklySummary', () => {
  it('counts every category exactly as the dashboard built from the same facts does (I7)', () => {
    const view = buildStaffDashboardView(FACTS, NAMES, ROWS_READ_AT);
    const tiles = summariseDashboard(view).blockersByCategory;

    const summary = summariseBlockersForWeeklySummary(
      buildStaffBlockerRows(FACTS, NO_NAMES, ROWS_READ_AT),
    );

    expect(summary.standing).toEqual(tiles);
    expect(summary.standing).toEqual({
      all: 10,
      open: 7,
      open_too_long: 3,
      open_without_help: 3,
      closed: 3,
      solved: 1,
      solved_with_help: 1,
      no_longer_priority: 1,
    });
    expect(summary.standing.open).toBe(view.totals.openBlockers);
    expect(summary.standing.open_too_long).toBe(view.totals.openTooLong);
    expect(summary.standing.open_without_help).toBe(view.totals.openWithoutHelp);
    expect(summary.standing.closed).toBe(view.totals.closedBlockers);
    expect(summary.standing.solved_with_help).toBe(view.totals.closedWithFoundersHelp);
  });

  it('puts into the email the numbers the dashboard built from the same facts shows (I7)', () => {
    const view = buildStaffDashboardView(FACTS, NAMES, ROWS_READ_AT);
    const tiles = summariseDashboard(view).blockersByCategory;
    const summary = summariseBlockersForWeeklySummary(
      buildStaffBlockerRows(FACTS, NO_NAMES, ROWS_READ_AT),
    );

    const { textBody } = buildWeeklySummaryEmail({
      asOf: ROWS_READ_AT,
      ...summary,
      lastDays: {
        blockersPosted: 0,
        blockersClosed: { solved: 0, solved_with_help: 0, no_longer_priority: 0 },
        blockersTakenDown: 0,
        repliesSent: 0,
        callOffersSent: 0,
      },
      newTopics: [],
      subtopicsInPile: 0,
      dashboardUrl: 'http://localhost:4330/staff/dashboard',
    });

    expect(numberOnLine(textBody, 'Open blockers')).toBe(view.totals.openBlockers);
    expect(numberOnLine(textBody, 'Open 30 days or more')).toBe(view.totals.openTooLong);
    expect(numberOnLine(textBody, 'Shared, no reply or call offer yet')).toBe(
      view.totals.openWithoutHelp,
    );
    expect(numberOnLine(textBody, 'Closed blockers')).toBe(view.totals.closedBlockers);
    expect(numberOnLine(textBody, 'Closed as Solved')).toBe(tiles.solved);
    expect(numberOnLine(textBody, "Closed as Solved with a founder's help")).toBe(
      view.totals.closedWithFoundersHelp,
    );
    expect(numberOnLine(textBody, 'Closed as No longer a priority')).toBe(tiles.no_longer_priority);
    expect(textBody.match(/, open for \d+ days$/gm)).toHaveLength(view.totals.openTooLong);
  });

  it('lists exactly the blockers of the "Open 30 days or more" category, oldest first', () => {
    const rows = buildStaffBlockerRows(FACTS, NO_NAMES, ROWS_READ_AT);

    const summary = summariseBlockersForWeeklySummary(rows);

    expect(summary.blockersOpenTooLong).toEqual([
      { headline: 'Headline of day-75', topic: FACTS.blockers[5]?.topic, daysOpen: 75 },
      { headline: 'Headline of day-44-answered', topic: FACTS.blockers[6]?.topic, daysOpen: 44 },
      { headline: 'Headline of day-30', topic: FACTS.blockers[4]?.topic, daysOpen: 30 },
    ]);
    expect(summary.blockersOpenTooLong).toHaveLength(
      rows.filter((row) => isInCategory(row, 'open_too_long')).length,
    );
  });

  it('keeps the headline, the topic and the days open of a blocker, and never who posted it', () => {
    const rows = buildStaffBlockerRows(FACTS, NAMES, ROWS_READ_AT);

    const summary = summariseBlockersForWeeklySummary(rows);

    expect(Object.keys(summary.blockersOpenTooLong[0] ?? {}).sort()).toEqual([
      'daysOpen',
      'headline',
      'topic',
    ]);
    expect(JSON.stringify(summary)).not.toContain('Mei Tanaka');
    expect(JSON.stringify(summary)).not.toContain('Brightwater AI');
  });

  it('breaks a tie between two blockers posted at the same instant by their id', () => {
    const summary = summariseBlockersForWeeklySummary([
      staffRow({ blockerId: 'b', headline: 'Second', isOpenTooLong: true, postedAt: daysAgo(40) }),
      staffRow({ blockerId: 'a', headline: 'First', isOpenTooLong: true, postedAt: daysAgo(40) }),
    ]);

    expect(summary.blockersOpenTooLong.map((blocker) => blocker.headline)).toEqual([
      'First',
      'Second',
    ]);
  });

  it('counts with the one rule of the categories, for any rows', () => {
    const rows = [
      staffRow({ isOpenTooLong: true, daysOpen: 31, postedAt: daysAgo(31) }),
      staffRow({ sharingChoice: 'volta_only' }),
      staffRow({ status: 'solved', closedAt: daysAgo(1) }),
    ];

    const summary = summariseBlockersForWeeklySummary(rows);

    expect(summary.standing).toEqual(countByCategory(rows));
    expect(Object.keys(summary.standing).sort()).toEqual([...BLOCKER_CATEGORIES].sort());
    expect(summary.blockersOpenTooLong).toHaveLength(summary.standing.open_too_long);
  });

  it('says nothing needs attention when there is no blocker', () => {
    expect(summariseBlockersForWeeklySummary([])).toEqual({
      blockersOpenTooLong: [],
      standing: countByCategory([]),
    });
  });
});
