/**
 * The topics and subtopics waiting off Laura's main list, as a coach's dashboard lists them
 * (F14; spec 02 A4.11; ASSUMPTIONS D2, D4, D5; Laura's main list, 30 Nov).
 *
 * Read-only. Each is in use on the blocker it came with already; it waits only to join the main
 * list. Each carries the day it was added and nothing about who caused it (D4). The staff role
 * gets the "New topics" and "Subtopic pile" sections instead (`NewTopicsSection`,
 * `SubtopicPileSection`), with the blocker each came from and the controls to add it to the
 * list, rename it or merge it (Laura 20 Nov, L5).
 */

import type { ReactElement } from 'react';

import { Card, EmptyState, Inline, SectionHeading, Stack, Text, TopicLabel } from '@/ui';

import { staffCopy } from '../copy';
import { formatStoredDay } from '../stored-day';
import type { StaffAddedTopic } from '../types';

/** Props of `StaffAddedTopics`. */
export interface StaffAddedTopicsProps {
  /** The view's waiting topics, oldest first. */
  readonly topics: readonly StaffAddedTopic[];
}

const copy = staffCopy.addedTopics;

/** Renders the waiting topics as a short list, or a line saying there are none. */
export function StaffAddedTopics({ topics }: StaffAddedTopicsProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{copy.heading}</SectionHeading>
      <Text size="sm" tone="muted">
        {copy.lead}
      </Text>
      {topics.length === 0 ? (
        <EmptyState title={copy.empty} />
      ) : (
        <Stack as="ul" gap="2">
          {topics.map(({ topic, addedOn }) => (
            <Card as="li" variant="item" key={topic.id}>
              <Inline justify="between">
                <Text as="span">
                  <TopicLabel broad={topic.broadName} specific={topic.specificName} />
                </Text>
                <Text as="span" size="xs" tone="muted">
                  {copy.addedOn(formatStoredDay(addedOn))}
                </Text>
              </Inline>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
