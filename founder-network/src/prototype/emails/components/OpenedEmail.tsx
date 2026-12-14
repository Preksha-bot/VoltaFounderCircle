/**
 * PROTOTYPE ONLY. One kept email, in full: who it was for, its headers, its links as real links,
 * its plain-text body, and its HTML body in a locked frame.
 *
 * The plain-text body is shown as text (React escapes it). The HTML body is never written into
 * this page: see `EmailHtmlFrame`. A Server Component.
 */

import type { ReactElement } from 'react';

import {
  Card,
  DefinitionList,
  LinkButton,
  SectionHeading,
  Stack,
  Text,
  type DefinitionItem,
} from '@/ui';

import { PROTOTYPE_EMAILS_PATH } from '../../frame/addresses';
import { formatDateTime } from '../../frame/format-date-time';
import { outboxCopy } from '../copy';
import type { OpenedOutboxEmail } from '../types';

import { EmailHtmlFrame } from './EmailHtmlFrame';
import { EmailLinkList } from './EmailLinkList';

/** Props of `OpenedEmail`. */
export interface OpenedEmailProps {
  readonly email: OpenedOutboxEmail;
}

function envelopeItems(email: OpenedOutboxEmail): DefinitionItem[] {
  return [
    { term: outboxCopy.to, description: outboxCopy.recipient(email.toName, email.toAddress) },
    { term: outboxCopy.from, description: email.fromAddress },
    { term: outboxCopy.kind, description: outboxCopy.kindLabel(email.kind) },
    { term: outboxCopy.kept, description: outboxCopy.keptAt(formatDateTime(email.keptAt)) },
  ];
}

/** Renders the email in a card, with a link that closes it. */
export function OpenedEmail({ email }: OpenedEmailProps): ReactElement {
  const subject = email.subject === '' ? outboxCopy.noSubject : email.subject;
  return (
    <Card
      as="section"
      heading={subject}
      headingActions={
        <LinkButton href={PROTOTYPE_EMAILS_PATH} size="sm" variant="quiet">
          {outboxCopy.close}
        </LinkButton>
      }
    >
      <Stack gap="5">
        <DefinitionList items={envelopeItems(email)} />
        {email.headers.length > 0 && (
          <Stack gap="2">
            <SectionHeading level={3} variant="label">
              {outboxCopy.headersHeading}
            </SectionHeading>
            <DefinitionList
              items={email.headers.map((header) => ({
                term: header.name,
                description: header.value,
              }))}
            />
          </Stack>
        )}
        <EmailLinkList links={email.links} />
        <Stack gap="2">
          <SectionHeading level={3} variant="label">
            {outboxCopy.textHeading}
          </SectionHeading>
          <Card variant="quiet">
            <Text preserveLineBreaks>{email.textBody}</Text>
          </Card>
        </Stack>
        <Stack gap="2">
          <SectionHeading level={3} variant="label">
            {outboxCopy.htmlHeading}
          </SectionHeading>
          {email.htmlBody === null ? (
            <Text size="sm" tone="muted">
              {outboxCopy.noHtml}
            </Text>
          ) : (
            <>
              <Text size="sm" tone="muted">
                {outboxCopy.htmlHint}
              </Text>
              <EmailHtmlFrame html={email.htmlBody} title={outboxCopy.htmlFrameTitle(subject)} />
            </>
          )}
        </Stack>
      </Stack>
    </Card>
  );
}
