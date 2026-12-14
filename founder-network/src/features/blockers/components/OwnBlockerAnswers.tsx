/**
 * The best two answers on a founder's own blocker card (F4; spec 01 P-4; spec 03 R36, R37, B5;
 * U5).
 *
 * Under the label "Founders who solved this said:", each "What helped?" line bulleted with "·"
 * and in quotation marks, then "See all answers on this topic": a link that opens Find help with
 * the card's topic already filled in (R37).
 *
 * An answer carries no name and no company: `SharedAnswer` has no field for either. The card
 * renders this only when there is at least one answer (R38: with none, nothing extra at all).
 *
 * A Server Component.
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import type { SharedAnswer } from '@/features/board';
import { Stack, Text } from '@/ui';

import { findHelpAddress } from '../addresses';
import { ownBlockersCopy } from '../copy';

/** Props of `OwnBlockerAnswers`. */
export interface OwnBlockerAnswersProps {
  /** The specific topic of the card: what the link fills in. */
  readonly topicId: string;
  /** One or two answers on that topic, best first. Never empty. */
  readonly answers: readonly SharedAnswer[];
}

/** Renders the label, the one or two lines and the link into Find help. */
export function OwnBlockerAnswers({ topicId, answers }: OwnBlockerAnswersProps): ReactElement {
  return (
    <Stack gap="1h">
      <Text size="sm" tone="muted">
        {ownBlockersCopy.answersLabel}
      </Text>
      <Stack as="ul" gap="1">
        {answers.map((answer) => (
          <li key={answer.answerId}>
            <Text size="sm" tone="soft" preserveLineBreaks>
              {ownBlockersCopy.answerBullet} {ownBlockersCopy.quotedAnswer(answer.whatHelped)}
            </Text>
          </li>
        ))}
      </Stack>
      <Text size="sm">
        <Link href={findHelpAddress(topicId)}>{ownBlockersCopy.seeAllAnswers}</Link>
      </Text>
    </Stack>
  );
}
