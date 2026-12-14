/**
 * The line a blocker's own page shows in place of words the 30-day clean-up removed (F14; spec
 * 08 P2 and table (b); ASSUMPTIONS G5).
 *
 * Pure. One line for a reply's words, a call offer's optional line and a call offer's details,
 * so the three read the same.
 */

import type { HelpTextRetention } from '@/features/help';
import { formatDate } from '@/lib/format';

import { staffCopy } from './copy';

const copy = staffCopy.blockerPage;

/**
 * Returns the day the words were deleted, then the drafts' two-date wording: "Deleted from the
 * OS 30 days after this blocker closes. Backup copies are gone within N days after that."
 */
export function deletedWordsLine(deletedAt: Date, retention: HelpTextRetention): string {
  return `${copy.deletedOn(formatDate(deletedAt))} ${copy.deletion(
    retention.keptDaysAfterClose,
    retention.backupRetentionDays,
  )}`;
}
