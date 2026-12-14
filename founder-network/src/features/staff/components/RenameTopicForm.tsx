'use client';

/**
 * The rename form of one waiting topic or subtopic, in the dashboard's "New topics" or
 * "Subtopic pile" section: both of its names and "Rename" (F14; ASSUMPTIONS D2, D3, D6; Laura 20
 * Nov, L5). For Volta staff only: the Server Action refuses a coach, and so does the database.
 *
 * A Client Component because it holds what is typed, shows that the save is running and, when
 * it fails, why. A failed save keeps what was typed. Its props are plain strings.
 *
 * The topic keeps its id, so nothing under it moves, and it keeps waiting: a rename does not add
 * it to the main list. Safe to press twice: a repeat changes nothing and says so.
 */

import { useState, useTransition, type FormEvent, type ReactElement } from 'react';

import { MAX_TOPIC_NAME_LENGTH } from '@/lib/limits';
import { Button, Inline, InlineMessage, Stack, TextInput } from '@/ui';

import { renameAddedTopicAction } from '../actions';
import { staffCopy } from '../copy';

import type { SaveMessage } from './save-message';

/** Props of `RenameTopicForm`. */
export interface RenameTopicFormProps {
  readonly topicId: string;
  /** The topic's broad name as it is now. */
  readonly broadName: string;
  /** The topic's own name as it is now. */
  readonly specificName: string;
}

const copy = staffCopy.newTopics;

/** Renders the two name fields and the "Rename" button of one topic. */
export function RenameTopicForm({
  topicId,
  broadName,
  specificName,
}: RenameTopicFormProps): ReactElement {
  const [isSaving, startSaving] = useTransition();
  const [names, setNames] = useState({ broadName, specificName });
  const [message, setMessage] = useState<SaveMessage | null>(null);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setMessage(null);
    startSaving(async () => {
      try {
        const result = await renameAddedTopicAction({ topicId, ...names });
        if (!result.ok) {
          setMessage({ tone: 'error', text: result.error.message });
          return;
        }
        // The database tidies the names (D2): show them as they were saved.
        const { topic, changed } = result.value;
        setNames({ broadName: topic.broadName, specificName: topic.specificName });
        setMessage({ tone: 'success', text: changed ? copy.renamed : copy.renameUnchanged });
      } catch {
        // The request itself did not get through (offline, the server restarting).
        setMessage({ tone: 'error', text: copy.failed });
      }
    });
  }

  return (
    <form
      onSubmit={submit}
      aria-label={copy.renameLegend(copy.topicLabel(broadName, specificName))}
    >
      <Stack gap="2">
        <Inline gap="3" align="end">
          <TextInput
            label={copy.broadName}
            name="broadName"
            value={names.broadName}
            onChange={(event) => setNames({ ...names, broadName: event.currentTarget.value })}
            maxLength={MAX_TOPIC_NAME_LENGTH}
            required
          />
          <TextInput
            label={copy.specificName}
            name="specificName"
            value={names.specificName}
            onChange={(event) => setNames({ ...names, specificName: event.currentTarget.value })}
            maxLength={MAX_TOPIC_NAME_LENGTH}
            required
          />
          <Button type="submit" size="sm" pending={isSaving} pendingLabel={copy.renaming}>
            {copy.rename}
          </Button>
        </Inline>
        {message !== null && <InlineMessage tone={message.tone}>{message.text}</InlineMessage>}
      </Stack>
    </form>
  );
}
