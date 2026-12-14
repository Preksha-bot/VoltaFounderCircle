/**
 * Putting the dashboard together from plain facts and names (F14; spec 01 L-1; ASSUMPTIONS I1,
 * I2, I6). Made-up data only.
 */

import { describe, expect, it } from 'vitest';

import { daysAgo, ROWS_READ_AT } from '../../../integration/staff/staff-rows';

import { countByCategory } from '@/features/staff/blocker-categories';
import {
  buildStaffDashboardView,
  companyIdsToName,
  NO_DASHBOARD_FACTS,
  personIdsToName,
  type BlockerFact,
  type DashboardFacts,
  type DashboardNames,
} from '@/features/staff/dashboard-view';

const ASKER_ID = 'person-asker';
const HELPER_ID = 'person-helper';
const GONE_ID = 'person-gone';
const ASKER_COMPANY_ID = 'company-asker';
const HELPER_COMPANY_ID = 'company-helper';

const NAMES: DashboardNames = {
  founders: [
    { personId: ASKER_ID, companyId: ASKER_COMPANY_ID, fullName: 'Mei Tanaka' },
    { personId: HELPER_ID, companyId: HELPER_COMPANY_ID, fullName: 'Sam Oduya' },
  ],
  companies: [
    { companyId: ASKER_COMPANY_ID, name: 'Brightwater AI' },
    { companyId: HELPER_COMPANY_ID, name: 'Tidewrack Labs' },
  ],
  unknownFounder: 'A founder no longer here',
  unknownCompany: 'Unknown company',
};

function blockerFact(overrides: Partial<BlockerFact> = {}): BlockerFact {
  return {
    blockerId: 'blocker-1',
    companyId: ASKER_COMPANY_ID,
    founderId: ASKER_ID,
    topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
    headline: 'Enterprise buyer has gone quiet',
    sharingChoice: 'without_name',
    status: 'open',
    postedAt: daysAgo(12),
    closedAt: null,
    asksSentCount: 2,
    ...overrides,
  };
}

function facts(overrides: Partial<DashboardFacts>): DashboardFacts {
  return { ...NO_DASHBOARD_FACTS, ...overrides };
}

describe('buildStaffDashboardView', () => {
  it('builds an empty dashboard from no facts', () => {
    const view = buildStaffDashboardView(NO_DASHBOARD_FACTS, NAMES, ROWS_READ_AT);

    expect(view.asOf).toEqual(ROWS_READ_AT);
    expect(view.blockers).toEqual([]);
    expect(view.totals.openBlockers).toBe(0);
  });

  it('counts days open to now for an open blocker and to the close for a closed one', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [
          blockerFact({ blockerId: 'open', postedAt: daysAgo(12.9) }),
          blockerFact({
            blockerId: 'closed',
            status: 'solved',
            postedAt: daysAgo(50),
            closedAt: daysAgo(43),
          }),
        ],
      }),
      NAMES,
      ROWS_READ_AT,
    );

    expect(view.blockers.map((row) => [row.blockerId, row.daysOpen])).toEqual([
      ['open', 12],
      ['closed', 7],
    ]);
  });

  it('marks a blocker as open too long from 30 days, and never a closed one', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [
          blockerFact({ blockerId: 'day-29', postedAt: daysAgo(29.99) }),
          blockerFact({ blockerId: 'day-30', postedAt: daysAgo(30) }),
          blockerFact({
            blockerId: 'closed-late',
            status: 'no_longer_priority',
            postedAt: daysAgo(90),
            closedAt: daysAgo(10),
          }),
        ],
      }),
      NAMES,
      ROWS_READ_AT,
    );

    expect(view.blockers.map((row) => row.isOpenTooLong)).toEqual([false, true, false]);
    expect(view.totals.openTooLong).toBe(1);
  });

  it('names the asker with the company of the blocker, and a helper with their own company', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [blockerFact()],
        replies: [
          {
            blockerId: 'blocker-1',
            helperId: HELPER_ID,
            sentAt: daysAgo(10),
            helpedAt: null,
            talkMoreAt: daysAgo(9),
          },
        ],
      }),
      NAMES,
      ROWS_READ_AT,
    );

    expect(view.blockers[0]?.asker).toEqual({
      personId: ASKER_ID,
      fullName: 'Mei Tanaka',
      companyName: 'Brightwater AI',
    });
    expect(view.blockers[0]?.help).toEqual([
      {
        kind: 'reply',
        helper: { personId: HELPER_ID, fullName: 'Sam Oduya', companyName: 'Tidewrack Labs' },
        sentAt: daysAgo(10),
        helpedAt: null,
        talkMoreAt: daysAgo(9),
      },
    ]);
  });

  it('writes the fallback for a founder or a company the Founder OS no longer knows', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [blockerFact({ founderId: GONE_ID, companyId: 'company-gone' })],
        outcomes: [],
        callOffers: [
          {
            blockerId: 'blocker-1',
            helperId: GONE_ID,
            sentAt: daysAgo(3),
            bookingTappedAt: null,
            didTalkAnswer: null,
          },
        ],
      }),
      NAMES,
      ROWS_READ_AT,
    );

    expect(view.blockers[0]?.asker).toEqual({
      personId: GONE_ID,
      fullName: 'A founder no longer here',
      companyName: 'Unknown company',
    });
    expect(view.blockers[0]?.help[0]?.helper.companyName).toBe('Unknown company');
  });

  it('lists help oldest first across replies and call offers, and takes the first as "how long it took"', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [blockerFact()],
        replies: [
          {
            blockerId: 'blocker-1',
            helperId: HELPER_ID,
            sentAt: daysAgo(4),
            helpedAt: null,
            talkMoreAt: null,
          },
        ],
        callOffers: [
          {
            blockerId: 'blocker-1',
            helperId: HELPER_ID,
            sentAt: daysAgo(8),
            bookingTappedAt: daysAgo(7),
            didTalkAnswer: 'not_yet',
          },
        ],
      }),
      NAMES,
      ROWS_READ_AT,
    );

    expect(view.blockers[0]?.help.map((help) => help.kind)).toEqual(['call_offer', 'reply']);
    expect(view.blockers[0]?.firstHelpAt).toEqual(daysAgo(8));
  });

  it('gives a closed blocker its outcome, with the name of who was said to have helped', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [blockerFact({ status: 'solved_with_help', closedAt: daysAgo(1) })],
        outcomes: [
          {
            blockerId: 'blocker-1',
            finalStatus: 'solved_with_help',
            closedAt: daysAgo(1),
            helpedByPersonId: HELPER_ID,
            whatHelped: 'A one-page summary for procurement.',
            isWhatHelpedShared: false,
            closedBy: 'founder',
          },
        ],
      }),
      NAMES,
      ROWS_READ_AT,
    );

    expect(view.blockers[0]?.outcome).toEqual({
      finalStatus: 'solved_with_help',
      closedAt: daysAgo(1),
      helpedByName: 'Sam Oduya',
      whatHelped: 'A one-page summary for procurement.',
      isWhatHelpedShared: false,
      closedBy: 'founder',
    });
    expect(view.totals.closedWithFoundersHelp).toBe(1);
  });

  it('counts "open without help" over shared blockers only: Only Volta ones cannot get help', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [
          blockerFact({ blockerId: 'shared-no-help', sharingChoice: 'with_name' }),
          blockerFact({ blockerId: 'only-volta', sharingChoice: 'volta_only' }),
          blockerFact({ blockerId: 'shared-with-help' }),
        ],
        replies: [
          {
            blockerId: 'shared-with-help',
            helperId: HELPER_ID,
            sentAt: daysAgo(2),
            helpedAt: null,
            talkMoreAt: null,
          },
        ],
        sharedAnswerCount: 4,
      }),
      NAMES,
      ROWS_READ_AT,
    );

    expect(view.totals).toEqual({
      openBlockers: 3,
      openSharedBlockers: 2,
      openTooLong: 0,
      openWithoutHelp: 1,
      closedBlockers: 0,
      closedWithFoundersHelp: 0,
      repliesSent: 1,
      callOffersSent: 0,
      sharedAnswers: 4,
    });
  });
});

