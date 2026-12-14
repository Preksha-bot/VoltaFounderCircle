/**
 * The one hand-off panel: how the asker carries on with a helper outside the OS (spec 07 A2.1 to
 * A2.9, table (b); spec 04 M16, M21 to M23; ASSUMPTIONS A1, G12).
 *
 * WHAT IT SHOWS:
 * - the helper's name and company, their email address and the ready-written message, each as
 *   plain text with its own "Copy", whatever buttons are also shown (A2.2);
 * - "Email …" with the helper's first name: a `mailto:` link with the subject and the message
 *   filled in (A2.6). Email always works (A2.1) when the helper shared an address;
 * - "Message on Slack", only when the hand-off holds a Slack link (A2.3);
 * - the hand-off promise: what follows is not in the Founder OS (A2.8, A2.9).
 *
 * The owner's change of 11 Dec: a helper shares their email address, their Slack member ID, or
 * both. Only the parts that are there are rendered: no address line and no "Email …" button
 * without an address. A hand-off always has at least one of the two (`HandOff`), so the panel is
 * never without a way to reach the helper.
 *
 * There is no chat window, no thread and no inbox (spec 04 M22), and nothing is sent by us.
 *
 * No directive: it is rendered inside the Client Components that hold the tap which opens it.
 * Its data is a `HandOff`, which only the asker's view carries (G15).
 */

import type { ReactElement } from 'react';

import { Card, Inline, LinkButton, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import type { HandOff } from '../types';

import { CopyableDetail } from './CopyableDetail';
import { SlackHandOffButton } from './SlackHandOffButton';

/** Props of `HandOffPanel`. */
export interface HandOffPanelProps {
  readonly handOff: HandOff;
}

/** Renders how to reach one helper: the details as text, then the buttons, then the promise. */
export function HandOffPanel({ handOff }: HandOffPanelProps): ReactElement {
  const { helper, helperFirstName } = handOff;
  return (
    <Card variant="quiet" heading={helpCopy.handOffHeading(helperFirstName)} headingLevel={4}>
      <Stack gap="3">
        <CopyableDetail
          label={helpCopy.handOffName}
          text={helpCopy.nameAndCompany(helper.fullName, helper.companyName)}
        />
        {handOff.emailAddress !== null && (
          <CopyableDetail label={helpCopy.handOffAddress} text={handOff.emailAddress} />
        )}
        <CopyableDetail label={helpCopy.handOffMessage} text={handOff.message} />
        <Inline gap="2">
          {handOff.mailtoUrl !== null && (
            <LinkButton href={handOff.mailtoUrl} variant="primary" size="sm">
              {helpCopy.emailHelper(helperFirstName)}
            </LinkButton>
          )}
          {handOff.slackUrl !== null && (
            <SlackHandOffButton message={handOff.message} slackUrl={handOff.slackUrl} />
          )}
        </Inline>
        <Text size="xs" tone="muted">
          {helpCopy.handOffPromise}
        </Text>
      </Stack>
    </Card>
  );
}
