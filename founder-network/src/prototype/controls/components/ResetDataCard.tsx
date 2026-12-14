/**
 * PROTOTYPE ONLY. "Reset data" (ASSUMPTIONS J2): how much the prototype's database holds, and the
 * button that empties it and seeds the made-up dataset again.
 *
 * A Server Component. The button is a plain `<form>` on this folder's Server Action; one tap, no
 * confirm (standards, section 5): everything it deletes is made up and comes back with the seed.
 */

import type { ReactElement } from 'react';

import { Card, Inline, SectionHeading, Stack, StatTile, Text } from '@/ui';

import type { PrototypeDataCounts } from '../../seed';
import { resetPrototypeDataFromForm } from '../actions';
import { controlsCopy } from '../copy';

import { SubmitButton } from './SubmitButton';

/** Props of `ResetDataCard`. */
export interface ResetDataCardProps {
  /** From `countPrototypeData`. Numbers only. */
  readonly counts: PrototypeDataCounts;
}

/** Renders the counts and the button. */
export function ResetDataCard({ counts }: ResetDataCardProps): ReactElement {
  const copy = controlsCopy.reset;
  return (
    <Card
      as="section"
      heading={copy.heading}
      footer={
        <form action={resetPrototypeDataFromForm}>
          <SubmitButton variant="danger" pendingLabel={copy.resetting}>
            {copy.button}
          </SubmitButton>
        </form>
      }
    >
      <Stack gap="4">
        <Text size="sm" tone="muted">
          {copy.hint}
        </Text>
        <Stack gap="2">
          <SectionHeading level={3} variant="label">
            {copy.countsHeading}
          </SectionHeading>
          <Inline gap="3" align="start">
            <StatTile label={copy.founders} value={counts.founders} />
            <StatTile label={copy.companies} value={counts.companies} />
            <StatTile label={copy.topics} value={counts.topics} />
            <StatTile label={copy.openBlockers} value={counts.openBlockers} />
            <StatTile label={copy.closedBlockers} value={counts.closedBlockers} />
            <StatTile label={copy.sharedAnswers} value={counts.sharedAnswers} />
          </Inline>
        </Stack>
      </Stack>
    </Card>
  );
}
