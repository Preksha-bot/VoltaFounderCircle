/**
 * Every reply on one blocker with its words, on the blocker's own page (F14; ASSUMPTIONS G2,
 * G15; Laura 20 Nov, L2: Volta staff read a reply in full).
 *
 * STAFF ONLY (privacy rule 4): the page gives this view to the staff role and to nobody else.
 * Read-only: staff make no tap and send no reply.
 */

import type { ReactElement } from 'react';

import type { HelpTextRetention, ReplyInFull } from '@/features/help';
import { formatDate } from '@/lib/format';
import { Card, EmptyState, SectionHeading, Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import { replyTapLabels } from '../help-taps';

import { HelpTapBadges } from './HelpTapBadges';
import { StaffHelpWords } from './StaffHelpWords';

/** Props of `StaffReplyList`. */
export interface StaffReplyListProps {
  /** The replies, oldest first. */
  readonly replies: readonly ReplyInFull[];
  /** The two numbers of the deletion wording (G5). */
  readonly retention: HelpTextRetention;
}

const copy = staffCopy.blockerPage;

/** Renders each reply: who sent it and when, its words, and the asker's taps. */
export function StaffReplyList({ replies, retention }: StaffReplyListProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{copy.repliesHeading}</SectionHeading>
      {replies.length === 0 ? (
        <EmptyState title={copy.noReplies} />
      ) : (
        <Stack as="ul" gap="2">
          {replies.map((reply) => (
            <Card as="li" variant="item" key={reply.replyId}>
              <Stack gap="2">
                <Text as="span" size="sm" tone="muted">
                  {copy.sentBy(
                    reply.helper.fullName,
                    reply.helper.companyName,
                    formatDate(reply.sentAt),
                  )}
                </Text>
                <StaffHelpWords text={reply.text} retention={retention} />
                <HelpTapBadges labels={replyTapLabels(reply)} />
              </Stack>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
