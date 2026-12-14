/**
 * PROTOTYPE ONLY. The counts one job run returned, each as "name: number" (connection C6). A
 * run is described by numbers only (privacy rule 6), so there is nothing else to show.
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import type { JobCounts as JobCountsByName } from '@/features/jobs';
import { Inline, Tag, Text } from '@/ui';

import { controlsCopy } from '../copy';
import { countNameInWords } from '../count-names';

/** Props of `JobCounts`. */
export interface JobCountsProps {
  /** What the run counted, by name. Empty for a run that failed or has not finished. */
  readonly counts: JobCountsByName;
}

/** Renders one pill per count, or a quiet line when the run counted nothing. */
export function JobCounts({ counts }: JobCountsProps): ReactElement {
  const entries = Object.entries(counts);
  if (entries.length === 0) {
    return (
      <Text as="span" size="sm" tone="muted">
        {controlsCopy.jobs.noCounts}
      </Text>
    );
  }
  return (
    <Inline as="ul" gap="1h">
      {entries.map(([name, value]) => (
        <li key={name}>
          <Tag>{controlsCopy.jobs.count(countNameInWords(name), value)}</Tag>
        </li>
      ))}
    </Inline>
  );
}
