'use client';

/**
 * STAND-IN. The monthly form's buttons, at its foot as in the Founder OS today: "Save", then the
 * button that moves the update on (ASSUMPTIONS J3; CONTRACTS, section 4, "The stand-in form's
 * Save").
 *
 * - "Save" is `type="button"`: it never submits the form. On a press it reads the form's named
 *   controls, leaves out every one that belongs to the blocker section (`ownAnswersOf`: privacy
 *   rule 5, an unfinished blocker is stored nowhere), and calls the shell's own Server Action.
 * - With the Founders Circle on, the second button is the blocker section's "Next"
 *   (`BlockersNextButton`), handed in as `nextButton`: the update is then submitted under the
 *   cards, never from here (Laura 20 Nov, L1; Preksha 27 Nov).
 * - Without it (`nextButton` null: the off switch, a founder off the pilot list, I3) the second
 *   button is the form's own "Submit". It runs the browser's own checks on the form first
 *   (`required`, `pattern`), then submits the form's answers; the action goes back to the
 *   update's page, which then shows it as submitted.
 *
 * Nothing is kept in the browser. A failed save or submit leaves everything the founder typed
 * where it is and says so.
 */

import { useState, useTransition, type MouseEvent, type ReactElement, type ReactNode } from 'react';

import { unstable_rethrow } from 'next/navigation';

import { Button, Inline, InlineMessage, Stack } from '@/ui';

import { saveUpdateDraftAction, submitOwnUpdateAction } from '../actions';
import { monthlyUpdateCopy } from '../copy';
import { ownAnswersOf } from '../update-answers';

/** How the last press of Save or of the form's own Submit went. */
type PressStatus =
  | { readonly kind: 'not_pressed' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'failed'; readonly message: string };

/** Props of `UpdateFormActions`. */
export interface UpdateFormActionsProps {
  /**
   * The blocker section's "Next", when the Founders Circle is on; null when it is not, and the
   * form's own "Submit" is shown instead.
   */
  readonly nextButton: ReactNode | null;
  /** "Last saved on …", already worded, or null when Save was never pressed for this month. */
  readonly lastSavedLine: string | null;
  /**
   * What to say after a save that worked. The form with the blocker section adds that blockers
   * are not kept; the form without it says only "Saved.".
   */
  readonly savedLine: string;
}

/**
 * Sends the form's own answers to the Save action and gives back how it went. A request that
 * never reached the server (the network dropped, or the page is older than the release) is a
 * failed save like any other: the founder can press again.
 */
async function saveOwnAnswers(form: HTMLFormElement): Promise<PressStatus> {
  try {
    const result = await saveUpdateDraftAction({ answers: ownAnswersOf(new FormData(form)) });
    return result.ok ? { kind: 'saved' } : { kind: 'failed', message: result.error.message };
  } catch {
    return { kind: 'failed', message: monthlyUpdateCopy.saveFailed };
  }
}

/**
 * Sends the form's own answers to the form's own Submit. On success the action moves the browser
 * on and nothing comes back; a refusal or a lost request is reported.
 */
async function submitOwnAnswers(form: HTMLFormElement): Promise<PressStatus> {
  try {
    const result = await submitOwnUpdateAction({ answers: ownAnswersOf(new FormData(form)) });
    return result.ok ? { kind: 'not_pressed' } : { kind: 'failed', message: result.error.message };
  } catch (error) {
    // Next.js moves the browser on by rejecting the call with its own signal: pass it on.
    unstable_rethrow(error);
    return { kind: 'failed', message: monthlyUpdateCopy.submitFailed };
  }
}

/** Renders "Save" and the second button, with the result of the last press under them. */
export function UpdateFormActions({
  nextButton,
  lastSavedLine,
  savedLine,
}: UpdateFormActionsProps): ReactElement {
  const [status, setStatus] = useState<PressStatus>({ kind: 'not_pressed' });
  const [isSaving, startSaving] = useTransition();
  const [isSubmitting, startSubmitting] = useTransition();

  const save = (event: MouseEvent<HTMLButtonElement>): void => {
    const { form } = event.currentTarget;
    if (form === null) return;
    startSaving(async () => {
      setStatus(await saveOwnAnswers(form));
    });
  };

  const submit = (event: MouseEvent<HTMLButtonElement>): void => {
    const { form } = event.currentTarget;
    if (form === null || !form.reportValidity()) return;
    setStatus({ kind: 'not_pressed' });
    startSubmitting(async () => {
      setStatus(await submitOwnAnswers(form));
    });
  };

  return (
    <Stack gap="2">
      <Inline gap="2">
        <Button onClick={save} pending={isSaving} pendingLabel={monthlyUpdateCopy.saving}>
          {monthlyUpdateCopy.save}
        </Button>
        {nextButton ?? (
          <Button
            variant="primary"
            onClick={submit}
            pending={isSubmitting}
            pendingLabel={monthlyUpdateCopy.submitting}
          >
            {monthlyUpdateCopy.submit}
          </Button>
        )}
      </Inline>
      {status.kind === 'saved' && <InlineMessage tone="success">{savedLine}</InlineMessage>}
      {status.kind === 'failed' && <InlineMessage tone="error">{status.message}</InlineMessage>}
      {status.kind === 'not_pressed' && lastSavedLine !== null && (
        <InlineMessage>{lastSavedLine}</InlineMessage>
      )}
    </Stack>
  );
}
