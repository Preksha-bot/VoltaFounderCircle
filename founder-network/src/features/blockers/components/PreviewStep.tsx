'use client';

/**
 * The cards step: one preview card per new blocker, then "Back" and the last "Submit" (spec 02
 * A5.3, A6.1, A6.15, B3 row 16; spec 08 S5, S8; ASSUMPTIONS B1, B2; Laura 20 Nov, L1).
 *
 * It opens on the same page as the form that "Next" was pressed on: never a pop-up, a modal, a
 * new window or an address of its own. "Back" returns to the form with everything typed still
 * there. "Submit" is the LAST button the founder presses: nothing is asked after it. It is
 * enabled only once every card on screen has a topic and one of the three choices; there is no
 * way round a card (spec 02 A5.11). On the monthly form a "Next" with no new blocker opens this
 * step with no cards: it then says so, and Submit is enabled at once (27 Nov, Preksha).
 *
 * "Submit" is `type="button"`: the step sits inside the form's own `<form>`, and Enter in a box
 * that is being edited must not submit anything.
 *
 * A failed save keeps every card and choice and shows the message; the founder presses again
 * (spec 08 S8, S10).
 */

import { useEffect, useRef, type ReactElement } from 'react';

import { Button, Inline, InlineMessage, Notice, SectionHeading, Stack, Text } from '@/ui';

import { areAllCardsFinished, shownCards, type CardDraft } from '../card-state';
import { cardExtraCopy, formCopy, formExtraCopy } from '../copy';

import { PreviewCardItem } from './PreviewCardItem';
import type { CardsOnPage } from './use-blocker-cards';

/** Props of `PreviewStep`. */
export interface PreviewStepProps {
  readonly cards: CardsOnPage;
  /**
   * True on the add-a-blocker page, whose save needs at least one card. False on the monthly
   * form: an update with no new blocker is still an update.
   */
  readonly needsACard: boolean;
  /** True while the save is running. */
  readonly isSaving: boolean;
  /** The message of a save that failed, or null. */
  readonly failure: string | null;
  readonly onChangeCard: (cardId: string, change: (card: CardDraft) => CardDraft) => void;
  readonly onKeepAsOne: (boxId: string, isKeptAsOne: boolean) => void;
  readonly onBack: () => void;
  /** Called by the last "Submit", only while it is enabled. */
  readonly onSubmit: () => void;
}

/** Renders the cards with "Back" and "Submit" under them. */
export function PreviewStep({
  cards,
  needsACard,
  isSaving,
  failure,
  onChangeCard,
  onKeepAsOne,
  onBack,
  onSubmit,
}: PreviewStepProps): ReactElement {
  const top = useRef<HTMLDivElement>(null);
  // The cards replace the form on the same page: bring their start into view and tell a screen
  // reader where it now is.
  useEffect(() => {
    top.current?.focus();
  }, []);

  const shown = shownCards(cards.previews);
  const hasEveryChoice = areAllCardsFinished(cards.previews);
  const canSubmit = hasEveryChoice && (shown.length > 0 || !needsACard);

  return (
    <div ref={top} tabIndex={-1}>
      <Stack gap="4">
        {shown.length > 0 || cards.notABlockerCount > 0 ? (
          <SectionHeading>{cardExtraCopy.cardsHeading}</SectionHeading>
        ) : (
          <Text>{cardExtraCopy.noNewBlockers}</Text>
        )}
        {cards.notABlockerCount > 0 && (
          <Notice>{cardExtraCopy.notABlocker(cards.notABlockerCount)}</Notice>
        )}
        {shown.length > 0 && (
          <Stack as="ol" gap="4">
            {shown.map((one, index) => (
              <PreviewCardItem
                key={one.card.id}
                shown={one}
                position={index + 1}
                total={shown.length}
                topicGroups={cards.topicGroups}
                isDisabled={isSaving}
                onChangeCard={onChangeCard}
                onKeepAsOne={onKeepAsOne}
              />
            ))}
          </Stack>
        )}
        {failure !== null && <Notice tone="error">{failure}</Notice>}
        <Stack gap="2">
          <Inline gap="2">
            <Button disabled={isSaving} onClick={onBack}>
              {formCopy.back}
            </Button>
            <Button
              variant="primary"
              disabled={!canSubmit}
              pending={isSaving}
              pendingLabel={formExtraCopy.working}
              onClick={onSubmit}
            >
              {formCopy.submit}
            </Button>
          </Inline>
          {!hasEveryChoice && <InlineMessage>{cardExtraCopy.choicesNeeded}</InlineMessage>}
        </Stack>
      </Stack>
    </div>
  );
}
