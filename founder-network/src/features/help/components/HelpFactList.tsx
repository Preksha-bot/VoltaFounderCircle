/**
 * What a co-founder of the asker is shown about the help on a blocker: who replied or offered a
 * call, and when (ASSUMPTIONS G15, B14).
 *
 * The fact, never the words, and no button: only the founder who posted the blocker reads a
 * reply and makes the taps. The data it is given (`HelpFact`) has no field that could hold a
 * word of a reply, a contact detail or a link (privacy rule 4).
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Stack, Text } from '@/ui';

import { helpCopy } from '../copy';
import type { HelpFact } from '../types';

/** Props of `HelpFactList`. */
export interface HelpFactListProps {
  readonly replies: readonly HelpFact[];
  readonly callOffers: readonly HelpFact[];
}

/** Renders one plain line per reply and per call offer, then who is shown the words. */
export function HelpFactList({ replies, callOffers }: HelpFactListProps): ReactElement {
  return (
    <Stack gap="2">
      <Stack as="ul" gap="1">
        {/* A reply and a call offer may carry the same id (both are made in the helper's
            browser), so each key names its kind, as on "Help you've given". */}
        {replies.map((fact) => (
          <li key={`reply:${fact.id}`}>
            <Text as="span">
              {helpCopy.replied(
                fact.helper.fullName,
                fact.helper.companyName,
                formatDate(fact.sentAt),
              )}
            </Text>
          </li>
        ))}
        {callOffers.map((fact) => (
          <li key={`call_offer:${fact.id}`}>
            <Text as="span">
              {helpCopy.offeredCall(
                fact.helper.fullName,
                fact.helper.companyName,
                formatDate(fact.sentAt),
              )}
            </Text>
          </li>
        ))}
      </Stack>
      {/* Not in the drafts: a co-founder is told why there are no words here, with the reply
          box's own line (G2, G15): it names who sees a reply, and a co-founder is not one. */}
      <Text size="xs" tone="muted">
        {helpCopy.replyPrivacyLine}
      </Text>
    </Stack>
  );
}
