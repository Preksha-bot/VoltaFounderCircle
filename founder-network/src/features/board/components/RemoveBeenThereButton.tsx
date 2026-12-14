'use client';

/**
 * The control that takes one topic off the founder's own been-there list (spec 03 R4; F3).
 *
 * A Client Component because it shows that the removal is being saved and, when it fails, why.
 * It is the smallest part of `MyBeenThereList` that needs state: the list itself is rendered on
 * the server. Its props are two plain strings.
 *
 * One tap, no confirm (standards, section 5): removing a topic loses nothing that cannot come
 * back, since the next solved blocker, reply or tap on the topic puts it on the list again.
 */

import { useState, useTransition, type ReactElement } from 'react';

import { Button, InlineMessage, Stack } from '@/ui';

import { removeBeenThereAction } from '../actions';
import { boardCopy } from '../copy';

/** Props of `RemoveBeenThereButton`. */
export interface RemoveBeenThereButtonProps {
  /** The topic to remove: its id, a slug. */
  readonly topicId: string;
  /** The topic's name as the row shows it, for the button's accessible name. */
  readonly topicName: string;
}

/**
 * Renders "Remove" for one topic. A failed removal keeps the row and shows the message under
 * the button; a successful one renders the Settings page again without the row.
 */
export function RemoveBeenThereButton({
  topicId,
  topicName,
}: RemoveBeenThereButtonProps): ReactElement {
  const [isRemoving, startRemoving] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function remove(): void {
    setErrorMessage(null);
    startRemoving(async () => {
      try {
        const result = await removeBeenThereAction({ topicId });
        if (!result.ok) setErrorMessage(result.error.message);
      } catch {
        // The request itself did not get through (offline, the server restarting).
        setErrorMessage(boardCopy.errors.unexpected);
      }
    });
  }

  return (
    <Stack gap="1" align="end">
      <Button
        variant="link"
        size="sm"
        onClick={remove}
        pending={isRemoving}
        pendingLabel={boardCopy.beenThereRemoving}
        aria-label={boardCopy.beenThereRemoveLabel(topicName)}
      >
        {boardCopy.beenThereRemove}
      </Button>
      {errorMessage !== null && <InlineMessage tone="error">{errorMessage}</InlineMessage>}
    </Stack>
  );
}
