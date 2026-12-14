/**
 * Made-up dashboard rows for the unit tests of the staff feature's pure files and of its
 * dashboard component (`src/features/staff/**\/*.test.ts`). No database is involved: the rows
 * are written by hand, as the dashboard service would return them.
 *
 * It sits here, beside the staff feature's other test helpers, and not in the feature folder: it
 * is not part of the app. Made-up data only (privacy rule 8: no real founder or company).
 */

import type { FounderIdentity } from '@/features/help';
import type { StaffBlockerRow, StaffDashboardView, StaffTotals } from '@/features/staff';
import { addDays } from '@/lib/clock';

/** The instant the made-up rows are read at. */
export const ROWS_READ_AT = new Date('2026-11-20T15:00:00.000Z');

/** A made-up founder: the one who asks, unless a row says otherwise. */
export const MEI: FounderIdentity = {
  personId: '11111111-1111-4111-8111-111111111111',
  fullName: 'Mei Tanaka',
  companyName: 'Brightwater AI',
};

/** A second made-up founder, of another company. */
export const SAM: FounderIdentity = {
  personId: '22222222-2222-4222-8222-222222222222',
  fullName: 'Sam Oduya',
  companyName: 'Tidewrack Labs',
};

/** A third made-up founder, of a third company. */
export const PRIYA: FounderIdentity = {
  personId: '33333333-3333-4333-8333-333333333333',
  fullName: 'Priya Raman',
  companyName: 'Kelpline Systems',
};

/** Returns the instant `days` days before `ROWS_READ_AT`. */
export function daysAgo(days: number): Date {
  return addDays(ROWS_READ_AT, -days);
}

let rowsMade = 0;

/** A made-up open, shared blocker with no help, posted 3 days ago; `overrides` change any of it. */
export function staffRow(overrides: Partial<StaffBlockerRow> = {}): StaffBlockerRow {
  rowsMade += 1;
  return {
    blockerId: `blocker-${rowsMade}`,
    asker: MEI,
    topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
    headline: 'Enterprise buyer has gone quiet',
    sharingChoice: 'without_name',
    status: 'open',
    postedAt: daysAgo(3),
    closedAt: null,
    daysOpen: 3,
    isOpenTooLong: false,
    asksSentCount: 0,
    help: [],
    firstHelpAt: null,
    outcome: null,
    ...overrides,
  };
}

const NO_TOTALS: StaffTotals = {
  openBlockers: 0,
  openSharedBlockers: 0,
  openTooLong: 0,
  openWithoutHelp: 0,
  closedBlockers: 0,
  closedWithFoundersHelp: 0,
  repliesSent: 0,
  callOffersSent: 0,
  sharedAnswers: 0,
};

/** A made-up dashboard holding the given rows. Its totals are zero: the tests here do not read them. */
export function staffView(blockers: readonly StaffBlockerRow[]): StaffDashboardView {
  return { asOf: ROWS_READ_AT, totals: NO_TOTALS, blockers, addedTopics: [] };
}
