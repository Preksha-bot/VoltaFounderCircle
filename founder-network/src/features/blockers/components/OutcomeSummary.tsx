/**
 * How a blocker ended, as its own company sees it (spec 01 P-5; ASSUMPTIONS B13, I5).
 *
 * What spec 01 P-5 lists: the final status, when it closed, who helped (only if the founder
 * said) and the "What helped?" line (only if one was written), with whether that line was shared
 * with founders. No reply, no call offer and no count of either: `outcome` has no field for
 * them, so no conversation can appear here.
 *
 * I5 (11 Dec): when Volta staff closed the blocker, one plain line says so, so a founder is
 * never left wondering who closed it.
 *
 * Used by the Past blockers list and by a closed blocker's own page, so both say the same.
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Badge, Inline, Stack, Text } from '@/ui';

import { FINAL_STATUS_LABELS, formCopy, pagesCopy, takeDownCopy } from '../copy';
import type { BlockerOutcome } from '../types';

/** Props of `OutcomeSummary`. */
export interface OutcomeSummaryProps {
  readonly outcome: BlockerOutcome;
}

/** Renders the final status, the close date, who closed it if staff did, who helped and the line. */
export function OutcomeSummary({ outcome }: OutcomeSummaryProps): ReactElement {
  return (
    <Stack gap="2">
      <Inline gap="2">
        <Badge tone={outcome.finalStatus === 'no_longer_priority' ? 'neutral' : 'success'}>
          {FINAL_STATUS_LABELS[outcome.finalStatus]}
        </Badge>
        <Text as="span" size="sm" tone="muted">
          {pagesCopy.closedOn(formatDate(outcome.closedAt))}
        </Text>
      </Inline>
      {outcome.closedBy === 'staff' && <Text size="sm">{takeDownCopy.closedByStaff}</Text>}
      {outcome.helpedByName !== null && (
        <Text size="sm">{pagesCopy.helpedBy(outcome.helpedByName)}</Text>
      )}
      {outcome.whatHelped !== null && (
        <Stack gap="1">
          <Text size="sm" tone="muted">
            {formCopy.whatHelped}
          </Text>
          <Text preserveLineBreaks>{outcome.whatHelped}</Text>
          <Text size="xs" tone="faint">
            {outcome.isWhatHelpedShared ? pagesCopy.whatHelpedShared : pagesCopy.whatHelpedKept}
          </Text>
        </Stack>
      )}
    </Stack>
  );
}
