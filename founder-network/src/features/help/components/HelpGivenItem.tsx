/**
 * One reply or call offer the signed-in founder sent, as an entry of "Help you've given"
 * (Preksha, 30 Nov; ASSUMPTIONS G19, G2, G7; privacy rule 2).
 *
 * Top to bottom: the blocker's headline as it was shared; its topic, "Topic › Subtopic", bigger
 * and bold as on every card; who posted it (a name and company only for a blocker shared with a
 * name, otherwise "a founder (name not shared)"); "Your reply" with its words, or "Your call
 * offer" with how to book, or the line saying when they were deleted (spec 08 P2); when it was
 * sent; and where it stands ("It helped", "Still open", "Closed"), with "Open" to the blocker's
 * help page while the blocker is open.
 *
 * Not shown, because the entry does not hold it: the blocker's original text, the founder's name
 * on a blocker shared without one, and anyone else's reply or offer.
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { timeAgo } from '@/lib/format';
import { Badge, Card, Inline, LinkButton, Stack, Text, TopicLabel, type BadgeTone } from '@/ui';

import { helpPageAddress } from '../addresses';
import { authorLine } from '../author-line';
import { HELP_GIVEN_OUTCOME_LABELS, helpCopy } from '../copy';
import type { HelpGivenEntry, HelpGivenOutcome } from '../types';

import { CallOfferContentBlock } from './CallOfferContentBlock';
import { HelpTextBlock } from './HelpTextBlock';

/** Props of `HelpGivenItem`. */
export interface HelpGivenItemProps {
  readonly entry: HelpGivenEntry;
  /** The present instant, from `ctx.clock.now()`: what "Sent 2 days ago" is counted from. */
  readonly now: Date;
}

/** The colour of each outcome. The words carry the meaning; the colour only repeats it. */
const OUTCOME_TONES: Readonly<Record<HelpGivenOutcome, BadgeTone>> = {
  helped: 'success',
  still_open: 'neutral',
  closed: 'outline',
};

/** What was sent: the reply's words, or what the call offer says. */
function sentHelp(entry: HelpGivenEntry): ReactElement {
  return entry.kind === 'reply' ? (
    <HelpTextBlock text={entry.text} />
  ) : (
    <CallOfferContentBlock content={entry.content} />
  );
}

/** Renders one entry of the list as a list item. */
export function HelpGivenItem({ entry, now }: HelpGivenItemProps): ReactElement {
  const { blocker } = entry;
  return (
    <Card as="li" variant="item" heading={blocker.headline} headingLevel={2}>
      <Stack gap="2h">
        <Stack gap="1">
          <Text>
            <TopicLabel
              look="strong"
              broad={blocker.topic.broadName}
              specific={blocker.topic.specificName}
            />
          </Text>
          <Text size="xs" tone="muted">
            {authorLine(blocker.author)}
          </Text>
        </Stack>
        <Stack gap="1">
          <Text size="sm" weight="medium">
            {entry.kind === 'reply' ? helpCopy.yourReply : helpCopy.yourCallOffer}
          </Text>
          {sentHelp(entry)}
          <Text size="xs" tone="faint">
            {helpCopy.sentAgo(timeAgo(entry.sentAt, now))}
          </Text>
        </Stack>
        <Inline justify="between">
          <Badge tone={OUTCOME_TONES[entry.outcome]}>
            {HELP_GIVEN_OUTCOME_LABELS[entry.outcome]}
          </Badge>
          {/* G19: the help page is linked only while the blocker is open. */}
          {blocker.isOpen && (
            <LinkButton
              href={helpPageAddress(blocker.blockerId)}
              size="sm"
              ariaLabel={helpCopy.openHelpPageLabel(blocker.headline)}
            >
              {helpCopy.openHelpPage}
            </LinkButton>
          )}
        </Inline>
      </Stack>
    </Card>
  );
}
