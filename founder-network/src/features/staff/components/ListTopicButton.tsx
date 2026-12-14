'use client';

/**
 * "Add to the list" for one waiting topic or subtopic, in the dashboard's "New topics" and
 * "Subtopic pile" sections (F14; Laura's main list, 30 Nov; migration 0015). For Volta staff
 * only: the Server Action refuses a coach, and so does the database.
 *
 * A Client Component because it shows that the save is running and, when it fails, why. Its
 * props are plain strings.
 *
 * One tap, as every save is (standards, section 5): adding a topic to the list moves nothing
 * under it. Safe to press twice: a repeat changes nothing and says so. After the save the
 * dashboard is rendered again and the topic has left its section, so this button goes with it.
 */

import { useState, useTransition, type ReactElement } from 'react';

import { Button, Inline, InlineMessage, Stack } from '@/ui';

import { listAddedTopicAction } from '../actions';
import { staffCopy } from '../copy';

import type { SaveMessage } from './save-message';

/** Props of `ListTopicButton`. */
export interface ListTopicButtonProps {
  /** The waiting topic or subtopic to add to the main list. */
  readonly topicId: string;
  /** Its name as "Topic › Subtopic", for the button's accessible name. */
  readonly topicLabel: string;
}

const copy = staffCopy.newTopics;

/** Renders the "Add to the list" button of one topic and the line that says how it went. */
export function ListTopicButton({ topicId, topicLabel }: ListTopicButtonProps): ReactElement {
  const [isSaving, startSaving] = useTransition();
  const [message, setMessage] = useState<SaveMessage | null>(null);

  function addToTheList(): void {
    setMessage(null);
    startSaving(async () => {
      try {
        const result = await listAddedTopicAction({ topicId });
        if (!result.ok) {
          setMessage({ tone: 'error', text: result.error.message });
          return;
        }
        setMessage({
          tone: 'success',
          text: result.value.wasListed ? copy.listed : copy.listUnchanged,
        });
      } catch {
        // The request itself did not get through (offline, the server restarting).
        setMessage({ tone: 'error', text: copy.failed });
      }
    });
  }

  return (
    <Stack gap="2">
      <Inline>
        <Button
          variant="primary"
          size="sm"
          onClick={addToTheList}
          pending={isSaving}
          pendingLabel={copy.listing}
          aria-label={copy.listLabel(topicLabel)}
        >
          {copy.list}
        </Button>
      </Inline>
      {message !== null && <InlineMessage tone={message.tone}>{message.text}</InlineMessage>}
    </Stack>
  );
}
