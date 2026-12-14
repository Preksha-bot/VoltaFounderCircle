'use client';

/**
 * The merge form of one waiting topic or subtopic, in the dashboard's "New topics" or "Subtopic
 * pile" section: the subtopic of the main list to merge it into and "Merge" (F14; ASSUMPTIONS D5,
 * D6, B12; Laura 20 Nov, L5; 30 Nov). For Volta staff only: the Server Action refuses a coach,
 * and so does the database.
 *
 * A Client Component because it holds the choice, shows that the save is running and, when it
 * fails, why. Its props are plain strings and numbers.
 *
 * One tap, as every save is (standards, section 5): the form names both topics and says how
 * many blockers will move, and that the screen cannot undo it. Safe to press twice: a repeat
 * moves nothing and says so. After a merge the dashboard is rendered again and the merged topic
 * has left its section, so this form goes with it.
 */

import { useState, useTransition, type FormEvent, type ReactElement } from 'react';

import { Button, Inline, InlineMessage, Select, Stack, Text, type SelectOptionGroup } from '@/ui';

import { mergeAddedTopicAction } from '../actions';
import { staffCopy } from '../copy';

import type { SaveMessage } from './save-message';

/** Props of `MergeTopicForm`. */
export interface MergeTopicFormProps {
  /** The waiting topic that would be merged away. */
  readonly topicId: string;
  /** Its name as "Broad › Specific", for the form's accessible name. */
  readonly topicLabel: string;
  /** How many blockers sit under it now: what a merge would move. */
  readonly blockerCount: number;
  /** Every subtopic of the main list, grouped under its topic. */
  readonly mergeOptions: readonly SelectOptionGroup[];
}

const copy = staffCopy.newTopics;

/** Renders the "Merge into" list, what a merge moves, and the "Merge" button of one topic. */
export function MergeTopicForm({
  topicId,
  topicLabel,
  blockerCount,
  mergeOptions,
}: MergeTopicFormProps): ReactElement {
  const [isSaving, startSaving] = useTransition();
  const [intoTopicId, setIntoTopicId] = useState('');
  const [isMissingTarget, setIsMissingTarget] = useState(false);
  const [message, setMessage] = useState<SaveMessage | null>(null);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMessage(null);
    setIsMissingTarget(intoTopicId === '');
    if (intoTopicId === '') return;
    startSaving(async () => {
      try {
        const result = await mergeAddedTopicAction({ topicId, intoTopicId });
        if (!result.ok) {
          setMessage({ tone: 'error', text: result.error.message });
          return;
        }
        const { wasMerged, blockersMoved } = result.value;
        setMessage({
          tone: 'success',
          text: wasMerged ? copy.merged(blockersMoved) : copy.mergeUnchanged,
        });
      } catch {
        // The request itself did not get through (offline, the server restarting).
        setMessage({ tone: 'error', text: copy.failed });
      }
    });
  }

  return (
    <form onSubmit={submit} aria-label={copy.mergeLegend(topicLabel)}>
      <Stack gap="2">
        <Inline gap="3" align="end">
          <Select
            label={copy.mergeInto}
            name="intoTopicId"
            value={intoTopicId}
            onChange={(event) => setIntoTopicId(event.currentTarget.value)}
            options={mergeOptions}
            emptyOptionLabel={copy.pickTopic}
            error={isMissingTarget ? copy.mergeNeedsTarget : undefined}
          />
          <Button type="submit" size="sm" pending={isSaving} pendingLabel={copy.merging}>
            {copy.merge}
          </Button>
        </Inline>
        <Text size="xs" tone="muted">
          {copy.mergeMoves(blockerCount)}
        </Text>
        {message !== null && <InlineMessage tone={message.tone}>{message.text}</InlineMessage>}
      </Stack>
    </form>
  );
}
