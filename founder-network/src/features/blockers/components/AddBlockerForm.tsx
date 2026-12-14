'use client';

/**
 * Adding a blocker during the month: the box, "Next", the cards and the last "Submit" (F1, F3;
 * spec 01 B-1; spec 02 A1.8, A4.8, A5.5, A6; spec 08 S4, S8, S9; ASSUMPTIONS B1, B2, B10; Laura
 * 20 Nov, L1).
 *
 * The same box and the same cards as the monthly form, with no update around them:
 * - the button is always "Next": this page only ever adds a blocker. It saves nothing; it asks
 *   for the preview and opens the cards on the same page, with "Back";
 * - "Submit" under the cards is the last button. It posts every finished card in ONE save, all
 *   or nothing, and the action then redirects to the network page, where the new blocker's card
 *   sits at the top;
 * - a blocker whose card was left without a choice is shown nowhere and saved nowhere (A5.5):
 *   the box and the cards are React state of this component only (privacy rule 5);
 * - at the cap of 4 open blockers the cap message stands in place of the box (A1.7).
 *
 * Ids are made here once, so a second press makes no copy; a failed save keeps the cards and
 * shows the message.
 */

import { useState, useTransition, type ReactElement } from 'react';

import { Button, Notice, Stack } from '@/ui';

import { postBlockerAction } from '../actions';
import { toNewBlockerInputs } from '../card-state';
import { errorCopy, formCopy, formExtraCopy } from '../copy';
import { filledBoxes } from '../form-state';
import type { BlockerSlots } from '../types';

import { NewBlockerBoxes } from './NewBlockerBoxes';
import { PreviewStep } from './PreviewStep';
import { sendAction } from './send-action';
import { useBlockerCards } from './use-blocker-cards';

/** Props of `AddBlockerForm`. */
export interface AddBlockerFormProps {
  /** The company's cap as `getAddBlockerPage` counted it (B10). */
  readonly slots: BlockerSlots;
}

/** Renders the add-a-blocker form and runs its "Next" and its last "Submit". */
export function AddBlockerForm({ slots }: AddBlockerFormProps): ReactElement {
  const cards = useBlockerCards();
  const [failure, setFailure] = useState<string | null>(null);
  const [isWorking, startWork] = useTransition();

  const boxesOnForm = cards.boxes.slice(0, slots.remaining);
  const filled = filledBoxes(boxesOnForm);
  const isCardsOpen = cards.openCards !== null;

  /** "Next": the preview. Saves nothing (spec 08 S4). */
  function pressNext(): void {
    if (filled.length === 0) return;
    setFailure(null);
    startWork(async () => {
      const refusal = await cards.requestCards(filled, []);
      if (refusal !== null) setFailure(refusal.message);
    });
  }

  /** "Submit" under the cards: every finished card in one save (spec 02 A5.5). */
  function pressLastSubmit(): void {
    if (cards.openCards === null) return;
    const blockers = toNewBlockerInputs(cards.openCards.previews);
    if (blockers === null || blockers.length === 0) return;
    setFailure(null);
    startWork(async () => {
      const result = await sendAction(() => postBlockerAction({ blockers }), errorCopy.saveFailed);
      // A save that worked redirects from the action, so only a refusal comes back here.
      if (!result.ok) setFailure(result.error.message);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!isCardsOpen && !isWorking) pressNext();
      }}
    >
      <div hidden={isCardsOpen}>
        <Stack gap="4">
          <NewBlockerBoxes
            boxes={boxesOnForm}
            freeSlots={slots.remaining}
            isDisabled={isWorking}
            onChangeText={cards.changeBoxText}
            onAddBox={cards.addBox}
          />
          {failure !== null && !isCardsOpen && <Notice tone="error">{failure}</Notice>}
          {slots.remaining > 0 && (
            <div>
              <Button
                variant="primary"
                type="submit"
                disabled={filled.length === 0}
                pending={isWorking && !isCardsOpen}
                pendingLabel={formExtraCopy.working}
              >
                {formCopy.next}
              </Button>
            </div>
          )}
        </Stack>
      </div>
      {cards.openCards !== null && (
        <PreviewStep
          cards={cards.openCards}
          needsACard
          isSaving={isWorking}
          failure={failure}
          onChangeCard={cards.changeCard}
          onKeepAsOne={cards.keepAsOne}
          onBack={() => {
            setFailure(null);
            cards.closeCards();
          }}
          onSubmit={pressLastSubmit}
        />
      )}
    </form>
  );
}
