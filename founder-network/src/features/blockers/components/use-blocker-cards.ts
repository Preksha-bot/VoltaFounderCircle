/**
 * The state both forms share between typing a new blocker and the last Submit: the "Anything
 * new?" boxes and the preview cards made from them (spec 02 A1, A5, A6, D2; spec 08 S4, S5, S9;
 * ASSUMPTIONS B1, B2, B9; Laura 20 Nov, L1).
 *
 * Used by the monthly form (`UpdateWithBlockersForm`) and by the add-a-blocker page
 * (`AddBlockerForm`). Everything here is React state of the open page: nothing is saved, logged,
 * given an address or put in browser storage (privacy rule 5; spec 08 S5). Closing the page
 * loses it, which is the rule (spec 02 A5.6, A5.7).
 *
 * A hook, so it runs in Client Components only.
 */

import { useState } from 'react';

import type { TopicGroup } from '@/features/topics';
import type { ActionError } from '@/lib/action-result';

import { previewBlockersAction } from '../actions';
import {
  toBoxPreviews,
  withCard,
  withKeptAsOne,
  type BoxPreview,
  type CardDraft,
} from '../card-state';
import { errorCopy } from '../copy';
import { newBlockerBox, withBoxText, type BlockerBox } from '../form-state';

import { makePageId } from './page-ids';
import { sendAction } from './send-action';

/** The cards on the open page, with what they were made from. */
export interface CardsOnPage {
  readonly previews: readonly BoxPreview[];
  /** The list behind "Change". */
  readonly topicGroups: readonly TopicGroup[];
  /** How many boxes the tidy step read as "nothing to share": they got no card (spec 06 B1). */
  readonly notABlockerCount: number;
  /** The boxes and closing blockers the cards were made from, as one comparable string. */
  readonly madeFrom: string;
}

/** What `useBlockerCards` hands a form. */
export interface BlockerCards {
  /** Every "Anything new?" box, in order. Starts as one empty box (spec 02 A1.1). */
  readonly boxes: readonly BlockerBox[];
  /** The cards while they are open, or null while the form is showing. */
  readonly openCards: CardsOnPage | null;
  readonly changeBoxText: (boxId: string, text: string) => void;
  /** Spec 02 A1.3: opens one more box. */
  readonly addBox: () => void;
  /**
   * "Next": asks for the preview of the filled boxes and opens the cards. Saves nothing (spec 08
   * S4). With no filled box it opens the step with no cards and asks nothing: there is nothing to
   * tidy, and the update is still submitted from that step (27 Nov, Preksha).
   *
   * @returns the refusal to show, or null once the cards are open.
   */
  readonly requestCards: (
    filled: readonly BlockerBox[],
    closingBlockerIds: readonly string[],
  ) => Promise<ActionError | null>;
  /** "Back": returns to the form. What was typed is still there (spec 02 B3, row 16). */
  readonly closeCards: () => void;
  readonly changeCard: (cardId: string, change: (card: CardDraft) => CardDraft) => void;
  /** B9: keeps a box as one blocker, or shows it as two again. */
  readonly keepAsOne: (boxId: string, isKeptAsOne: boolean) => void;
}

/** What a set of cards was made from: the same string means the same request. */
function requestKey(filled: readonly BlockerBox[], closingBlockerIds: readonly string[]): string {
  return JSON.stringify([
    filled.map((box) => [box.boxId, box.text]),
    [...closingBlockerIds].sort(),
  ]);
}

/**
 * Holds the boxes and the cards of one form.
 *
 * Not in the drafts: "Back" and then "Next" with nothing changed shows the same cards again,
 * edits and choices kept, instead of asking the tidy step a second time. Any change to a box, or
 * to which blockers are being closed, makes new cards.
 */
export function useBlockerCards(): BlockerCards {
  const [boxes, setBoxes] = useState<readonly BlockerBox[]>(() => [newBlockerBox(makePageId)]);
  const [cards, setCards] = useState<CardsOnPage | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  async function requestCards(
    filled: readonly BlockerBox[],
    closingBlockerIds: readonly string[],
  ): Promise<ActionError | null> {
    const madeFrom = requestKey(filled, closingBlockerIds);
    if (cards !== null && cards.madeFrom === madeFrom) {
      setIsOpen(true);
      return null;
    }
    if (filled.length === 0) {
      setCards({ previews: [], topicGroups: [], notABlockerCount: 0, madeFrom });
      setIsOpen(true);
      return null;
    }
    const result = await sendAction(
      () =>
        previewBlockersAction({
          boxes: filled.map((box) => ({ boxId: box.boxId, text: box.text })),
          closingBlockerIds: [...closingBlockerIds],
        }),
      errorCopy.previewFailed,
    );
    if (!result.ok) return result.error;
    setCards({
      previews: toBoxPreviews(result.value.cards, filled),
      topicGroups: result.value.topicGroups,
      notABlockerCount: result.value.notABlockerBoxIds.length,
      madeFrom,
    });
    setIsOpen(true);
    return null;
  }

  function changePreviews(change: (previews: readonly BoxPreview[]) => BoxPreview[]): void {
    setCards((current) =>
      current === null ? null : { ...current, previews: change(current.previews) },
    );
  }

  return {
    boxes,
    openCards: isOpen ? cards : null,
    changeBoxText: (boxId, text) => setBoxes((current) => withBoxText(current, boxId, text)),
    addBox: () => setBoxes((current) => [...current, newBlockerBox(makePageId)]),
    requestCards,
    closeCards: () => setIsOpen(false),
    changeCard: (cardId, change) =>
      changePreviews((previews) => withCard(previews, cardId, change)),
    keepAsOne: (boxId, isKeptAsOne) =>
      changePreviews((previews) => withKeptAsOne(previews, boxId, isKeptAsOne)),
  };
}
