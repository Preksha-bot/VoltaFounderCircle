/**
 * The search above the staff dashboard's table of blockers (F14; ASSUMPTIONS I6): what a typed
 * word finds, how the category and the words combine, and the order of what is shown. The word
 * rules themselves are tested in `src/lib/word-search.test.ts`. Made-up rows only.
 */

import { describe, expect, it } from 'vitest';

import { daysAgo, MEI, PRIYA, SAM, staffRow } from '../../../integration/staff/staff-rows';

import {
  BLOCKER_CATEGORIES,
  countByCategory,
  type BlockerCategory,
} from '@/features/staff/blocker-categories';
import {
  buildBlockerSearchIndex,
  filterBlockers,
  isBlockerSearchNarrowed,
} from '@/features/staff/blocker-search';
import type { StaffBlockerRow } from '@/features/staff/types';

const BUYER_QUIET = staffRow({
  blockerId: 'buyer-quiet',
  headline: 'Enterprise buyer has gone quiet',
  asker: MEI,
  topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
});
const HIRING_ENGINEER = staffRow({
  blockerId: 'hiring-engineer',
  headline: 'Cannot hire a senior engineer',
  asker: SAM,
  topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
  postedAt: daysAgo(35),
  daysOpen: 35,
  isOpenTooLong: true,
});
const PRICING_SOLVED = staffRow({
  blockerId: 'pricing-solved',
  headline: 'Unsure what to charge the first pilot',
  asker: PRIYA,
  topic: { id: 'pricing', broadName: 'Sales', specificName: 'Pricing' },
  status: 'solved',
  closedAt: daysAgo(4),
});
const GRANT_CLOSED = staffRow({
  blockerId: 'grant-closed',
  headline: 'Grant deadline in two weeks',
  asker: MEI,
  topic: { id: 'grants', broadName: 'Funding', specificName: 'Grants' },
  sharingChoice: 'volta_only',
  status: 'no_longer_priority',
  closedAt: daysAgo(9),
});

/** In the order the dashboard lists them: open ones first, then newest first. */
const ROWS: readonly StaffBlockerRow[] = [
  BUYER_QUIET,
  HIRING_ENGINEER,
  PRICING_SOLVED,
  GRANT_CLOSED,
];

const INDEX = buildBlockerSearchIndex(ROWS);

/** The ids of the rows the search shows, in the order shown. */
function shown(category: BlockerCategory, typed: string): string[] {
  return filterBlockers(INDEX, category, typed).map((row) => row.blockerId);
}

describe('the search above the table of blockers (I6)', () => {
  it('shows every blocker, in the table’s own order, with "all" picked and nothing typed', () => {
    expect(shown('all', '')).toEqual([
      'buyer-quiet',
      'hiring-engineer',
      'pricing-solved',
      'grant-closed',
    ]);
  });

  it('shows only the blockers of the picked category', () => {
    expect(shown('open', '')).toEqual(['buyer-quiet', 'hiring-engineer']);
    expect(shown('open_too_long', '')).toEqual(['hiring-engineer']);
    expect(shown('closed', '')).toEqual(['pricing-solved', 'grant-closed']);
    expect(shown('solved', '')).toEqual(['pricing-solved']);
    expect(shown('no_longer_priority', '')).toEqual(['grant-closed']);
  });

  it('shows as many blockers under each category as the category’s number says', () => {
    const counts = countByCategory(ROWS);

    for (const category of BLOCKER_CATEGORIES) {
      expect(shown(category, '')).toHaveLength(counts[category]);
    }
  });

  it('matches a word of the headline', () => {
    expect(shown('all', 'deadline')).toEqual(['grant-closed']);
  });

  it('matches a founder’s name', () => {
    expect(shown('all', 'priya')).toEqual(['pricing-solved']);
    expect(shown('all', 'Tanaka')).toEqual(['buyer-quiet', 'grant-closed']);
  });

  it('matches the founder’s company', () => {
    expect(shown('all', 'tidewrack')).toEqual(['hiring-engineer']);
  });

  it('matches the topic and the subtopic', () => {
    expect(shown('all', 'sales')).toEqual(['buyer-quiet', 'pricing-solved']);
    expect(shown('all', 'grants')).toEqual(['grant-closed']);
  });

  it('matches related forms of a word, whatever the capitals', () => {
    expect(shown('all', 'HIRED')).toEqual(['hiring-engineer']);
    expect(shown('all', 'prices')).toEqual(['pricing-solved']);
  });

  it('shows a blocker that holds any one of the typed words, the fullest matches first', () => {
    expect(shown('all', 'grant tanaka')).toEqual(['grant-closed', 'buyer-quiet']);
  });

  it('leaves joining words out of what is typed', () => {
    expect(shown('all', 'how to hire')).toEqual(['hiring-engineer']);
  });

  it('combines the category with the words', () => {
    expect(shown('open', 'tanaka')).toEqual(['buyer-quiet']);
    expect(shown('closed', 'tanaka')).toEqual(['grant-closed']);
    expect(shown('closed', 'sales')).toEqual(['pricing-solved']);
  });

  it('shows nothing when no blocker of the category holds a typed word', () => {
    expect(shown('open_too_long', 'grant')).toEqual([]);
    expect(shown('all', 'zebra')).toEqual([]);
  });

  it('does not search who helped or how the blocker ended', () => {
    const helpedBySam = staffRow({
      blockerId: 'helped-by-sam',
      asker: MEI,
      status: 'solved_with_help',
      closedAt: daysAgo(1),
      help: [{ kind: 'reply', helper: SAM, sentAt: daysAgo(2), helpedAt: null, talkMoreAt: null }],
      outcome: {
        finalStatus: 'solved_with_help',
        closedAt: daysAgo(1),
        helpedByName: SAM.fullName,
        whatHelped: 'A zebra crossing of the two calendars.',
        isWhatHelpedShared: false,
        closedBy: 'founder',
      },
    });
    const index = buildBlockerSearchIndex([helpedBySam]);

    expect(filterBlockers(index, 'all', 'oduya')).toEqual([]);
    expect(filterBlockers(index, 'all', 'zebra')).toEqual([]);
  });
});

describe('isBlockerSearchNarrowed (I6)', () => {
  it('is false with "all" picked and nothing typed', () => {
    expect(isBlockerSearchNarrowed('all', '')).toBe(false);
  });

  it('is false when only spaces or punctuation were typed', () => {
    expect(isBlockerSearchNarrowed('all', '  ')).toBe(false);
    expect(isBlockerSearchNarrowed('all', '?!')).toBe(false);
  });

  it('is true once a category is picked or a word is typed', () => {
    expect(isBlockerSearchNarrowed('open', '')).toBe(true);
    expect(isBlockerSearchNarrowed('all', 'grant')).toBe(true);
  });
});
