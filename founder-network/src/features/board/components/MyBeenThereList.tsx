/**
 * The founder's own list of topics they have been through, with a way to take one off (spec 03
 * R4; ASSUMPTIONS F3).
 *
 * WHERE IT GOES: inside the settings feature's `NetworkSettingsSection`, which passes the list it
 * loaded with `listMyBeenThere(ctx)`. It lives in the board feature because the board owns
 * `network.been_there`: the control that removes a topic calls the board's own Server Action
 * (`removeBeenThereAction` in `../actions.ts`).
 *
 * WHAT IT RENDERS: one row per topic ("Broad › Specific"), how the founder came to it (solved
 * one, replied to one, tapped "I've been through this") and since when, and one control per row
 * that removes it in one tap (no confirm: standards section 5). An empty list shows one plain
 * line. The heading above the list belongs to the host section.
 *
 * A Server Component with a small Client Component for the remove control
 * (`./RemoveBeenThereButton.tsx`). A failed removal keeps the row and shows the message.
 */

import type { ReactNode } from 'react';

import { formatDate } from '@/lib/format';
import { Card, Inline, Stack, Text, TopicLabel } from '@/ui';

import { boardCopy } from '../copy';
import type { BeenThereTopic } from '../types';

import { RemoveBeenThereButton } from './RemoveBeenThereButton';

/** Props of `MyBeenThereList`. */
export interface MyBeenThereListProps {
  /** From `listMyBeenThere(ctx)`, in the order given. May be empty. */
  readonly topics: readonly BeenThereTopic[];
}

/** "You solved a blocker on this · Since 3 Mar 2026": every route, strongest first, then when. */
function howAndSince(entry: BeenThereTopic): string {
  return boardCopy.joinParts([
    ...entry.sources.map((source) => boardCopy.beenThereSource[source]),
    boardCopy.beenThereSince(formatDate(entry.since)),
  ]);
}

/** Renders the founder's been-there list with a remove control on each topic. */
export function MyBeenThereList({ topics }: MyBeenThereListProps): ReactNode {
  if (topics.length === 0) {
    return (
      <Text size="sm" tone="muted">
        {boardCopy.beenThereEmpty}
      </Text>
    );
  }
  return (
    <Stack as="ul" gap="2">
      {topics.map((entry) => (
        <Card key={entry.topic.id} as="li" variant="item">
          <Inline justify="between" align="start" gap="3">
            <Stack gap="1">
              <Text weight="medium">
                <TopicLabel broad={entry.topic.broadName} specific={entry.topic.specificName} />
              </Text>
              <Text size="xs" tone="muted">
                {howAndSince(entry)}
              </Text>
            </Stack>
            <RemoveBeenThereButton topicId={entry.topic.id} topicName={entry.topic.specificName} />
          </Inline>
        </Card>
      ))}
    </Stack>
  );
}