describe('the totals and the categories of the "Show" list (I6)', () => {
  it('gives each total of blockers the number its category holds', () => {
    const view = buildStaffDashboardView(
      facts({
        blockers: [
          blockerFact({ blockerId: 'open-no-help', sharingChoice: 'with_name' }),
          blockerFact({ blockerId: 'open-only-volta', sharingChoice: 'volta_only' }),
          blockerFact({ blockerId: 'open-too-long', postedAt: daysAgo(40) }),
          blockerFact({ blockerId: 'solved', status: 'solved', closedAt: daysAgo(1) }),
          blockerFact({
            blockerId: 'solved-with-help',
            status: 'solved_with_help',
            closedAt: daysAgo(1),
          }),
          blockerFact({
            blockerId: 'no-longer-priority',
            status: 'no_longer_priority',
            closedAt: daysAgo(1),
          }),
        ],
        replies: [
          {
            blockerId: 'open-too-long',
            helperId: HELPER_ID,
            sentAt: daysAgo(2),
            helpedAt: null,
            talkMoreAt: null,
          },
        ],
      }),
      NAMES,
      ROWS_READ_AT,
    );
    const byCategory = countByCategory(view.blockers);

    expect(view.totals.openBlockers).toBe(byCategory.open);
    expect(view.totals.openTooLong).toBe(byCategory.open_too_long);
    expect(view.totals.openWithoutHelp).toBe(byCategory.open_without_help);
    expect(view.totals.closedBlockers).toBe(byCategory.closed);
    expect(view.totals.closedWithFoundersHelp).toBe(byCategory.solved_with_help);
    expect(byCategory).toEqual({
      all: 6,
      open: 3,
      open_too_long: 1,
      open_without_help: 1,
      closed: 3,
      solved: 1,
      solved_with_help: 1,
      no_longer_priority: 1,
    });
  });
});

describe('the names the dashboard asks for', () => {
  const someFacts = facts({
    blockers: [blockerFact()],
    replies: [
      {
        blockerId: 'blocker-1',
        helperId: HELPER_ID,
        sentAt: daysAgo(2),
        helpedAt: null,
        talkMoreAt: null,
      },
    ],
    outcomes: [
      {
        blockerId: 'blocker-1',
        finalStatus: 'solved_with_help',
        closedAt: daysAgo(1),
        helpedByPersonId: GONE_ID,
        whatHelped: null,
        isWhatHelpedShared: false,
        closedBy: 'founder',
      },
    ],
  });

  it('asks for every person once: askers, helpers and whoever was named as helping', () => {
    expect(personIdsToName(someFacts).sort()).toEqual([ASKER_ID, GONE_ID, HELPER_ID].sort());
  });

  it('asks for the company of each blocker and of each named founder', () => {
    expect(companyIdsToName(someFacts, NAMES.founders).sort()).toEqual(
      [ASKER_COMPANY_ID, HELPER_COMPANY_ID].sort(),
    );
  });
});
