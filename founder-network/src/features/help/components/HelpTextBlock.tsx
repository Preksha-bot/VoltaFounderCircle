/**
 * A reply's text, or a call offer's optional line, as a reader who may have the words is shown
 * it (spec 08 P2, C2; ASSUMPTIONS G2, G15; Laura 20 Nov, L2).
 *
 * Three states: the words, which are plain text; a line saying when they were deleted (30 days
 * after the blocker closed); or a line saying they are missing (a reply on record with no words
 * although none were deleted, which should not happen).
 *
 * No directive: it renders on the server, and inside a Client Component where one needs it.
 * Three views hold a `HelpText` at all (privacy rule 4): the helper's, the asker's, and the staff
 * role's `HelpInFull`, which the staff feature renders on a blocker's own page. A co-founder's
 * and a coach's views have no field that could hold one.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Text } from '@/ui';

import { helpCopy } from '../copy';
import type { HelpText } from '../types';

/** Props of `HelpTextBlock`. */
export interface HelpTextBlockProps {
  readonly text: HelpText;
  /** True for a call offer's optional line, which is shown in quotation marks (spec 04 U4-A). */
  readonly isQuoted?: boolean;
}

/** Renders the words as the founder typed them, line breaks kept, or why there are none. */
export function HelpTextBlock({ text, isQuoted = false }: HelpTextBlockProps): ReactElement {
  switch (text.kind) {
    case 'available':
      return (
        <Text size="lg" preserveLineBreaks>
          {isQuoted ? helpCopy.quoted(text.text) : text.text}
        </Text>
      );
    case 'deleted':
      return (
        <Text size="sm" tone="muted">
          {helpCopy.textDeleted(formatDate(text.deletedAt))}
        </Text>
      );
    case 'missing':
      return (
        <Text size="sm" tone="muted">
          {helpCopy.textMissing}
        </Text>
      );
  }
}
