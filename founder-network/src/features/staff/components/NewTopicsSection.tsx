/**
 * The "New topics" section of `/staff/dashboard`, for the staff role only: every waiting row
 * whose topic is not a topic of Laura's main list, oldest first, each with the blocker it came
 * from and its three actions: "Add to the list", rename, merge (F14; spec 02 A4.11; ASSUMPTIONS
 * D4 to D6; Laura 20 Nov, L5; Laura's main list, 30 Nov).
 *
 * A new topic is in use on its blocker already; it needs Laura's approval only to join the main
 * list. Leaving it as it is keeps it waiting. A coach's dashboard shows the read-only list
 * instead (`StaffAddedTopics`).
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import type { TopicGroup } from '@/features/topics';
import { EmptyState, SectionHeading, Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import type { AddedTopicForReview } from '../types';

import { AddedTopicCard } from './AddedTopicCard';

/** Props of `NewTopicsSection`. */
export interface NewTopicsSectionProps {
  /** `newTopics` of what `staff.getAddedTopicsReview` returned: oldest first. */
  readonly newTopics: readonly AddedTopicForReview[];
  /** The main list grouped under its topics: `topics.listTopicsGroupedByBroad`. */
  readonly mergeTargets: readonly TopicGroup[];
}

const copy = staffCopy.newTopics;

/** Renders the section: its lead, then each new topic with its actions, or a line saying none. */
export function NewTopicsSection({ newTopics, mergeTargets }: NewTopicsSectionProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{copy.heading}</SectionHeading>
      <Text size="sm" tone="muted">
        {copy.lead}
      </Text>
      {newTopics.length === 0 ? (
        <EmptyState title={copy.empty} />
      ) : (
        <>
          <Stack as="ul" gap="2">
            {newTopics.map((entry) => (
              <AddedTopicCard key={entry.topic.id} entry={entry} mergeTargets={mergeTargets} />
            ))}
          </Stack>
          <Text size="xs" tone="muted">
            {copy.sourceLimit}
          </Text>
        </>
      )}
    </Stack>
  );
}
