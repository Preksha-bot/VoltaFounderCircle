/**
 * PROTOTYPE ONLY. The list of kept emails, newest first. Each row is a link that opens the email
 * on the same page (`?email=<id>`), so an open email has an address of its own and the list
 * works with no script. A Server Component.
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import { Badge, Card, EmptyState, Inline, LinkButton, SectionHeading, Stack, Text } from '@/ui';

import { openEmailAddress, PROTOTYPE_CONTROLS_PATH } from '../../frame/addresses';
import { formatDateTime } from '../../frame/format-date-time';
import { outboxCopy } from '../copy';
import type { OutboxEmailSummary } from '../types';

/** Props of `OutboxEmailList`. */
export interface OutboxEmailListProps {
  /** Every kept email, newest first. */
  readonly emails: readonly OutboxEmailSummary[];
}

function EmailRow({ email }: { readonly email: OutboxEmailSummary }): ReactElement {
  return (
    <Card as="li" variant="item">
      <Stack gap="1">
        <Inline justify="between" align="baseline">
          <Link href={openEmailAddress(email.id)} aria-current={email.isOpen ? 'true' : undefined}>
            {email.subject === '' ? outboxCopy.noSubject : email.subject}
          </Link>
          <Inline gap="1h">
            {email.isOpen && <Badge tone="dark">{outboxCopy.openMark}</Badge>}
            <Badge tone="outline">{outboxCopy.kindLabel(email.kind)}</Badge>
          </Inline>
        </Inline>
        <Text size="sm" tone="muted">
          {outboxCopy.toLine(outboxCopy.recipient(email.toName, email.toAddress))}
        </Text>
        <Text size="xs" tone="faint">
          {outboxCopy.keptAt(formatDateTime(email.keptAt))}
        </Text>
      </Stack>
    </Card>
  );
}

/** Renders the list under its heading, or says how to get an email into an empty outbox. */
export function OutboxEmailList({ emails }: OutboxEmailListProps): ReactElement {
  if (emails.length === 0) {
    return (
      <EmptyState
        title={outboxCopy.emptyTitle}
        action={<LinkButton href={PROTOTYPE_CONTROLS_PATH}>{outboxCopy.openControls}</LinkButton>}
      >
        {outboxCopy.emptyHint}
      </EmptyState>
    );
  }
  return (
    <Stack gap="3">
      <SectionHeading aside={outboxCopy.newestFirst}>
        {outboxCopy.listHeading(emails.length)}
      </SectionHeading>
      <Stack as="ul" gap="2h">
        {emails.map((email) => (
          <EmailRow key={email.id} email={email} />
        ))}
      </Stack>
    </Stack>
  );
}
