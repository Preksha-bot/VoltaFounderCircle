/**
 * What the weekly summary for Volta says about blockers as they stand now, worked out from the
 * dashboard's own rows (F14; ASSUMPTIONS I7, I6, I2).
 *
 * Pure: the rows of `buildStaffBlockerRows` in, the email's facts out. The numbers are
 * `countByCategory(rows)`, the one rule the dashboard's tiles and its "Show" list count by
 * (`./blocker-categories.ts`), and the list of blockers that need attention is exactly the rows
 * of the "Open 30 days or more" category. So the email can never disagree with the dashboard
 * read at the same moment, and no rule is written a second time here.
 *
 * Of a row it keeps the headline, the topic and the days open. Never who posted it (CONTRACTS,
 * position 20).
 */

import { countByCategory, isInCategory, type BlockerCategoryCounts } from './blocker-categories';
import type { StaffEmailBlocker } from './staff-email';
import type { StaffBlockerRow } from './types';

/** What the weekly summary says about blockers as they stand now. */
export interface WeeklySummaryBlockers {
  /** Every blocker open 30 days or more, oldest first (the id breaks a tie). */
  readonly blockersOpenTooLong: readonly StaffEmailBlocker[];
  /** How many blockers each of the dashboard's categories holds. */
  readonly standing: BlockerCategoryCounts;
}

function oldestFirst(first: StaffBlockerRow, second: StaffBlockerRow): number {
  return (
    first.postedAt.getTime() - second.postedAt.getTime() ||
    first.blockerId.localeCompare(second.blockerId)
  );
}

/**
 * Works out the weekly summary's blocker facts from the dashboard's rows (I7).
 *
 * @param rows every blocker of the programme, as `buildStaffBlockerRows` gives them.
 * @returns the blockers of the "Open 30 days or more" category, oldest first, and the count of
 *   every category. `blockersOpenTooLong.length` always equals `standing.open_too_long`.
 */
export function summariseBlockersForWeeklySummary(
  rows: readonly StaffBlockerRow[],
): WeeklySummaryBlockers {
  return {
    blockersOpenTooLong: rows
      .filter((row) => isInCategory(row, 'open_too_long'))
      .sort(oldestFirst)
      .map((row) => ({ headline: row.headline, topic: row.topic, daysOpen: row.daysOpen })),
    standing: countByCategory(rows),
  };
}
