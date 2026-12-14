/**
 * One shared "What helped?" line, as a card in Find help (spec 01 P-9, K-1).
 *
 * WHAT IT SHOWS: the line as the founder wrote it, the topic it is about ("Broad › Specific",
 * bigger and bold: Preksha 30 Nov), how long ago it was shared, and "This helped" with the number
 * of founders who pressed it (Preksha 30 Nov; ASSUMPTIONS F7). Not in the drafts: what an answer
 * shows beside its line. The topic is there because a search runs across topics; the age is
 * counted from a day, which is all an answer carries of when it was shared (G16).
 *
 * "This helped": a button on another company's answer (`ThisHelpedButton`); on an answer from
 * the founder's own company, the count as a line of text and no button (`HelpfulCountLine`).
 *
 * Not shown, because the answer's data does not hold it: who wrote it, their company, the
 * blocker it closed, and who pressed "This helped" (`FindHelpAnswer`; the drafts show no name
 * on an answer).
 *
 * No state of its own. It is rendered by `FindHelpSearch`, a Client Component, which holds what
 * a save gave back and passes it in as `helpful`.
 */

import type { ReactElement } from 'react';

import { Card, Inline, Stack, Text, TopicLabel } from '@/ui';

import { boardCopy } from '../copy';
import { sharedDayAgo } from '../shared-day';
import type { ThisHelpedState } from '../this-helped';
import type { AnswerHelpfulMarks, SharedAnswer } from '../types';

import { HelpfulCountLine } from './HelpfulCountLine';
import { ThisHelpedButton } from './ThisHelpedButton';

/** Props of `SharedAnswerItem`. */
export interface SharedAnswerItemProps {
  readonly answer: SharedAnswer;
  /** The answer's "This helped" marks, with what a save in this visit gave back. */
  readonly helpful: AnswerHelpfulMarks;
  /** Called with the answer's state once a press of "This helped" is saved. */
  readonly onHelpfulSaved: (answerId: string, saved: ThisHelpedState) => void;
  /** The present instant, from `ctx.clock.now()`: what "Shared 2 days ago" is counted from. */
  readonly now: Date;
}

/** Renders one answer as a list item. A founder typed the line, so its line breaks are kept. */
export function SharedAnswerItem({
  answer,
  helpful,
  onHelpfulSaved,
  now,
}: SharedAnswerItemProps): ReactElement {
  return (
    <Card as="li" variant="item">
      <Stack gap="1">
        <Text size="lg" preserveLineBreaks>
          {answer.whatHelped}
        </Text>
        <Text>
          <TopicLabel
            look="strong"
            broad={answer.topic.broadName}
            specific={answer.topic.specificName}
          />
        </Text>
        <Inline gap="2" justify="between">
          <Text size="xs" tone="faint">
            {boardCopy.sharedAgo(sharedDayAgo(answer.sharedOn, now))}
          </Text>
          {helpful.kind === 'can_mark' ? (
            <ThisHelpedButton
              answerId={answer.answerId}
              isMarkedByMe={helpful.isMarkedByMe}
              count={helpful.count}
              onSaved={onHelpfulSaved}
            />
          ) : (
            <HelpfulCountLine count={helpful.count} />
          )}
        </Inline>
      </Stack>
    </Card>
  );
}
