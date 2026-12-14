/**
 * The asker's taps on one reply or call offer, as a row of small badges (F14; spec 01 L-1).
 * Renders nothing when there was no tap.
 */

import type { ReactElement } from 'react';

import { Badge, Inline } from '@/ui';

/** Props of `HelpTapBadges`. */
export interface HelpTapBadgesProps {
  /** The labels from `replyTapLabels` or `callOfferTapLabels`, each different from the others. */
  readonly labels: readonly string[];
}

/** Renders one badge per tap, or nothing. */
export function HelpTapBadges({ labels }: HelpTapBadgesProps): ReactElement | null {
  if (labels.length === 0) return null;
  return (
    <Inline gap="1">
      {labels.map((label) => (
        <Badge key={label}>{label}</Badge>
      ))}
    </Inline>
  );
}
