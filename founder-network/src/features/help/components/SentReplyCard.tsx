/**
 * The helper's own reply on a blocker, as they see it again after sending (spec 04 M15, M17;
 * ASSUMPTIONS G1, G2, G13).
 *
 * It takes the place of the reply form: one reply per helper per blocker (G1). Top to bottom: the
 * words as sent, or the line saying when they were deleted (spec 08 P2); when it was sent; the
 * thank-you once the asker tapped "This helped" (M15); and that the asker wants to talk more,
 * once they tapped "Talk more" (the card above then says who asked: G13).
 *
 * A Server Component. The words are the helper's own.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Card, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import type { SentReply } from '../types';

import { HelpTextBlock } from './HelpTextBlock';

/** Props of `SentReplyCard`. */
export interface SentReplyCardProps {
  readonly reply: SentReply;
}

/** Renders the helper's own reply. */
export function SentReplyCard({ reply }: SentReplyCardProps): ReactElement {
  return (
    <Card as="section" variant="item" heading={helpCopy.yourReply} headingLevel={2}>
      <Stack gap="2h">
        <Stack gap="1">
          <HelpTextBlock text={reply.text} />
          <Text size="xs" tone="faint">
            {helpCopy.sentOn(formatDate(reply.sentAt))}
          </Text>
        </Stack>
        {reply.helpedAt !== null && (
          <Text size="sm" tone="soft">
            {helpCopy.replyThanked}
          </Text>
        )}
        {reply.talkMoreAt !== null && (
          <Text size="sm" tone="soft">
            {helpCopy.talkMoreTapped}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
