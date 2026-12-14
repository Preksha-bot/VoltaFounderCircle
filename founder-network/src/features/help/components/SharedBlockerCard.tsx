/**
 * Someone else's shared blocker, as the helper reads it before replying (spec 04 screen U3-H, M1,
 * C19; spec 03 B2; ASSUMPTIONS G13).
 *
 * Top to bottom: the headline; the wording as it was shared; the "Would help" line when the
 * blocker has one; the topic and who posted it (a name and company only for a blocker shared with
 * a name: privacy rule 2); and, once the asker tapped "Talk more" or tapped to book on this
 * helper's reply or offer, "Asked by: …" (G13).
 *
 * Not shown, because the data does not hold it: the founder's original text, and anything that
 * says which founder or company an unnamed blocker belongs to before that tap.
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { Card, Stack, Text } from '@/ui';

import { authorLine } from '../author-line';
import { helpCopy } from '../copy';
import type { RevealedAsker, SharedBlockerDetail } from '../types';

/** Props of `SharedBlockerCard`. */
export interface SharedBlockerCardProps {
  readonly blocker: SharedBlockerDetail;
  /** Who asked, once the helper may know (G13). Null until then. */
  readonly revealedAsker: RevealedAsker | null;
}

/** Renders the blocker card at the top of the helper's page. */
export function SharedBlockerCard({
  blocker,
  revealedAsker,
}: SharedBlockerCardProps): ReactElement {
  return (
    <Card as="section" heading={blocker.headline} headingLevel={2}>
      <Stack gap="2h">
        <Text size="xl" preserveLineBreaks>
          {blocker.wording}
        </Text>
        {blocker.wouldHelp !== null && (
          <Text size="sm" tone="soft">
            {helpCopy.wouldHelp(blocker.wouldHelp)}
          </Text>
        )}
        <Text size="xs" tone="muted">
          {helpCopy.topicAndFounder(blocker.topic.specificName, authorLine(blocker.author))}
        </Text>
        {revealedAsker !== null && (
          <Text size="sm" weight="medium">
            {helpCopy.askedBy(revealedAsker.fullName, revealedAsker.companyName)}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
