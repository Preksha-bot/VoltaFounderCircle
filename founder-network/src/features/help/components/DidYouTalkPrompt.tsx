/**
 * "Did you and … talk?" with its four one-tap answers (spec 04 C21 to C23; ASSUMPTIONS G10).
 *
 * WHERE IT GOES: the blockers feature's `NetworkDashboardCard` renders one for each question in
 * its view (spec 04 C22: the question shows on the asker's dashboard card), and the help
 * feature's own `RepliesAndOffersPanel` uses it under a call offer.
 *
 * WHAT IT RENDERS: the blocker's headline as context, the question with the helper's first name,
 * and four buttons in this order: "Yes, it helped", "Yes", "Not yet", "It didn't happen". One
 * tap saves through the help feature's own Server Action (`answerDidYouTalk`); no confirm. After
 * a final answer the prompt is replaced by one plain line. A failed tap keeps the buttons and
 * shows the message.
 *
 * The question is asked only of the founder who posted the blocker (spec 04 C21, C24; G15): the
 * service builds a `DidYouTalkQuestion` for nobody else, and the Server Action refuses anyone
 * else.
 *
 * A Server Component around a small Client Component for the buttons.
 */

import type { ReactNode } from 'react';

import { Stack, Text } from '@/ui';

import type { DidYouTalkQuestion } from '../types';

import { DidYouTalkButtons } from './DidYouTalkButtons';

/** Props of `DidYouTalkPrompt`. */
export interface DidYouTalkPromptProps {
  /** One entry of `listMyDidYouTalkQuestions(ctx)`. */
  readonly question: DidYouTalkQuestion;
}

/** Renders one "Did you and … talk?" question for the asker. */
export function DidYouTalkPrompt({ question }: DidYouTalkPromptProps): ReactNode {
  return (
    <Stack gap="1h">
      <Text size="sm" tone="muted">
        {question.headline}
      </Text>
      <DidYouTalkButtons
        offerId={question.offerId}
        helperFirstName={question.helperFirstName}
        answer={question.currentAnswer}
      />
    </Stack>
  );
}
