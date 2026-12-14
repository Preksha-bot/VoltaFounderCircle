/**
 * One other founder's shared blocker, as a card on "How can I help?" (spec 03 R24 to R26, B2).
 *
 * WHAT IT SHOWS, top to bottom: the headline; the topic, "Topic › Subtopic", bigger and bold;
 * the "Would help" line when the blocker has one; who posted it (a name and company only for a
 * blocker shared with a name: privacy rule 2); how long ago it was shared; "I can help"; and,
 * outside the "You've been there" group only, "I've been through this" (R26).
 *
 * Preksha 30 Nov: the topic was a small "[subtopic] · [founder]" line (spec 03 B2). It now has a
 * line of its own, with both names, as on the founder's own cards and in Find help; who posted
 * it is the small line under it.
 *
 * Not shown, because the card's data does not hold it: the blocker's wording, its original text,
 * and anything that says which founder or company an unnamed card belongs to.
 *
 * A Server Component. The one part with state is `./BeenThroughThisButton.tsx`.
 */

import type { ReactElement } from 'react';

import { Card, Inline, LinkButton, Stack, Text, TopicLabel } from '@/ui';

import { founderLine, sharedAgoLine } from '../card-lines';
import { boardCopy } from '../copy';
import { helpPageAddress } from '../network-addresses';
import type { SharedBlockerCard } from '../types';

import { BeenThroughThisButton } from './BeenThroughThisButton';

/** Props of `BoardCardItem`. */
export interface BoardCardItemProps {
  readonly card: SharedBlockerCard;
  /** True for a card in the "You've been there" group: it has no second button (R26). */
  readonly isBeenThere: boolean;
  /** The present instant, from `ctx.clock.now()`: what "Shared 2 days ago" is counted from. */
  readonly now: Date;
}

/**
 * Renders one board card as a list item.
 *
 * "I can help" is a link to the help feature's page for this blocker, where the reply or call
 * choice is made (spec 03 R14, R25; CONTRACTS section 7, position 1: opening it records
 * nothing).
 */
export function BoardCardItem({ card, isBeenThere, now }: BoardCardItemProps): ReactElement {
  return (
    <Card as="li" variant="item" heading={card.headline} headingLevel={3}>
      <Stack gap="2h">
        <Stack gap="1">
          <Text>
            <TopicLabel
              look="strong"
              broad={card.topic.broadName}
              specific={card.topic.specificName}
            />
          </Text>
          {card.wouldHelp !== null && (
            <Text size="sm" tone="soft">
              {boardCopy.wouldHelp(card.wouldHelp)}
            </Text>
          )}
          <Text size="xs" tone="muted">
            {founderLine(card.author)}
          </Text>
          <Text size="xs" tone="faint">
            {sharedAgoLine(card, now)}
          </Text>
        </Stack>
        <Inline gap="2">
          <LinkButton href={helpPageAddress(card.blockerId)} variant="primary" size="sm">
            {boardCopy.iCanHelp}
          </LinkButton>
          {!isBeenThere && <BeenThroughThisButton blockerId={card.blockerId} />}
        </Inline>
      </Stack>
    </Card>
  );
}
