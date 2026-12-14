/**
 * The one line shown in place of a call offer's details when there are none to show (spec 08 P2;
 * ASSUMPTIONS G7): when the clean-up deleted them, or that they are missing (an offer on record
 * with no details although none were deleted, which should not happen).
 *
 * The same two lines, in the same look, as a reply's text that is deleted or missing
 * (`./HelpTextBlock.tsx`), so a reply and a call offer read alike to the helper and to the asker.
 *
 * No directive: it renders on the server, and holds no word of anyone's.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Text } from '@/ui';

import { helpCopy } from '../copy';
import type { CallOfferContent } from '../types';

/** Props of `CallOfferDetailsGone`. */
export interface CallOfferDetailsGoneProps {
  /** What became of the details: deleted on a date, or missing. */
  readonly content: Exclude<CallOfferContent, { readonly kind: 'available' }>;
}

/** Renders "Deleted on …." or the line saying the details are missing. */
export function CallOfferDetailsGone({ content }: CallOfferDetailsGoneProps): ReactElement {
  return (
    <Text size="sm" tone="muted">
      {content.kind === 'deleted'
        ? helpCopy.textDeleted(formatDate(content.deletedAt))
        : helpCopy.textMissing}
    </Text>
  );
}
