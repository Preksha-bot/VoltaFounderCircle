'use client';

/**
 * The status buttons and "Take down" on the founder's own open blocker (F11; spec 01 B-2, B-6,
 * B-7, B-9, P-3, b.2; spec 08 S8, S9; ASSUMPTIONS B12, B18).
 *
 * - The four status buttons, at any time (B-2). "Still stuck" is one tap and saves at once: the
 *   blocker stays open (B-7). A final status opens the feedback card with that status picked.
 * - The feedback card's "Save" is the one save of a final status. The action then renders the
 *   page again, and a closed blocker shows how it ended in place of this panel (B13).
 * - "Take down" is not a status (B18, which replaces B11): it removes the blocker from
 *   everywhere. It opens a warning in the page first (`./TakeDownWarning.tsx`); the warning's own
 *   "Take down" removes the blocker and the action moves on to the network page.
 *
 * Not in the drafts: a final status is saved by the card's "Save", not by the tap on its button.
 * The card collects the optional "What helped?" first, and a final status cannot be undone.
 *
 * There is no edit control and nothing here changes who sees the blocker (B12): to reword it the
 * founder takes it down and adds a new one, which the hint under "Take down" says.
 *
 * A failed save changes nothing on screen and shows the message; the founder presses again with
 * the same ids, so nothing is saved twice (spec 08 S8, S9). A second "Take down" finds nothing
 * left to remove and ends on the network page like the first.
 */

import { useState, useTransition, type ReactElement } from 'react';

import type { FounderIdentity } from '@/features/help';

import { setBlockerStatusAction, takeDownBlockerAction } from '../actions';
import { errorCopy, takeDownCopy } from '../copy';
import { newStatusDraft, toStatusTapInput, type StatusDraft } from '../form-state';
import type { FinalStatus, StatusTap, StatusTapInput } from '../types';
import { isFinalStatus } from '../words';

import { BlockerStatusButtons } from './BlockerStatusButtons';
import { FeedbackCard } from './FeedbackCard';
import { makePageId } from './page-ids';
import { sendAction } from './send-action';
import { TakeDownWarning } from './TakeDownWarning';

/** Props of `BlockerStatusPanel`. */
export interface BlockerStatusPanelProps {
  readonly blockerId: string;
  /** The "Who helped?" choices: every founder who replied or offered a call on it (F11). */
  readonly helpers: readonly FounderIdentity[];
}

/** The final status the feedback card is open with, or null while the card is closed. */
function feedbackStatusOf(draft: StatusDraft): FinalStatus | null {
  return draft.status !== null && isFinalStatus(draft.status) ? draft.status : null;
}

/** Renders the status buttons and "Take down", or the card one of them opened. */
export function BlockerStatusPanel({ blockerId, helpers }: BlockerStatusPanelProps): ReactElement {
  const [draft, setDraft] = useState<StatusDraft>(() => newStatusDraft(blockerId, makePageId));
  const [isTakeDownOpen, setIsTakeDownOpen] = useState(false);
  const [isStillStuckSaved, setIsStillStuckSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [isWorking, startWork] = useTransition();

  /** Sends one status tap. Returns whether it was saved. */
  async function save(tap: StatusTapInput): Promise<boolean> {
    const result = await sendAction(() => setBlockerStatusAction(tap), errorCopy.statusFailed);
    if (!result.ok) setFailure(result.error.message);
    return result.ok;
  }

  /** "Still stuck": one tap, saved at once (B-7). */
  function saveStillStuck(): void {
    setFailure(null);
    startWork(async () => {
      const wasSaved = await save({
        blockerId,
        status: 'still_stuck',
        tapId: draft.tapId,
        outcome: null,
      });
      if (!wasSaved) return;
      setIsStillStuckSaved(true);
      // The next tap on this open page is a new tap, not a repeat of this one (spec 08 S9).
      setDraft((current) => ({ ...current, tapId: makePageId() }));
    });
  }

  /** A final status button: opens the feedback card with that status picked. */
  function openFeedback(status: FinalStatus): void {
    setFailure(null);
    setIsStillStuckSaved(false);
    setDraft((current) => ({ ...current, status }));
  }

  function pressStatus(status: StatusTap): void {
    if (isFinalStatus(status)) openFeedback(status);
    else saveStillStuck();
  }

  /** "Save" on the feedback card: the final status with what the card collected. */
  function saveFinalStatus(): void {
    const tap = toStatusTapInput(draft);
    if (tap === null) return;
    setFailure(null);
    startWork(async () => {
      // A save that worked renders the page again: the blocker is closed and this panel goes.
      await save(tap);
    });
  }

  /** "Take down" in the warning: removes the blocker (B18). */
  function takeDown(): void {
    setFailure(null);
    startWork(async () => {
      // A take-down that worked redirects to the network page, so only a refusal comes back.
      const result = await sendAction(
        () => takeDownBlockerAction({ blockerId }),
        takeDownCopy.failed,
      );
      if (!result.ok) setFailure(result.error.message);
    });
  }

  /** "Take down" under the buttons: opens the warning. Nothing is removed yet. */
  function openTakeDownWarning(): void {
    setFailure(null);
    setIsStillStuckSaved(false);
    setIsTakeDownOpen(true);
  }

  /** Closes whichever card is open and puts the buttons back, with nothing saved. */
  function backToButtons(): void {
    setFailure(null);
    setIsTakeDownOpen(false);
    setDraft((current) => ({ ...current, status: null }));
  }

  if (isTakeDownOpen) {
    return (
      <TakeDownWarning
        isWorking={isWorking}
        failure={failure}
        onConfirm={takeDown}
        onKeep={backToButtons}
      />
    );
  }

  const feedbackStatus = feedbackStatusOf(draft);
  if (feedbackStatus !== null) {
    return (
      <FeedbackCard
        draft={draft}
        status={feedbackStatus}
        helpers={helpers}
        isSaving={isWorking}
        failure={failure}
        onChange={setDraft}
        onSave={saveFinalStatus}
        onCancel={backToButtons}
      />
    );
  }

  return (
    <BlockerStatusButtons
      isStillStuckSaved={isStillStuckSaved}
      isWorking={isWorking}
      failure={failure}
      onPressStatus={pressStatus}
      onPressTakeDown={openTakeDownWarning}
    />
  );
}
