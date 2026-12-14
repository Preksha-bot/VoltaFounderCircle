/**
 * One reply as the founder who posted the blocker reads it (spec 04 U3-A, M13, M14; ASSUMPTIONS
 * G15).
 *
 * Top to bottom: the helper's name and company ("Mei Tanaka, Lumen Health"), the reply's text
 * with its line breaks, when it was sent, then the two buttons and what "Talk more" opens
 * (`./ReplyActions.tsx`). A reply whose helper shared no contact details has no "Talk more"
 * (the owner's change of 11 Dec).
 *
 * A Server Component. It is rendered for the asker only: `RepliesAndOffersPanel` gives a
 * co-founder the facts without the words.
 */

import type { ReactElement } from 'react';

import { firstName, formatDate } from '@/lib/format';
import { Card, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import type { ReceivedReply } from '../types';

import { HelpTextBlock } from './HelpTextBlock';
import { ReplyActions } from './ReplyActions';

/** Props of `ReceivedReplyItem`. */
export interface ReceivedReplyItemProps {
  readonly reply: ReceivedReply;
}

/** Renders one received reply as a list item. */
export function ReceivedReplyItem({ reply }: ReceivedReplyItemProps): ReactElement {
  const { helper } = reply;
  return (
    <Card
      as="li"
      variant="item"
      heading={helpCopy.nameAndCompany(helper.fullName, helper.companyName)}
      headingLevel={3}
    >
      <Stack gap="3">
        <Stack gap="1">
          <HelpTextBlock text={reply.text} />
          <Text size="xs" tone="faint">
            {helpCopy.sentOn(formatDate(reply.sentAt))}
          </Text>
        </Stack>
        <ReplyActions
          replyId={reply.replyId}
          helperFirstName={firstName(helper.fullName)}
          wasHelped={reply.helpedAt !== null}
          handOff={reply.talkMore.kind === 'tapped' ? reply.talkMore.handOff : null}
          hasNoContact={reply.talkMore.kind === 'no_contact'}
        />
      </Stack>
    </Card>
  );
}
