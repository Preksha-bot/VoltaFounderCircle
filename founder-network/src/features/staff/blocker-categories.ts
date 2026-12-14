/**
 * The categories the staff dashboard counts blockers by, and shows them by (F14; spec 01 L-1;
 * ASSUMPTIONS I1, I2, I6).
 *
 * The numbers at the top of the dashboard and the "Show" list above its table are two views of
 * the same thing, so the rule of each category is written once, here: a tile's number is
 * `countByCategory(rows)[category]`, and picking the category in "Show" keeps exactly the rows
 * `isInCategory` says yes to. The two can never disagree.
 *
 * A category is one of the tiles that count BLOCKERS. The tiles that count replies, call offers
 * or answers are not categories: a blocker is not one of what they count.
 *
 * Pure, with a type-only import: `dashboard-view.ts` and `dashboard-numbers.ts` use it on the
 * server, and the table's search, a Client Component, uses it in the browser.
 */

import type { StaffBlockerRow } from './types';

/**
 * Every category, in the order the tiles stand on the page, after "all". The words are the
 * values of the "Show" list.
 */
export const BLOCKER_CATEGORIES = [
  'all',
  'open',
  'open_too_long',
  'open_without_help',
  'closed',
  'solved',
  'solved_with_help',
  'no_longer_priority',
] as const;

/** One category of blockers: every blocker, or what one tile of the dashboard counts. */
export type BlockerCategory = (typeof BLOCKER_CATEGORIES)[number];

/** How many blockers each category holds. */
export type BlockerCategoryCounts = Readonly<Record<BlockerCategory, number>>;

/** What of a row the categories read. A whole `StaffBlockerRow` is one. */
export type CategorisedBlocker = Pick<
  StaffBlockerRow,
  'status' | 'sharingChoice' | 'isOpenTooLong' | 'help'
>;

/** True when `value` names a category: the check on what the "Show" list hands back. */
export function isBlockerCategory(value: string): value is BlockerCategory {
  return BLOCKER_CATEGORIES.some((category) => category === value);
}

/** True when the blocker is shared with founders, with or without a name: not kept with Volta. */
export function isSharedWithFounders(row: Pick<StaffBlockerRow, 'sharingChoice'>): boolean {
  return row.sharingChoice !== 'volta_only';
}

/**
 * Says whether a blocker belongs to a category. The rule of every tile that counts blockers:
 * - `all`: every blocker of the programme.
 * - `open`: not closed yet.
 * - `open_too_long`: open for 30 days or more (I2; `StaffBlockerRow.isOpenTooLong`).
 * - `open_without_help`: open, shared with founders, and with no reply and no call offer yet. An
 *   Only Volta blocker is never one: no founder was asked about it.
 * - `closed`: closed, however it ended.
 * - `solved`, `solved_with_help`, `no_longer_priority`: closed with that final status.
 */
export function isInCategory(row: CategorisedBlocker, category: BlockerCategory): boolean {
  switch (category) {
    case 'all':
      return true;
    case 'open':
      return row.status === 'open';
    case 'open_too_long':
      return row.status === 'open' && row.isOpenTooLong;
    case 'open_without_help':
      return row.status === 'open' && isSharedWithFounders(row) && row.help.length === 0;
    case 'closed':
      return row.status !== 'open';
    case 'solved':
    case 'solved_with_help':
    case 'no_longer_priority':
      return row.status === category;
  }
}

/**
 * Counts the blockers of every category: the numbers of the dashboard's tiles, and the numbers
 * beside the choices of the "Show" list. A blocker is counted in each category it belongs to.
 */
export function countByCategory(rows: readonly CategorisedBlocker[]): BlockerCategoryCounts {
  const counts: Record<BlockerCategory, number> = {
    all: 0,
    open: 0,
    open_too_long: 0,
    open_without_help: 0,
    closed: 0,
    solved: 0,
    solved_with_help: 0,
    no_longer_priority: 0,
  };
  for (const row of rows) {
    for (const category of BLOCKER_CATEGORIES) {
      if (isInCategory(row, category)) counts[category] += 1;
    }
  }
  return counts;
}
