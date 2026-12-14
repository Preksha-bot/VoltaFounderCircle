/**
 * The blockers feature's use cases (F1, F3, F4, F11; connections C3, C4; spec 01 a.3, a.4; spec
 * 02; spec 08 A3 (X6)).
 *
 * The rules live in this folder; the SQL is in `../repository.ts`, the arithmetic of the cap in
 * `../slots.ts`, "has it had a status this month" in `../status-taps.ts`, and "where it stands"
 * in `../standing.ts`. Signatures are fixed by `phase2-build-kit/CONTRACTS.md`.
 *
 * This feature is the ONLY caller of the three save functions (`network.submit_update_with_
 * blockers`, `network.post_blocker`, `network.set_blocker_status`), and so the only writer of
 * `network.blockers`, `shared_blockers`, `sharing_log`, `blocker_status_log`, `outcomes`,
 * `shared_answers` and of topics added with a blocker. Nobody has update rights on a blocker:
 * giving it an outcome is how it is closed (`docs/database.md`, section 2, point 4).
 *
 * Since 11 Dec it is also the only caller of the three functions of migration 0020: taking a
 * blocker down, which removes it everywhere (B18, which replaces B11), Volta staff closing an
 * open blocker (I5), and the daily clean-up of "No longer a priority" blockers 6 months after
 * they closed (B19). An open blocker is never closed or deleted by the clock: only a founder of
 * its company or Volta staff end it.
 *
 * One file per group of use cases. This file only passes them on, so `../service` stays the one
 * place the feature's actions, its `index.ts` and its tests import the use cases from:
 *
 * | File                | Holds                                                                  |
 * | ------------------- | ---------------------------------------------------------------------- |
 * | `preview.ts`        | Before Submit: the form's section, the add page, "Next" (saves nothing) |
 * | `saves.ts`          | The saves: the monthly update, posting, a status, taking down, staff    |
 * |                     | closing. Its header says what the final save trusts and checks again    |
 * | `topics-of-save.ts` | Checking the topic of every card of one save                           |
 * | `own-blockers.ts`   | What a founder sees of their own company's blockers                    |
 * | `for-jobs.ts`       | What the weekly digest reads, and the daily clean-up (as the service)  |
 * | `shared.ts`         | The small private helpers more than one of those files needs           |
 */

import 'server-only';

export {
  deleteExpiredBlockers,
  listBlockersAwaitingStatusForJob,
  listOwnBlockerHeadlinesForJob,
} from './for-jobs';
export {
  getMyBlocker,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  listPastBlockers,
} from './own-blockers';
export { getAddBlockerPage, getBlockersFormSection, previewBlockers } from './preview';
export {
  closeBlockerAsStaff,
  postBlocker,
  setBlockerStatus,
  submitUpdateWithBlockers,
  takeDownBlocker,
} from './saves';
