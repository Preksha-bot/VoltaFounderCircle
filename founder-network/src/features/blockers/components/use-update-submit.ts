/**
 * What the monthly form's two buttons do: the form's ONE button, "Next", and the last "Submit"
 * under the cards (connection C3; spec 01 B-8; spec 02 A5, D2; spec 08 S4, S6, S8 to S10;
 * ASSUMPTIONS B2, J3; Laura 20 Nov, L1). Since 27 Nov (Preksha) the form's button is "Next" even
 * with no new blocker: it then opens the step with no cards, and Submit is pressed there.
 *
 * Used by `UpdateWithBlockersForm` and by nothing else. It holds what a press leaves on the open
 * page: the host's answers as read from the form, whether the button was pressed, the message of
 * a request that failed, and whether a co-founder's update was kept. All of it is React state
 * (privacy rule 5): nothing is saved, logged, given an address or put in browser storage.
 *
 * A hook, so it runs in Client Components only.
 */

import { useState, useTransition } from 'react';

import { submitUpdateWithBlockersAction } from '../actions';
import { toNewBlockerInputs } from '../card-state';
import { errorCopy } from '../copy';
import {
  closingBlockerIds,
  hostAnswersOf,
  toStatusTapInputs,
  type BlockerBox,
  type StatusDraft,
} from '../form-state';
import type { NewBlockerInput } from '../types';

import { sendAction } from './send-action';
import type { BlockerCards } from './use-blocker-cards';

/** The monthly form as it stands when a button is pressed. */
export interface UpdateFormNow {
  /** The month of the update being written, `YYYY-MM`. */
  readonly updateMonth: string;
  /**
   * What the founder has picked on each blocker that is STILL open (`draftsOfOpenBlockers`): the
   * status taps of the save are built from these and from no other draft.
   */
  readonly drafts: readonly StatusDraft[];
  /** True when every blocker that needs a status for this update has one (spec 01 B-8). */
  readonly hasEveryTap: boolean;
  /** The "Anything new?" boxes on the form that hold text. */
  readonly filled: readonly BlockerBox[];
  /** The boxes and the cards of this form. */
  readonly cards: BlockerCards;
}

/** What `useUpdateSubmit` hands the monthly form. */
export interface UpdateSubmit {
  /** True once the form's button was pressed: a missing status is marked from then on. */
  readonly wasButtonPressed: boolean;
  /** The message of the preview or the save that failed last, or null. */
  readonly failure: string | null;
  /** True after a save that kept a co-founder's update for the month (J3; spec 08 S8). */
  readonly isCoFounderUpdateKept: boolean;
  /** True while a preview or a save is running. */
  readonly isWorking: boolean;
  /** The form's ONE button, "Next": opens the cards, or the step with none (B2). */
  readonly pressFormButton: (form: HTMLFormElement) => void;
  /** "Submit" under the cards: the last button (B2). */
  readonly pressLastSubmit: () => void;
  /** "Back" under the cards: returns to the form with everything typed still there. */
  readonly pressBack: () => void;
}

/** Runs the monthly form's "Next" and its one final save. */
export function useUpdateSubmit(form: UpdateFormNow): UpdateSubmit {
  const { updateMonth, drafts, hasEveryTap, filled, cards } = form;
  const [hostAnswers, setHostAnswers] = useState<Record<string, string>>({});
  const [wasButtonPressed, setWasButtonPressed] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [isCoFounderUpdateKept, setIsCoFounderUpdateKept] = useState(false);
  const [isWorking, startWork] = useTransition();

  /** Spec 08 S6: the ONE save, reached from the last "Submit" only. */
  async function save(
    updateAnswers: Record<string, string>,
    newBlockers: NewBlockerInput[],
  ): Promise<void> {
    const result = await sendAction(
      () =>
        submitUpdateWithBlockersAction({
          updateMonth,
          updateAnswers,
          statusTaps: toStatusTapInputs(drafts),
          newBlockers,
        }),
      errorCopy.saveFailed,
    );
    if (!result.ok) {
      setFailure(result.error.message);
      return;
    }
    // A recorded update redirects from the action. A result that comes back means the blockers
    // and statuses were saved and a co-founder's update for the month was kept (J3; S8).
    if (!result.value.updateWasRecorded) setIsCoFounderUpdateKept(true);
  }

  function pressFormButton(formElement: HTMLFormElement): void {
    setWasButtonPressed(true);
    setFailure(null);
    // Spec 01 B-8: the status tap is required before the form goes on. The server checks again.
    if (!hasEveryTap) return;
    const answers = hostAnswersOf(new FormData(formElement));
    setHostAnswers(answers);
    startWork(async () => {
      const refusal = await cards.requestCards(filled, closingBlockerIds(drafts));
      if (refusal !== null) setFailure(refusal.message);
    });
  }

  function pressLastSubmit(): void {
    if (cards.openCards === null) return;
    const newBlockers = toNewBlockerInputs(cards.openCards.previews);
    if (newBlockers === null) return;
    setFailure(null);
    startWork(() => save(hostAnswers, newBlockers));
  }

  function pressBack(): void {
    setFailure(null);
    cards.closeCards();
  }

  return {
    wasButtonPressed,
    failure,
    isCoFounderUpdateKept,
    isWorking,
    pressFormButton,
    pressLastSubmit,
    pressBack,
  };
}
