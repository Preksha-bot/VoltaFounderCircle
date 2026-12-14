'use client';

/**
 * "I've been through this" on one board card (spec 03 R2 iv, R26; ASSUMPTIONS F3).
 *
 * A Client Component because it shows that the tap is being saved and, when it fails, why. It is
 * the smallest part of a board card that needs state: the card itself is rendered on the server.
 * Its one prop is the card's opaque blocker id (privacy rule 2: nothing else about the blocker
 * is sent to the browser for this control).
 *
 * One tap, no confirm (standards, section 5). The tap is undone from the founder's list in
 * Settings (F3), not here.
 */

import { useState, useTransition, type ReactElement } from 'react';

import { Button, InlineMessage } from '@/ui';

import { tapBeenThereAction } from '../actions';
import { boardCopy } from '../copy';

/** Props of `BeenThroughThisButton`. */
export interface BeenThroughThisButtonProps {
  /** The card's blocker id: opaque and random. */
  readonly blockerId: string;
}

/**
 * Renders the button. After a successful tap the network page is rendered again and the card
 * sits in the "You've been there" group, where this button is not shown (R26). A failed tap
 * leaves the card where it is and shows the message beside the button.
 */
export function BeenThroughThisButton({ blockerId }: BeenThroughThisButtonProps): ReactElement {
  const [isSaving, startSaving] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function tap(): void {
    setErrorMessage(null);
    startSaving(async () => {
      try {
        const result = await tapBeenThereAction({ blockerId });
        if (!result.ok) setErrorMessage(result.error.message);
      } catch {
        // The request itself did not get through (offline, the server restarting).
        setErrorMessage(boardCopy.errors.unexpected);
      }
    });
  }

  return (
    <>
      <Button
        size="sm"
        onClick={tap}
        pending={isSaving}
        pendingLabel={boardCopy.beenThroughThisSaving}
      >
        {boardCopy.beenThroughThis}
      </Button>
      {errorMessage !== null && <InlineMessage tone="error">{errorMessage}</InlineMessage>}
    </>
  );
}
