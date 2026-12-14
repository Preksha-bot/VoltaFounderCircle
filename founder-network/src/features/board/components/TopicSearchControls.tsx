'use client';

/**
 * The search box and the Topic and Subtopic lists above Find help's answers and the "How can I
 * help?" board (Preksha, 30 Nov). They filter as the founder types or picks: no button, no page
 * load, no request made (`../topic-search.ts`). Find help also writes its search into the
 * address, so its words reach the server at the next page load (`./use-find-help-search.ts`).
 *
 * - The box's words are matched against what each tab searches (`searchLabel` says what).
 * - "Topic" lists the topics the items use, "All topics" first. "Subtopic" lists the picked
 *   topic's subtopics, "All subtopics" first, and is off until a topic is picked. Picking another
 *   topic puts the subtopic back to "All subtopics".
 * - Enter in the box submits nothing: the results are already on screen.
 *
 * Controlled: the tab's own component holds the query and the selection. A Client Component
 * because it calls back on every change.
 */

import type { FormEvent, ReactElement } from 'react';

import { Select, TextInput } from '@/ui';

import { boardCopy } from '../copy';
import { MAX_SEARCH_WORDS_LENGTH, type TopicChoice, type TopicSelection } from '../topic-search';

import styles from './TopicSearchControls.module.css';

/** Props of `TopicSearchControls`. */
export interface TopicSearchControlsProps {
  /** The box's label: what the box searches. */
  readonly searchLabel: string;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  /** The Topic and Subtopic lists' choices (`topicChoicesOf`). */
  readonly choices: readonly TopicChoice[];
  readonly selection: TopicSelection;
  readonly onSelectionChange: (selection: TopicSelection) => void;
}

function submitNothing(event: FormEvent<HTMLFormElement>): void {
  event.preventDefault();
}

/** Renders the box and the two lists, side by side from 760px, one under another below. */
export function TopicSearchControls({
  searchLabel,
  query,
  onQueryChange,
  choices,
  selection,
  onSelectionChange,
}: TopicSearchControlsProps): ReactElement {
  const picked = choices.find((choice) => choice.topicName === selection.topicName);
  return (
    <form role="search" className={styles.form} onSubmit={submitNothing}>
      <TextInput
        label={searchLabel}
        type="search"
        value={query}
        maxLength={MAX_SEARCH_WORDS_LENGTH}
        autoComplete="off"
        onChange={(event) => onQueryChange(event.currentTarget.value)}
      />
      <Select
        label={boardCopy.topicFilterLabel}
        value={selection.topicName}
        emptyOptionLabel={boardCopy.allTopics}
        options={choices.map((choice) => ({ value: choice.topicName, label: choice.topicName }))}
        onChange={(event) =>
          onSelectionChange({ topicName: event.currentTarget.value, subtopicId: '' })
        }
      />
      <Select
        label={boardCopy.subtopicFilterLabel}
        value={selection.subtopicId}
        emptyOptionLabel={boardCopy.allSubtopics}
        options={(picked?.subtopics ?? []).map((subtopic) => ({
          value: subtopic.id,
          label: subtopic.name,
        }))}
        disabled={picked === undefined}
        onChange={(event) =>
          onSelectionChange({ ...selection, subtopicId: event.currentTarget.value })
        }
      />
    </form>
  );
}
