/**
 * The changes already made to topics, under the dashboard's "New topics" and "Subtopic pile"
 * sections: what was added to the main list, renamed or merged, who did it and when (F14;
 * ASSUMPTIONS D6; Laura 20 Nov, L5; Laura's main list, 30 Nov). For the staff role only: the
 * database shows the record of changes to nobody else.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { SectionHeading, Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import type { TopicChange, TopicNames } from '../types';

/** Props of `TopicChangesList`. */
export interface TopicChangesListProps {
  /** The changes, newest first. */
  readonly changes: readonly TopicChange[];
}

const copy = staffCopy.newTopics;

function label(names: TopicNames): string {
  return copy.topicLabel(names.broadName, names.specificName);
}

/** One line per change, with the names as they were then. */
function changeLine(change: TopicChange): string {
  switch (change.kind) {
    case 'listed':
      return copy.listedLine(label(change.topic));
    case 'renamed':
      return copy.renamedLine(label(change.from), label(change.to));
    case 'merged':
      return copy.mergedLine(label(change.from), label(change.into));
  }
}

/** Renders the list of changes, or a line saying there are none. */
export function TopicChangesList({ changes }: TopicChangesListProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{copy.changesHeading}</SectionHeading>
      {changes.length === 0 ? (
        <Text size="sm" tone="muted">
          {copy.noChanges}
        </Text>
      ) : (
        <Stack as="ul" gap="1h">
          {changes.map((change, position) => (
            // The list is read-only and never reordered in the browser. Two changes to one
            // topic can carry the same instant (the prototype's clock can stand still), so the
            // position completes the key.
            <li key={`${change.topicId}:${change.changedAt.getTime()}:${position}`}>
              <Stack gap="0">
                <Text as="span">{changeLine(change)}</Text>
                <Text as="span" size="xs" tone="muted">
                  {copy.changedBy(change.changedByName, formatDate(change.changedAt))}
                </Text>
              </Stack>
            </li>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
