'use client';

/**
 * The one question "Did you and … talk?" and its four one-tap answers (spec 04 C21 to C25;
 * ASSUMPTIONS G10, H4).
 *
 * One tap saves; there is no confirm (phase2-code-standards, section 5). What it shows:
 * - no answer yet: the question and the four buttons, in the drafts' order;
 * - "Not yet": the same, with a line saying what was answered, because the question stays open
 *   and is asked once more (G10);
 * - a final answer: one plain line, with "Change" beside it, because a signed-in founder may
 *   change an answer (H4).
 * A failed tap keeps the buttons and shows the message.
 *
 * A Client Component because it holds the tap. Its props are ids, a first name and the answer on
 * record: all of it is already the asker's own (G15).
 */

import { useState, useTransition, type ReactElement } from 'react';

import { Button, Inline, InlineMessage, Stack, Text } from '@/ui';

import { answerDidYouTalkAction } from '../actions';
import { helpCopy } from '../copy';
import { DID_TALK_ANSWERS, type DidTalkAnswer } from '../types';

import { sendAction } from './browser-helpers';

/** Props of `DidYouTalkButtons`. */
export interface DidYouTalkButtonsProps {
  /** The call offer the question is about. */
  readonly offerId: string;
  /** The helper's first name, for the question's wording. */
  readonly helperFirstName: string;
  /** The answer on record when the page was rendered, or null. */
  readonly answer: DidTalkAnswer | null;
}

/** "Not yet" leaves the question open (G10); the three others close it. */
function isFinal(answer: DidTalkAnswer | null): boolean {
  return answer !== null && answer !== 'not_yet';
}

/** Renders the question for one call offer, or the line that replaces it once answered. */
export function DidYouTalkButtons({
  offerId,
  helperFirstName,
  answer,
}: DidYouTalkButtonsProps): ReactElement {
  const [savedAnswer, setSavedAnswer] = useState<DidTalkAnswer | null>(null);
  const [isChanging, setIsChanging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  // What this page saved last wins over what it was rendered with.
  const currentAnswer = savedAnswer ?? answer;

  function tap(chosen: DidTalkAnswer): void {
    setErrorMessage(null);
    startSaving(async () => {
      const result = await sendAction(() => answerDidYouTalkAction({ offerId, answer: chosen }));
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      setSavedAnswer(result.value);
      setIsChanging(false);
    });
  }

  if (currentAnswer !== null && isFinal(currentAnswer) && !isChanging) {
    return (
      <Inline gap="2">
        <InlineMessage tone="success">
          {helpCopy.didTalkAnswered(helpCopy.didTalkAnswers[currentAnswer])}
        </InlineMessage>
        <Button variant="link" size="sm" onClick={() => setIsChanging(true)}>
          {helpCopy.change}
        </Button>
      </Inline>
    );
  }

  return (
    <Stack gap="2">
      <Text weight="medium">{helpCopy.didYouTalk(helperFirstName)}</Text>
      <Inline gap="2">
        {DID_TALK_ANSWERS.map((option) => (
          <Button key={option} size="sm" onClick={() => tap(option)} disabled={isSaving}>
            {helpCopy.didTalkAnswers[option]}
          </Button>
        ))}
      </Inline>
      {isSaving && <InlineMessage>{helpCopy.saving}</InlineMessage>}
      {currentAnswer !== null && !isSaving && (
        <InlineMessage>
          {helpCopy.didTalkAnswered(helpCopy.didTalkAnswers[currentAnswer])}
        </InlineMessage>
      )}
      {errorMessage !== null && <InlineMessage tone="error">{errorMessage}</InlineMessage>}
    </Stack>
  );
}
