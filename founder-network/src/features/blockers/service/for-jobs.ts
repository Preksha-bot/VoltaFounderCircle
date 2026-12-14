/**
 * What the jobs ask of the blockers feature: the two reads of the weekly digest, and the daily
 * clean-up of closed blockers (F8, F11; spec 01 E-2; spec 04 M12, C9, C22; ASSUMPTIONS B19,
 * G15).
 *
 * Nobody is signed in here. Every function takes a plain `AppContext` and works as the service
 * (`asService`), and is called only by the digest feature or the job runner.
 */

import 'server-only';

import { asService } from '@/app-context/database';
import type { AppContext } from '@/app-context/types';
import { atlanticMonthOf } from '@/features/matching';

import {
  deleteExpiredBlockerRows,
  selectBlockerHeadlinesForJob,
  selectOpenBlockersForJob,
} from '../repository';
import { ownBlockerHeadlinesInputSchema } from '../schemas';
import { isAwaitingStatus } from '../status-taps';
import type {
  BlockerAwaitingStatus,
  BlockerCleanupCounts,
  OwnBlockerHeadline,
  OwnBlockerHeadlinesInput,
} from '../types';

import { closedBlockerCutOff } from './shared';

/**
 * Lists the open blockers that are waiting for a status, for part 4 of the weekly email (spec 01
 * E-2).
 *
 * WHO: the weekly digest job only. Runs as the service.
 *
 * Rules (not in the drafts, which say only "still waiting for a status"):
 * - A blocker is waiting when it is open, was posted before the current Atlantic calendar month
 *   began, and has no status tap inside that month (`matching.atlanticMonthOf(ctx.clock.now())`).
 * - The reminder goes to the founder who posted it, not to every co-founder.
 *
 * Uses: `network.blockers`, `network.blocker_status_log` (reads). The headline is for the
 * email's body only: never log it (privacy rule 6).
 */
export async function listBlockersAwaitingStatusForJob(
  ctx: AppContext,
): Promise<BlockerAwaitingStatus[]> {
  const now = ctx.clock.now();
  const openBlockers = await asService(ctx, selectOpenBlockersForJob);
  return openBlockers
    .filter((blocker) => isAwaitingStatus(blocker, now, atlanticMonthOf))
    .map((blocker) => ({
      blockerId: blocker.blockerId,
      founderId: blocker.founderId,
      headline: blocker.headline,
      postedAt: blocker.postedAt,
    }));
}

/**
 * Reads the headlines of several blockers for emails to the founders who posted them: part 1 of
 * the weekly email ("1 reply on …", "1 call offer on …", "Did you and … talk?": spec 04 M12, C9,
 * C22).
 *
 * WHO: the weekly digest job only. Runs as the service.
 *
 * Rules:
 * - Each entry names the founder who posted the blocker. The digest puts a headline only in THAT
 *   founder's email (G15: a co-founder is not told). For anyone else's email it must use
 *   `board.findSharedBlockersForJob` (privacy rule 2).
 * - Open and closed blockers alike, with `isOpen` saying which. An unknown id is left out.
 * - One statement for all ids.
 *
 * Uses: `network.blockers (id, founder_id, headline, status)` (read). Never the original text or
 * the wording. Never log a headline (privacy rule 6).
 */
export async function listOwnBlockerHeadlinesForJob(
  ctx: AppContext,
  input: OwnBlockerHeadlinesInput,
): Promise<OwnBlockerHeadline[]> {
  const { blockerIds } = ownBlockerHeadlinesInputSchema.parse(input);
  return asService(ctx, (sql) => selectBlockerHeadlinesForJob(sql, blockerIds));
}

/**
 * Deletes every blocker that closed as "No longer a priority" 6 or more calendar months ago,
 * with everything that hangs from it (B19).
 *
 * WHO: nobody is signed in. Runs as the service. Called only by `jobs.runJob` (the
 * `blocker_cleanup` job), which records the run.
 *
 * Rules:
 * - The cut-off is `CLOSED_BLOCKER_KEPT_MONTHS` calendar months before `ctx.clock.now()`: the
 *   same instant before which the Past blockers page stops listing a blocker.
 * - It is one database function, `network.delete_expired_blockers`: nothing is selected, so no
 *   word of a blocker passes through the server. Each deleted blocker leaves one row in
 *   `network.blocker_removals`, which holds none of its words.
 * - It never touches an open blocker, a solved one or one solved with a founder's help: the
 *   database function's own statement cannot match them, whatever the cut-off.
 * - Safe to run any number of times; a missed day is caught by the next run.
 *
 * @returns how many blockers were deleted. A number only.
 *
 * Writes: `network.blockers` (delete, with every row that points at it),
 * `network.blocker_removals`.
 */
export async function deleteExpiredBlockers(ctx: AppContext): Promise<BlockerCleanupCounts> {
  const now = ctx.clock.now();
  const closedBefore = closedBlockerCutOff(now);
  const blockersDeleted = await asService(ctx, (sql) =>
    deleteExpiredBlockerRows(sql, closedBefore, now),
  );
  return { blockersDeleted };
}
