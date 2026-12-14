/**
 * The two lists behind "Change" on a preview card, and the boxes "Something else" opens (spec 02
 * A3.4, A3.5; ASSUMPTIONS D2, D7; Preksha 30 Nov).
 *
 * "Topic" lists Laura's main topics, then "Something else". "Subtopic" lists the chosen topic's
 * subtopics, the offered new one first when there is one, then "Something else". "Something
 * else" opens a box: a topic of one's own (with an optional subtopic), or a subtopic of one's own
 * under the chosen topic.
 *
 * It holds no state and carries no directive of its own: it is rendered only inside
 * `CardTopicLine`, a Client Component, which keeps what is picked and typed and hands this
 * component the handlers.
 */

import type { ReactElement } from 'react';

import type { TidyTopicResult } from '@/features/tidy';
import type { TopicGroup } from '@/features/topics';
import { MAX_TOPIC_NAME_LENGTH } from '@/lib/limits';
import { Button, Inline, Select, Stack, TextInput } from '@/ui';

import { cardExtraCopy } from '../copy';
import {
  SOMETHING_ELSE_VALUE,
  subtopicOptions,
  topicOptions,
  withPickedTopic,
  type TopicPickerState,
  type TopicPickerWording,
} from '../topic-options';

/** Props of `CardTopicPicker`. */
export interface CardTopicPickerProps {
  /** What is picked and typed so far. */
  readonly picker: TopicPickerState;
  /** What the tidy step said about this card's topic: it may carry an offered new subtopic. */
  readonly result: TidyTopicResult;
  /** Laura's main list, grouped by topic, as the preview gave it. */
  readonly topicGroups: readonly TopicGroup[];
  /** The words of the two options that are not topics. */
  readonly wording: TopicPickerWording;
  /** True while a save is running. */
  readonly isDisabled: boolean;
  /** Called with the picker's next state on every pick and every keystroke. */
  readonly onPick: (next: TopicPickerState) => void;
  /** Called when "Done" is pressed: the lists close and the card keeps what was chosen. */
  readonly onClose: () => void;
}

/** Renders the "Topic" and "Subtopic" lists, the typed boxes when one is open, and "Done". */
export function CardTopicPicker({
  picker,
  result,
  topicGroups,
  wording,
  isDisabled,
  onPick,
  onClose,
}: CardTopicPickerProps): ReactElement {
  const subtopics = subtopicOptions(result, topicGroups, picker.topic, wording);
  const isTypingTopic = picker.topic === SOMETHING_ELSE_VALUE;
  const isTypingSubtopic = !isTypingTopic && picker.subtopic === SOMETHING_ELSE_VALUE;
  const typedSubtopicBox = {
    label: cardExtraCopy.typedSubtopicLabel,
    value: picker.typedSubtopic,
    maxLength: MAX_TOPIC_NAME_LENGTH,
    autoComplete: 'off',
    disabled: isDisabled,
    onChange: (event: { currentTarget: { value: string } }): void =>
      onPick({ ...picker, typedSubtopic: event.currentTarget.value }),
  };

  return (
    <Stack gap="2">
      <Inline gap="2" align="end">
        <Select
          label={cardExtraCopy.topicListLabel}
          value={picker.topic}
          emptyOptionLabel={picker.topic === '' ? cardExtraCopy.topicListEmptyOption : undefined}
          options={topicOptions(topicGroups, wording)}
          disabled={isDisabled}
          onChange={(event) => onPick(withPickedTopic(picker, event.currentTarget.value))}
        />
        {subtopics.length > 0 && (
          <Select
            label={cardExtraCopy.subtopicListLabel}
            value={picker.subtopic}
            emptyOptionLabel={
              picker.subtopic === '' ? cardExtraCopy.subtopicListEmptyOption : undefined
            }
            options={subtopics}
            disabled={isDisabled}
            onChange={(event) => onPick({ ...picker, subtopic: event.currentTarget.value })}
          />
        )}
      </Inline>
      {isTypingTopic && (
        <>
          <TextInput
            label={cardExtraCopy.typedTopicLabel}
            hint={cardExtraCopy.typedTopicHint}
            value={picker.typedTopic}
            maxLength={MAX_TOPIC_NAME_LENGTH}
            autoComplete="off"
            disabled={isDisabled}
            onChange={(event) => onPick({ ...picker, typedTopic: event.currentTarget.value })}
          />
          <TextInput {...typedSubtopicBox} optionalMark={cardExtraCopy.optional} />
        </>
      )}
      {isTypingSubtopic && (
        <TextInput {...typedSubtopicBox} hint={cardExtraCopy.typedSubtopicHint} />
      )}
      <div>
        <Button size="sm" disabled={isDisabled} onClick={onClose}>
          {cardExtraCopy.closeTopicList}
        </Button>
      </div>
    </Stack>
  );
}
