'use client';

/**
 * "This helped" on one answer in Find help, with the number of founders who pressed it
 * (Preksha, 30 Nov; ASSUMPTIONS F7).
 *
 * - One press puts the founder's mark on, the next takes it off. The state is `aria-pressed`, and
 *   it is drawn with a filled thumb and a dark outline, not by colour alone.
 * - The button and the count change at once, before the save comes back (`useOptimistic`). If
 *   the save fails they go back, and a short alert says so beside the button.
 * - Each press sends the state it asks for (`isHelpful`), never "toggle", so two quick presses
 *   or a request sent twice end where the founder left it. Next.js runs a page's Server Actions
 *   one after another, so the last press is the last word.
 * - The number is shown from 1 up, in a badge; a screen reader hears it in words. Who pressed the
 *   button is not known here or anywhere on the page.
 * - After a save, `onSaved` hands the saved state up to `FindHelpSearch`, which keeps it while
 *   a search hides the answer and shows it again. The page is not loaded again.
 *
 * A Client Component: it holds the pressed state and calls the Server Action. Its props are the
 * answer's opaque id and what the button shows; nothing else about the answer is sent for it.
 */

import { useOptimistic, useState, useTransition, type ReactElement } from 'react';

import { Icon, InlineMessage, Stack, VisuallyHidden } from '@/ui';

import { markAnswerHelpfulAction } from '../actions';
import { boardCopy } from '../copy';
import { withHelpfulPress, type ThisHelpedState } from '../this-helped';

import styles from './ThisHelpedButton.module.css';

/** Props of `ThisHelpedButton`. */
export interface ThisHelpedButtonProps {
  /** The answer's own id: opaque and random. */
  readonly answerId: string;
  /** Whether the founder's own mark is on the answer (as last saved). */
  readonly isMarkedByMe: boolean;
  /** How many founders have marked the answer (as last saved). */
  readonly count: number;
  /** Called with the answer's state as the save gave it back. */
  readonly onSaved: (answerId: string, saved: ThisHelpedState) => void;
}

/** What one save came to: the state to keep, or the message to show. */
type SaveOutcome =
  | { readonly ok: true; readonly saved: ThisHelpedState }
  | { readonly ok: false; readonly message: string };

/** Sends one press to the server and reads what came back. Never throws. */
async function saveHelpfulMark(answerId: string, isHelpful: boolean): Promise<SaveOutcome> {
  try {
    const result = await markAnswerHelpfulAction({ answerId, isHelpful });
    if (!result.ok) return { ok: false, message: result.error.message };
    return {
      ok: true,
      saved: { isMarkedByMe: result.value.isMarkedByMe, count: result.value.count },
    };
  } catch {
    // The request itself did not get through (offline, the server restarting).
    return { ok: false, message: boardCopy.errors.helpfulNotSaved };
  }
}

/** Renders the button, and the alert under it when a save failed. */
export function ThisHelpedButton({
  answerId,
  isMarkedByMe,
  count,
  onSaved,
}: ThisHelpedButtonProps): ReactElement {
  const [shown, showPress] = useOptimistic<ThisHelpedState, boolean>(
    { isMarkedByMe, count },
    withHelpfulPress,
  );
  const [, startSaving] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function press(): void {
    const isHelpful = !shown.isMarkedByMe;
    setErrorMessage(null);
    startSaving(async () => {
      showPress(isHelpful);
      const outcome = await saveHelpfulMark(answerId, isHelpful);
      // React 19: what is set after an await belongs to the transition only when wrapped again.
      startSaving(() => {
        if (outcome.ok) onSaved(answerId, outcome.saved);
        else setErrorMessage(outcome.message);
      });
    });
  }

  return (
    <Stack gap="1" align="end">
      <button
        type="button"
        className={styles.button}
        aria-pressed={shown.isMarkedByMe}
        onClick={press}
      >
        <Icon name="thumbs-up" />
        <span>{boardCopy.thisHelped}</span>
        {shown.count > 0 && (
          <>
            <span className={styles.count} aria-hidden="true">
              {shown.count}
            </span>
            <VisuallyHidden>{boardCopy.helpfulCountSpoken(shown.count)}</VisuallyHidden>
          </>
        )}
      </button>
      {errorMessage !== null && <InlineMessage tone="error">{errorMessage}</InlineMessage>}
    </Stack>
  );
}
