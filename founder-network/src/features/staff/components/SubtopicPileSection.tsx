/**
 * The "Subtopic pile" section of `/staff/dashboard`, for the staff role only: the subtopics
 * founders typed, or kept from the AI step, under a topic of Laura's main list, grouped under
 * that topic, each with the blocker it came from and its three actions: "Add to the list",
 * rename, merge (F14; ASSUMPTIONS D4 to D6; Laura 20 Nov, L5; Laura's main list, 30 Nov).
 *
 * Subtopics do not go to Laura one at a time: they pile up here, in use on their blockers
 * already, and staff review the pile when they have time. Under each topic the most used come
 * first.
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import type { TopicGroup } from '@/features/topics';
import { EmptyState, SectionHeading, Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import type { SubtopicPileGroup } from '../types';

import { AddedTopicCard } from './AddedTopicCard';

/** Props of `SubtopicPileSection`. */
export interface SubtopicPileSectionProps {
  /** `subtopicPile` of what `staff.getAddedTopicsReview` returned, in the main list's order. */
  readonly pile: readonly SubtopicPileGroup[];
  /** The main list grouped under its topics: `topics.listTopicsGroupedByBroad`. */
  readonly mergeTargets: readonly TopicGroup[];
}

const copy = staffCopy.subtopicPile;

/** Renders the section: its lead, then each topic with its waiting subtopics, or a line saying none. */
export function SubtopicPileSection({
  pile,
  mergeTargets,
}: SubtopicPileSectionProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{copy.heading}</SectionHeading>
      <Text size="sm" tone="muted">
        {copy.lead}
      </Text>
      {pile.length === 0 ? (
        <EmptyState title={copy.empty} />
      ) : (
        pile.map((group) => (
          <Stack gap="2" key={group.broadName}>
            <SectionHeading level={3} variant="label">
              {group.broadName}
            </SectionHeading>
            <Stack as="ul" gap="2">
              {group.subtopics.map((entry) => (
                <AddedTopicCard key={entry.topic.id} entry={entry} mergeTargets={mergeTargets} />
              ))}
            </Stack>
          </Stack>
        ))
      )}
    </Stack>
  );
}
