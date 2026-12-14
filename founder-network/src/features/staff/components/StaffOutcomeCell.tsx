/**
 * The "How it ended" cell of one dashboard row: when the blocker closed, who the asker named as
 * having helped, and the optional "What helped?" line (F14; spec 01 L-1, B-9).
 *
 * The line is the founder's own answer to "What helped?", written for Volta and, when they chose
 * so, for other founders. It is not a reply, so a coach may read it too. What founders wrote to
 * each other is never in this cell: a reply's words are on the blocker's own page, for the staff
 * role only (privacy rule 4; spec 01 L-5; Laura 20 Nov, L2).
 *
 * I5 (11 Dec): when Volta staff gave the final status, one line says so, as the founder's own
 * pages do. Staff say how a blocker ended and nothing more, so no "What helped?" line is
 * expected then and the cell does not say that none was written.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import type { StaffBlockerRow } from '../types';

/** Props of `StaffOutcomeCell`. */
export interface StaffOutcomeCellProps {
  /** The dashboard row whose ending is shown. */
  readonly row: StaffBlockerRow;
}

const copy = staffCopy.table;

/** Renders how one blocker ended, or "Still open". */
export function StaffOutcomeCell({ row }: StaffOutcomeCellProps): ReactElement {
  const { outcome } = row;
  if (outcome === null) {
    return (
      <Text as="span" tone="muted">
        {copy.stillOpen}
      </Text>
    );
  }
  return (
    <Stack gap="1">
      <Text as="span">{copy.closed(formatDate(outcome.closedAt))}</Text>
      {outcome.closedBy === 'staff' && <Text as="span">{copy.closedByStaff}</Text>}
      {outcome.helpedByName !== null && (
        <Text as="span">{copy.helpedBy(outcome.helpedByName)}</Text>
      )}
      {outcome.whatHelped === null ? (
        outcome.closedBy === 'founder' && (
          <Text as="span" size="xs" tone="muted">
            {copy.noWhatHelped}
          </Text>
        )
      ) : (
        <>
          <Text as="span" size="xs" tone="muted">
            {copy.whatHelped}
          </Text>
          <Text as="span" preserveLineBreaks>
            {outcome.whatHelped}
          </Text>
          <Text as="span" size="xs" tone="muted">
            {outcome.isWhatHelpedShared ? copy.whatHelpedShared : copy.whatHelpedNotShared}
          </Text>
        </>
      )}
    </Stack>
  );
}
