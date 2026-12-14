/**
 * One topic or subtopic waiting off the main list, in the dashboard's "New topics" or "Subtopic
 * pile" section: its name, the day it was added, how many blockers use it, the blocker it came
 * from, and its three actions: "Add to the list", rename, and merge into a subtopic of the main
 * list (F14; ASSUMPTIONS D4 to D6; Laura 20 Nov, L5; Laura's main list, 30 Nov). For the staff
 * role only.
 *
 * A Server Component around three small client parts. It works out, on the server, the list the
 * row can be merged into: the main list, which never holds a waiting row. The blocker a topic
 * came from is shown by its headline, with a link to the blocker's own page. Who posted it is NOT
 * shown here: that page says, for staff (CHANGES of 24 Nov, staff item 6).
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import type { TopicGroup } from '@/features/topics';
import { Card, Divider, Inline, Stack, Text, TopicLabel, type SelectOptionGroup } from '@/ui';

import { staffCopy } from '../copy';
import { staffBlockerPath } from '../staff-addresses';
import { formatStoredDay } from '../stored-day';
import type { AddedTopicForReview } from '../types';

import { ListTopicButton } from './ListTopicButton';
import { MergeTopicForm } from './MergeTopicForm';
import { RenameTopicForm } from './RenameTopicForm';

/** Props of `AddedTopicCard`. */
export interface AddedTopicCardProps {
  /** The waiting row, with the blocker it came from and how many blockers sit under it. */
  readonly entry: AddedTopicForReview;
  /** The main list grouped under its topics (`topics.listTopicsGroupedByBroad`). */
  readonly mergeTargets: readonly TopicGroup[];
}

const copy = staffCopy.newTopics;

/**
 * Lists where one row can be merged: every subtopic of the main list but itself, under its topic
 * (D6: a starting-list subtopic, an added one staff put on the list, or "Something else").
 */
function mergeOptionsFor(topicId: string, groups: readonly TopicGroup[]): SelectOptionGroup[] {
  return groups
    .map((group) => ({
      label: group.broadName,
      options: group.topics
        .filter((topic) => topic.id !== topicId)
        .map((topic) => ({ value: topic.id, label: topic.specificName })),
    }))
    .filter((group) => group.options.length > 0);
}

/** Renders one waiting row as a list item with its three actions. */
export function AddedTopicCard({ entry, mergeTargets }: AddedTopicCardProps): ReactElement {
  const { topic, cameFrom } = entry;
  const label = copy.topicLabel(topic.broadName, topic.specificName);
  return (
    <Card as="li" variant="item">
      <Stack gap="3">
        <Inline justify="between">
          <Text as="span" weight="medium">
            <TopicLabel broad={topic.broadName} specific={topic.specificName} />
          </Text>
          <Inline gap="3">
            <Text as="span" size="xs" tone="muted">
              {copy.addedOn(formatStoredDay(entry.addedOn))}
            </Text>
            <Text as="span" size="xs" tone="muted">
              {copy.blockerCount(entry.blockerCount)}
            </Text>
          </Inline>
        </Inline>
        {cameFrom === null ? (
          <Text size="sm" tone="muted">
            {copy.noSourceBlocker}
          </Text>
        ) : (
          <Inline gap="1">
            <Text as="span" size="sm" tone="muted">
              {copy.cameFrom}
            </Text>
            <Text as="span" size="sm">
              <Link href={staffBlockerPath(cameFrom.blockerId)}>{cameFrom.headline}</Link>
            </Text>
          </Inline>
        )}
        <ListTopicButton topicId={topic.id} topicLabel={label} />
        <Divider />
        <RenameTopicForm
          topicId={topic.id}
          broadName={topic.broadName}
          specificName={topic.specificName}
        />
        <MergeTopicForm
          topicId={topic.id}
          topicLabel={label}
          blockerCount={entry.blockerCount}
          mergeOptions={mergeOptionsFor(topic.id, mergeTargets)}
        />
      </Stack>
    </Card>
  );
}
