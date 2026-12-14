/**
 * The "Replies and call offers" cell of one dashboard row: who helped, when, and the taps that
 * followed (F14; spec 01 L-1; spec 08 P3).
 *
 * Privacy rule 4 (spec 01 L-5; Laura 20 Nov, L2): reply and call-offer words are readable by
 * the two founders and Volta staff only. The dashboard, which coaches open too, never has them:
 * this cell shows that a reply or a call offer happened and what the asker tapped afterwards,
 * and the facts it renders have no field for what was written. The blocker's own page, for the
 * staff role, does show the words (`StaffBlockerDetail`).
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import { daysToFirstHelp } from '../dashboard-numbers';
import { callOfferTapLabels, replyTapLabels } from '../help-taps';
import type { StaffBlockerRow, StaffHelpFact } from '../types';

import { HelpTapBadges } from './HelpTapBadges';

/** Props of `StaffHelpList`. */
export interface StaffHelpListProps {
  /** The dashboard row whose help is listed. */
  readonly row: StaffBlockerRow;
}

const copy = staffCopy.table;

/** "Reply from Sam Oduya (Tidewrack Labs), 12 Nov 2026", or the same for a call offer. */
function helpLine(fact: StaffHelpFact): string {
  const helper = copy.helper(fact.helper.fullName, fact.helper.companyName);
  const date = formatDate(fact.sentAt);
  return fact.kind === 'reply' ? copy.reply(helper, date) : copy.callOffer(helper, date);
}

/** Renders every reply and call offer on one blocker, oldest first, or "None". */
export function StaffHelpList({ row }: StaffHelpListProps): ReactElement {
  const daysToFirst = daysToFirstHelp(row);
  if (daysToFirst === null) {
    return (
      <Text as="span" tone="muted">
        {copy.noHelp}
      </Text>
    );
  }
  return (
    <Stack gap="1h">
      <Stack as="ul" gap="1h">
        {row.help.map((fact) => (
          // G1: one reply and one call offer per helper per blocker, so the pair is unique.
          <li key={`${fact.kind}:${fact.helper.personId}`}>
            <Stack gap="1">
              <Text as="span">{helpLine(fact)}</Text>
              <HelpTapBadges
                labels={fact.kind === 'reply' ? replyTapLabels(fact) : callOfferTapLabels(fact)}
              />
            </Stack>
          </li>
        ))}
      </Stack>
      <Text as="span" size="xs" tone="muted">
        {copy.firstHelpAfter(daysToFirst)}
      </Text>
    </Stack>
  );
}
