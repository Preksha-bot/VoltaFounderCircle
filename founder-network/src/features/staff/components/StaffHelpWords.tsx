/**
 * The words of one reply, or the optional line of one call offer, as Volta staff read them on a
 * blocker's own page (F14; ASSUMPTIONS G3, G5, G15; spec 08 P2; Laura 20 Nov, L2).
 *
 * STAFF ONLY (privacy rule 4): this is rendered nowhere but under `StaffBlockerDetail`, whose
 * view only the staff role is ever given. Three cases: the words as written; words the 30-day
 * clean-up removed, with the day and the drafts' two-date wording; and a reply on record with
 * no words although none were deleted, which should not happen and is said in one plain line.
 */

import type { ReactElement } from 'react';

import type { HelpText, HelpTextRetention } from '@/features/help';
import { Text } from '@/ui';

import { staffCopy } from '../copy';
import { deletedWordsLine } from '../deleted-words';

/** Props of `StaffHelpWords`. */
export interface StaffHelpWordsProps {
  /** The words, or what became of them. */
  readonly text: HelpText;
  /** The two numbers of the deletion wording (G5). */
  readonly retention: HelpTextRetention;
}

const copy = staffCopy.blockerPage;

/** Renders the words as written, or one muted line saying why there are none. */
export function StaffHelpWords({ text, retention }: StaffHelpWordsProps): ReactElement {
  if (text.kind === 'available') return <Text preserveLineBreaks>{text.text}</Text>;
  return (
    <Text size="sm" tone="muted">
      {text.kind === 'deleted' ? deletedWordsLine(text.deletedAt, retention) : copy.textMissing}
    </Text>
  );
}
