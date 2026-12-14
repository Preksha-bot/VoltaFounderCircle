/**
 * The lines about the founder Volta staff named for a blocker, under "Who to ask next" (F14;
 * ASSUMPTIONS E14; Preksha, 11 Dec).
 *
 * - While the name is waiting: who will be asked, who named them and when, that nobody else is
 *   asked meanwhile, and, when the last weekly run could not ask them, why, in plain words.
 * - Once the ask went out: who was asked and when, and that the name is used up.
 *
 * A Server Component: words only. The "Clear" button is the form's (`StaffAskNextForm`).
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { InlineMessage, Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import type { StaffNamedFounder } from '../types';

/** Props of `StaffNamedFounderLines`. */
export interface StaffNamedFounderLinesProps {
  /** The name on the blocker, waiting or sent. */
  readonly named: StaffNamedFounder;
}

const copy = staffCopy.askNext;

/** Renders the lines for a name that is waiting, or for one whose ask went out. */
export function StaffNamedFounderLines({ named }: StaffNamedFounderLinesProps): ReactElement {
  const { founder } = named;
  const namedBy = copy.namedBy(named.namedByName, formatDate(named.namedAt));
  if (named.state === 'sent') {
    return (
      <Stack gap="1">
        <Text weight="medium">
          {copy.sent(founder.fullName, founder.companyName, formatDate(named.sentAt))}
        </Text>
        <Text size="sm" tone="muted">
          {namedBy} {copy.sentNote}
        </Text>
      </Stack>
    );
  }
  return (
    <Stack gap="1">
      <Text weight="medium">{copy.waiting(founder.fullName, founder.companyName)}</Text>
      <Text size="sm" tone="muted">
        {namedBy} {copy.whileWaiting}
      </Text>
      {named.lastNotSent !== null && (
        <InlineMessage tone="warning">
          {copy.notSent(
            formatDate(named.lastNotSent.at),
            copy.notSentReasons[named.lastNotSent.reason],
          )}{' '}
          {copy.notSentKeeps}
        </InlineMessage>
      )}
    </Stack>
  );
}
