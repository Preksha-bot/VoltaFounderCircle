/**
 * One of the founder's company's open blockers, as a card at the top of the network page (spec 01
 * P-2, P-4, b.1; spec 03 B4, B5, R36 to R44; ASSUMPTIONS B12, E11, F4).
 *
 * Top to bottom, as the wireframe has it: "Your blocker · Broad › Specific"; who sees it, with
 * "Open" at the right; the headline; where it stands; when it was shared. Then, only when the
 * topic has shared answers, the best two (folded to one line on all but the newest card when
 * there are three or four cards: R44).
 *
 * B20 (Preksha 11 Dec): the topic, the subtopic and who sees it are at body size, bold and
 * italic, in the main text colour. (On 30 Nov the topic alone was made bigger and bold.) The
 * card shows the headline and never the description, so nothing is said twice here.
 *
 * "Open" is a link to the blocker's own page. There is no edit control and no way to change who
 * sees the blocker (B12).
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { Card, Inline, LinkButton, Stack, Text, TopicLabel } from '@/ui';

import { myBlockerAddress } from '../addresses';
import { ownBlockersCopy, pagesCopy, SHARING_STATE_LABELS } from '../copy';
import { postedAgoLine, standingLine } from '../own-blocker-lines';
import type { MyOpenBlockerCard } from '../types';

import { FoldedAnswers } from './FoldedAnswers';
import styles from './OwnBlocker.module.css';
import { OwnBlockerAnswers } from './OwnBlockerAnswers';

/** Props of `OwnBlockerCard`. */
export interface OwnBlockerCardProps {
  readonly card: MyOpenBlockerCard;
  /** Spec 03 R44: true when this card's answers show as one line until tapped. */
  readonly isAnswersFolded: boolean;
  /** The instant the section was loaded: what "Shared today" is counted from. */
  readonly now: Date;
}

/** Renders one own-blocker card as a list item. */
export function OwnBlockerCard({ card, isAnswersFolded, now }: OwnBlockerCardProps): ReactElement {
  const answers =
    card.bestAnswers.length > 0 ? (
      <OwnBlockerAnswers topicId={card.topic.id} answers={card.bestAnswers} />
    ) : null;

  return (
    <Card as="li" variant="quiet">
      <Stack gap="2">
        <Inline justify="between" align="start" wrap={false}>
          <Stack gap="1">
            <Text size="xs" tone="muted">
              {ownBlockersCopy.cardLabel} {ownBlockersCopy.cardLabelSeparator}{' '}
              <span className={styles.topLine}>
                <TopicLabel broad={card.topic.broadName} specific={card.topic.specificName} />
              </span>
            </Text>
            <p className={styles.topLine}>{SHARING_STATE_LABELS[card.sharingChoice]}</p>
          </Stack>
          <LinkButton
            href={myBlockerAddress(card.blockerId)}
            size="sm"
            ariaLabel={pagesCopy.openLabel(card.headline)}
          >
            {ownBlockersCopy.open}
          </LinkButton>
        </Inline>
        <Text size="lg" weight="medium">
          {card.headline}
        </Text>
        <Text size="sm" tone="soft">
          {standingLine(card.standing)}
        </Text>
        <Text size="xs" tone="faint">
          {postedAgoLine(card, now)}
        </Text>
        {answers !== null && isAnswersFolded && (
          <FoldedAnswers answerCount={card.bestAnswers.length}>{answers}</FoldedAnswers>
        )}
        {answers !== null && !isAnswersFolded && answers}
      </Stack>
    </Card>
  );
}
