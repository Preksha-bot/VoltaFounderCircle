/**
 * The numbers the dashboard shows beside the contract's totals, worked out from the rows of the
 * same view (F14; spec 01 L-1: "who got help ... and how long it took"; spec 01 R5: "watch time
 * to first reply"; ASSUMPTIONS I1).
 *
 * Pure: the `StaffDashboardView` in, numbers out, with no database and no clock. Nothing is read
 * again for them, so a number here can never disagree with the table under it.
 *
 * Not in the drafts: which numbers stand at the top of the page. The drafts say what Volta must
 * be able to read (spec 01 L-1) and draw no dashboard. Taken here: how closed blockers ended, how
 * many blockers got a reply or a call offer, the answers to "Did you talk?", and two medians for
 * "how long it took".
 *
 * I6: every number of BLOCKERS a tile shows is its category's count (`./blocker-categories.ts`),
 * the same count the "Show" list above the table puts beside that category.
 */

import type { DidTalkAnswer } from '@/features/help';

import {
  countByCategory,
  isInCategory,
  isSharedWithFounders,
  type BlockerCategoryCounts,
} from './blocker-categories';
import { wholeDaysBetween } from './days';
import type { StaffBlockerRow, StaffDashboardView } from './types';

/** The dashboard's numbers that are not part of `StaffTotals`. */
export interface DashboardNumbers {
  /** Open blockers kept with Only Volta. */
  readonly openOnlyVolta: number;
  /**
   * How many blockers each category holds (I6): the number of every tile that counts blockers,
   * open ones, closed ones and closed ones by how they ended.
   */
  readonly blockersByCategory: BlockerCategoryCounts;
  /** Blockers, open or closed, with at least one reply. */
  readonly blockersWithReplies: number;
  /** Blockers, open or closed, with at least one call offer. */
  readonly blockersWithCallOffers: number;
  /** How askers answered "Did you and … talk?", by answer. An offer with no answer is not counted. */
  readonly didTalkAnswers: Readonly<Record<DidTalkAnswer, number>>;
  /**
   * The median of whole days from the post to the first reply or call offer, over every blocker
   * that got one. Null when none did.
   */
  readonly medianDaysToFirstHelp: number | null;
  /** The median of whole days from the post to the close, over every closed blocker. Null when none. */
  readonly medianDaysToClose: number | null;
}

/**
 * Returns the median of a list of numbers: the middle one, or the mean of the two middle ones.
 *
 * @returns null for an empty list.
 */
export function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  const lower = sorted[middle - 1];
  if (upper === undefined) return null;
  return sorted.length % 2 === 1 || lower === undefined ? upper : (lower + upper) / 2;
}

function hasHelpOfKind(row: StaffBlockerRow, kind: 'reply' | 'call_offer'): boolean {
  return row.help.some((help) => help.kind === kind);
}

function countDidTalkAnswers(rows: readonly StaffBlockerRow[]): Record<DidTalkAnswer, number> {
  const counts: Record<DidTalkAnswer, number> = {
    yes_it_helped: 0,
    yes: 0,
    not_yet: 0,
    did_not_happen: 0,
  };
  for (const row of rows) {
    for (const help of row.help) {
      if (help.kind === 'call_offer' && help.didTalkAnswer !== null) {
        counts[help.didTalkAnswer] += 1;
      }
    }
  }
  return counts;
}

/**
 * Returns whole days from a blocker's post to its first reply or call offer, or null when it has
 * none: "how long it took" for one blocker (spec 01 L-1).
 */
export function daysToFirstHelp(row: StaffBlockerRow): number | null {
  return row.firstHelpAt === null ? null : wholeDaysBetween(row.postedAt, row.firstHelpAt);
}

/**
 * Works out the dashboard's extra numbers from its rows (I1; spec 01 L-1).
 *
 * Every blocker of the view counts, open or closed, shared or Only Volta, unless a field of
 * `DashboardNumbers` says otherwise.
 */
export function summariseDashboard(view: StaffDashboardView): DashboardNumbers {
  const rows = view.blockers;
  const closed = rows.filter((row) => isInCategory(row, 'closed'));
  const daysToFirstHelpPerBlocker = rows
    .map(daysToFirstHelp)
    .filter((days): days is number => days !== null);
  return {
    openOnlyVolta: rows.filter((row) => isInCategory(row, 'open') && !isSharedWithFounders(row))
      .length,
    blockersByCategory: countByCategory(rows),
    blockersWithReplies: rows.filter((row) => hasHelpOfKind(row, 'reply')).length,
    blockersWithCallOffers: rows.filter((row) => hasHelpOfKind(row, 'call_offer')).length,
    didTalkAnswers: countDidTalkAnswers(rows),
    medianDaysToFirstHelp: medianOf(daysToFirstHelpPerBlocker),
    medianDaysToClose: medianOf(closed.map((row) => row.daysOpen)),
  };
}
