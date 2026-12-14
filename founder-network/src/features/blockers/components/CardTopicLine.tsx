'use client';

/**
 * The topic of a preview card, with "Change" (spec 02 A3.2 to A3.5, A4.4, A4.9, B2; spec 06 B1;
 * ASSUMPTIONS B5, D2, D7; Preksha 30 Nov).
 *
 * - When the tidy step placed the blocker: "Topic: Topic › Subtopic · Change", the topic and
 *   subtopic in bold (30 Nov: the card has no headline). If the label is right there is nothing
 *   to do (A3.2).
 * - When it offered a new subtopic: the same line, marked "New subtopic" (A4.4). Nothing is added
 *   to the shared list until the final Submit, and nothing at all if the founder changes it.
 * - When it was not sure: "Topic: pick one", with its best guesses, at most three, as buttons
 *   and a way to the lists (A3.5). The card cannot be finished until a topic is chosen.
 * - "Change" opens TWO lists (30 Nov), "Topic" and "Subtopic", each ending in "Something else",
 *   which opens a box to type one's own (`CardTopicPicker`). What is typed is the blocker's
 *   heading at once; it waits off the main list for Volta staff, and the server checks that it
 *   names nobody.
 *
 * What is picked and typed lives in this component while the lists are open; the card holds the
 * topic it adds up to, or none while it is not complete (`chosenTopicOf`).
 */

import { useState, type ReactElement } from 'react';

import type { TopicGroup } from '@/features/topics';
import { Badge, Button, Inline, Stack, Text, TopicLabel } from '@/ui';

import { topicLabelOf, withChosenTopic, withListedTopic, type CardDraft } from '../card-state';
import { cardCopy, cardExtraCopy } from '../copy';
import {
  chosenTopicOf,
  pickerStateOf,
  SOMETHING_ELSE_VALUE,
  type TopicPickerState,
  type TopicPickerWording,
} from '../topic-options';

import { CardTopicPicker } from './CardTopicPicker';

/** Props of `CardTopicLine`. */
export interface CardTopicLineProps {
  readonly card: CardDraft;
  /** Laura's main list, grouped by topic, as the preview gave it. */
  readonly topicGroups: readonly TopicGroup[];
  /** True while a save is running. */
  readonly isDisabled: boolean;
  /** Called with the change to make to this card. */
  readonly onChange: (change: (card: CardDraft) => CardDraft) => void;
}

const PICKER_WORDING: TopicPickerWording = {
  somethingElse: cardExtraCopy.somethingElse,
  offeredSubtopic: cardExtraCopy.offeredSubtopic,
};

/** Renders a card's topic label, its guesses when there is no topic yet, and the two lists. */
export function CardTopicLine({
  card,
  topicGroups,
  isDisabled,
  onChange,
}: CardTopicLineProps): ReactElement {
  const result = card.tidied.topic;
  const [picker, setPicker] = useState<TopicPickerState>(() =>
    pickerStateOf(card.topic, result, topicGroups),
  );
  // A card placed in "Something else" opens on its box: there is a topic to type.
  const [isListOpen, setIsListOpen] = useState(
    () => card.topic === null && picker.topic === SOMETHING_ELSE_VALUE,
  );
  const label = topicLabelOf(card, topicGroups);
  const guesses = result.kind === 'not_sure' ? result.guesses : [];

  function pick(next: TopicPickerState): void {
    setPicker(next);
    onChange((one) => withChosenTopic(one, chosenTopicOf(next, one.tidied.topic, topicGroups)));
  }

  function openLists(): void {
    setPicker(pickerStateOf(card.topic, result, topicGroups));
    setIsListOpen(true);
  }

  return (
    <Stack gap="2">
      <Inline gap="1h" align="baseline">
        {label.kind === 'pick_one' ? (
          <Text as="span" size="sm" weight="semibold">
            {cardCopy.pickOne}
          </Text>
        ) : (
          <>
            <Text as="span" size="sm" tone="soft">
              {cardCopy.topicPrefix}{' '}
              <TopicLabel
                look="strong"
                broad={label.topic.broadName}
                specific={label.topic.specificName}
              />
            </Text>
            {label.kind === 'new' && (
              <Badge tone="outline">
                {label.isNewTopic ? cardExtraCopy.newTopic : cardExtraCopy.newSubtopic}
              </Badge>
            )}
            <Text as="span" size="sm" tone="faint">
              {cardCopy.topicSeparator}
            </Text>
            {!isListOpen && (
              <Button variant="link" disabled={isDisabled} onClick={openLists}>
                {cardCopy.change}
              </Button>
            )}
          </>
        )}
      </Inline>
      {label.kind === 'pick_one' && !isListOpen && (
        <Inline gap="2">
          {guesses.map((guess) => (
            <Button
              key={guess.id}
              size="sm"
              disabled={isDisabled}
              onClick={() => onChange((one) => withListedTopic(one, guess.id))}
            >
              {cardCopy.topicName(guess.broadName, guess.specificName)}
            </Button>
          ))}
          <Button variant="link" disabled={isDisabled} onClick={openLists}>
            {cardExtraCopy.allTopics}
          </Button>
        </Inline>
      )}
      {isListOpen && (
        <CardTopicPicker
          picker={picker}
          result={result}
          topicGroups={topicGroups}
          wording={PICKER_WORDING}
          isDisabled={isDisabled}
          onPick={pick}
          onClose={() => setIsListOpen(false)}
        />
      )}
    </Stack>
  );
}
