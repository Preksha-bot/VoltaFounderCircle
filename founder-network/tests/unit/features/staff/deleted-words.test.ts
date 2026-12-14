/**
 * Tests of `src/features/staff/deleted-words.ts`: the line shown in place of words the 30-day clean-up removed
 * (spec 08 P2 and table (b); ASSUMPTIONS G5).
 */

import { describe, expect, it } from 'vitest';

import { deletedWordsLine } from '@/features/staff/deleted-words';

describe('deletedWordsLine', () => {
  it('says when the words were deleted, then the drafts’ two-date wording, word for word', () => {
    const line = deletedWordsLine(new Date('2026-12-24T15:00:00.000Z'), {
      keptDaysAfterClose: 30,
      backupRetentionDays: 7,
    });

    expect(line).toBe(
      'Deleted on 24 Dec 2026. Deleted from the OS 30 days after this blocker closes. Backup copies are gone within 7 days after that.',
    );
  });

  it('takes both numbers from the retention it is given (G5: the backup days are a setting)', () => {
    const line = deletedWordsLine(new Date('2026-12-24T15:00:00.000Z'), {
      keptDaysAfterClose: 30,
      backupRetentionDays: 14,
    });

    expect(line).toContain('Backup copies are gone within 14 days after that.');
  });

  it('never claims the words were encrypted or that Volta cannot read them (spec 08 P14)', () => {
    const line = deletedWordsLine(new Date('2026-12-24T15:00:00.000Z'), {
      keptDaysAfterClose: 30,
      backupRetentionDays: 7,
    });

    expect(line).not.toMatch(/encrypt|only the founder|can't be read/i);
  });
});
