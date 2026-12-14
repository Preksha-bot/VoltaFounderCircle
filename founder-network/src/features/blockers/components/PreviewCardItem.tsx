'use client';

/**
 * One preview card: the card a founder checks, edits and chooses an audience on before a new
 * blocker is posted (F3; spec 02 A6, B3, D4; ASSUMPTIONS B1, B3, B4, B9).
 *
 * Top to bottom, in the order of spec 02 B3: "New blocker n of total"; the topic with "Change",
 * in bold; the description (the drafts' "wording"); "We took out: …"; "Use my own words"; the
 * optional "Would help" line; "Tap any part to edit it."; then "Who sees this?" with three equal buttons, NONE
 * pre-selected (B1), the audience line and the what-happens-next line. The recognition warning
 * of B4 ("In a small community, someone may still recognise this.") was taken off the card on
 * 27 Nov at Preksha's request; the tidy step still works out `showsRecognitionWarning`.
 *
 * No headline (Preksha 30 Nov): the topic and subtopic say what the blocker is about, so the card
 * has no headline part, and "Wording" is labelled "Description". The headline the board and the
 * weekly email show is cut from the description when the blocker is posted (`card-state.ts`).
 *
 * The card the founder edits IS the card other founders will see: there is no second preview and
 * no "Share this" button (spec 02 A6.2). A choice can be changed until the last Submit (A6.15).
 * Nothing here saves: every change goes to the open page's state (privacy rule 5).
 *
 * B9: the first card of a box that held two problems carries "Keep as one blocker"; the one card
 * shown after that tap carries its undo. Each is one tap (spec 02 A2.2).
 */

import type { ReactElement } from 'react';

import type { TopicGroup } from '@/features/topics';
import { MAX_BLOCKER_TEXT_LENGTH, MAX_WOULD_HELP_LENGTH } from '@/lib/limits';
import { Button, Card, ChoiceGroup, Divider, InlineMessage, Stack, Text } from '@/ui';

import {
  canUseOwnWords,
  tookOutOf,
  withOwnWords,
  withSharingChoice,
  withWording,
  withWouldHelp,
  type CardDraft,
  type ShownCard,
} from '../card-state';
import { cardCopy, cardExtraCopy, SHARING_CHOICE_LABELS } from '../copy';
import type { SharingChoice } from '../types';
import { SHARING_CHOICES } from '../words';

import { CardTopicLine } from './CardTopicLine';
import { EditableText } from './EditableText';

/** The three who-sees-it buttons, in the card's order, each with the same weight (B1). */
const SHARING_OPTIONS = SHARING_CHOICES.map((choice) => ({
  value: choice,
  label: SHARING_CHOICE_LABELS[choice],
}));

/** Props of `PreviewCardItem`. */
export interface PreviewCardItemProps {
  readonly shown: ShownCard;
  /** This card's place among the cards on screen, from 1. */
  readonly position: number;
  /** How many cards are on screen. */
  readonly total: number;
  /** The list behind "Change", as the preview gave it. */
  readonly topicGroups: readonly TopicGroup[];
  /** True while a save is running: nothing on the card can be changed. */
  readonly isDisabled: boolean;
  /** Called with a card's id and the change to make to it. */
  readonly onChangeCard: (cardId: string, change: (card: CardDraft) => CardDraft) => void;
  /** B9: called to keep a box as one blocker (true) or show it as two again (false). */
  readonly onKeepAsOne: (boxId: string, isKeptAsOne: boolean) => void;
}

/** Renders one preview card as a list item. */
export function PreviewCardItem({
  shown,
  position,
  total,
  topicGroups,
  isDisabled,
  onChangeCard,
  onKeepAsOne,
}: PreviewCardItemProps): ReactElement {
  const { card, boxId, place } = shown;
  const tookOut = tookOutOf(card);
  const change = (make: (one: CardDraft) => CardDraft): void => onChangeCard(card.id, make);

  return (
    <Card
      as="li"
      heading={cardCopy.counter(position, total)}
      headingLevel={3}
      headingActions={
        place === 'first' || place === 'kept_as_one' ? (
          <Button
            variant="link"
            disabled={isDisabled}
            onClick={() => onKeepAsOne(boxId, place === 'first')}
          >
            {place === 'first' ? cardExtraCopy.keepAsOne : cardExtraCopy.splitAgain}
          </Button>
        ) : undefined
      }
    >
      <Stack gap="3">
        {place === 'first' && <InlineMessage>{cardExtraCopy.splitNote}</InlineMessage>}
        <CardTopicLine
          card={card}
          topicGroups={topicGroups}
          isDisabled={isDisabled}
          onChange={change}
        />
        <Stack gap="1">
          <EditableText
            label={cardExtraCopy.wordingLabel}
            value={card.wording}
            maxLength={MAX_BLOCKER_TEXT_LENGTH}
            look="wording"
            isMultiline
            isRequired
            isDisabled={isDisabled}
            onCommit={(text) => change((one) => withWording(one, text))}
          />
          {tookOut.length > 0 && (
            <Text size="sm" tone="muted">
              {cardCopy.tookOut(tookOut)}
            </Text>
          )}
          {canUseOwnWords(card) && (
            <div>
              <Button variant="link" disabled={isDisabled} onClick={() => change(withOwnWords)}>
                {cardCopy.useOwnWords}
              </Button>
            </div>
          )}
          {card.wouldHelp !== null && (
            <EditableText
              label={cardExtraCopy.wouldHelpLabel}
              value={card.wouldHelp}
              maxLength={MAX_WOULD_HELP_LENGTH}
              look="line"
              prefix={cardCopy.wouldHelpPrefix}
              isDisabled={isDisabled}
              onCommit={(text) => change((one) => withWouldHelp(one, text))}
            />
          )}
          <Text size="xs" tone="faint">
            {cardCopy.editHint}
          </Text>
        </Stack>
        <Divider />
        <ChoiceGroup<SharingChoice>
          legend={cardCopy.whoSeesThis}
          options={SHARING_OPTIONS}
          value={card.sharingChoice}
          disabled={isDisabled}
          onChange={(choice) => change((one) => withSharingChoice(one, choice))}
        />
        <Stack gap="1">
          <Text size="sm" tone="muted">
            {cardCopy.audienceLine}
          </Text>
          <Text size="sm" tone="muted">
            {cardCopy.nextLine}
          </Text>
        </Stack>
      </Stack>
    </Card>
  );
}
