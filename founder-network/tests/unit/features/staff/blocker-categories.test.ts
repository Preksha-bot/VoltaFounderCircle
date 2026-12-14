/**
 * The categories the staff dashboard counts blockers by and shows them by (F14; ASSUMPTIONS I1,
 * I2, I6): what belongs to each, and that a category's number is the number of rows it shows.
 * Made-up rows only.
 */

import { describe, expect, it } from 'vitest';

import { daysAgo, SAM, staffRow } from '../../../integration/staff/staff-rows';

import {
  BLOCKER_CATEGORIES,
  countByCategory,
  isBlockerCategory,
  isInCategory,
  isSharedWithFounders,
  type BlockerCategory,
} from '@/features/staff/blocker-categories';
import type { StaffBlockerRow, StaffHelpFact } from '@/features/staff/types';

const A_REPLY: StaffHelpFact = {
  kind: 'reply',
  helper: SAM,
  sentAt: daysAgo(1),
  helpedAt: null,
  talkMoreAt: null,
};

const A_CALL_OFFER: StaffHelpFact = {
  kind: 'call_offer',
  helper: SAM,
  sentAt: daysAgo(1),
  bookingTappedAt: null,
  didTalkAnswer: null,
};

const OPEN_SHARED_NO_HELP = staffRow({ blockerId: 'open-shared-no-help' });
const OPEN_SHARED_WITH_REPLY = staffRow({ blockerId: 'open-shared-reply', help: [A_REPLY] });
const OPEN_SHARED_WITH_CALL_OFFER = staffRow({
  blockerId: 'open-shared-call-offer',
  sharingChoice: 'with_name',
  help: [A_CALL_OFFER],
});
const OPEN_ONLY_VOLTA = staffRow({ blockerId: 'open-only-volta', sharingChoice: 'volta_only' });
const OPEN_TOO_LONG = staffRow({
  blockerId: 'open-too-long',
  postedAt: daysAgo(31),
  daysOpen: 31,
  isOpenTooLong: true,
});
const SOLVED = staffRow({ blockerId: 'solved', status: 'solved', closedAt: daysAgo(2) });
const SOLVED_WITH_HELP = staffRow({
  blockerId: 'solved-with-help',
  status: 'solved_with_help',
  closedAt: daysAgo(2),
  help: [A_REPLY],
});
const NO_LONGER_PRIORITY = staffRow({
  blockerId: 'no-longer-priority',
  status: 'no_longer_priority',
  closedAt: daysAgo(2),
});

const ROWS: readonly StaffBlockerRow[] = [
  OPEN_SHARED_NO_HELP,
  OPEN_SHARED_WITH_REPLY,
  OPEN_SHARED_WITH_CALL_OFFER,
  OPEN_ONLY_VOLTA,
  OPEN_TOO_LONG,
  SOLVED,
  SOLVED_WITH_HELP,
  NO_LONGER_PRIORITY,
];

/** The ids of the rows a category shows, in the order of `ROWS`. */
function idsIn(category: BlockerCategory): string[] {
  return ROWS.filter((row) => isInCategory(row, category)).map((row) => row.blockerId);
}

describe('the categories of blockers (I6)', () => {
  it('are "all", then one per tile that counts blockers, in the tiles’ order', () => {
    expect(BLOCKER_CATEGORIES).toEqual([
      'all',
      'open',
      'open_too_long',
      'open_without_help',
      'closed',
      'solved',
      'solved_with_help',
      'no_longer_priority',
    ]);
  });

  it('shows every blocker under "all"', () => {
    expect(idsIn('all')).toEqual(ROWS.map((row) => row.blockerId));
  });

  it('shows only blockers that are not closed under "open"', () => {
    expect(idsIn('open')).toEqual([
      'open-shared-no-help',
      'open-shared-reply',
      'open-shared-call-offer',
      'open-only-volta',
      'open-too-long',
    ]);
  });

  it('shows only blockers open 30 days or more', () => {
    expect(idsIn('open_too_long')).toEqual(['open-too-long']);
  });

  it('never counts a closed blocker as open 30 days or more, however long it was open', () => {
    const closedAfterLong = staffRow({
      status: 'solved',
      closedAt: daysAgo(1),
      daysOpen: 45,
      isOpenTooLong: true,
    });

    expect(isInCategory(closedAfterLong, 'open_too_long')).toBe(false);
  });

  it('shows only open, shared blockers with no reply and no call offer yet', () => {
    expect(idsIn('open_without_help')).toEqual(['open-shared-no-help', 'open-too-long']);
  });

  it('leaves an Only Volta blocker out of "shared, no reply or call offer yet"', () => {
    expect(isSharedWithFounders(OPEN_ONLY_VOLTA)).toBe(false);
    expect(isInCategory(OPEN_ONLY_VOLTA, 'open_without_help')).toBe(false);
  });

  it('leaves a blocker with a reply or a call offer out of "shared, no reply or call offer yet"', () => {
    expect(isInCategory(OPEN_SHARED_WITH_REPLY, 'open_without_help')).toBe(false);
    expect(isInCategory(OPEN_SHARED_WITH_CALL_OFFER, 'open_without_help')).toBe(false);
  });

  it('shows every closed blocker under "closed", however it ended', () => {
    expect(idsIn('closed')).toEqual(['solved', 'solved-with-help', 'no-longer-priority']);
  });

  it('shows closed blockers by how they ended', () => {
    expect(idsIn('solved')).toEqual(['solved']);
    expect(idsIn('solved_with_help')).toEqual(['solved-with-help']);
    expect(idsIn('no_longer_priority')).toEqual(['no-longer-priority']);
  });

  it('puts every blocker in exactly one of "open" and "closed"', () => {
    for (const row of ROWS) {
      expect(isInCategory(row, 'open')).not.toBe(isInCategory(row, 'closed'));
    }
  });
});

describe('countByCategory (I6)', () => {
  it('counts nothing when there is no blocker', () => {
    expect(countByCategory([])).toEqual({
      all: 0,
      open: 0,
      open_too_long: 0,
      open_without_help: 0,
      closed: 0,
      solved: 0,
      solved_with_help: 0,
      no_longer_priority: 0,
    });
  });

  it('counts the blockers of every category', () => {
    expect(countByCategory(ROWS)).toEqual({
      all: 8,
      open: 5,
      open_too_long: 1,
      open_without_help: 2,
      closed: 3,
      solved: 1,
      solved_with_help: 1,
      no_longer_priority: 1,
    });
  });

  it('gives each category the number of rows that category shows', () => {
    const counts = countByCategory(ROWS);

    for (const category of BLOCKER_CATEGORIES) {
      expect(counts[category]).toBe(idsIn(category).length);
    }
  });
});

describe('isBlockerCategory', () => {
  it('accepts every category and nothing else', () => {
    for (const category of BLOCKER_CATEGORIES) {
      expect(isBlockerCategory(category)).toBe(true);
    }
    expect(isBlockerCategory('')).toBe(false);
    expect(isBlockerCategory('replies_sent')).toBe(false);
  });
});
