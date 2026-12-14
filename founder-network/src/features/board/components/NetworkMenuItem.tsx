/**
 * The "Founders Circle" menu item (connection C4; spec 01 b.1; spec 09 Part B, page shell).
 *
 * WHERE IT GOES: the shell's menu (`src/app/(os)/layout.tsx`), between the host's own items. The
 * shell loads `getNetworkMenuItem(ctx)` and renders this only when the result is not null.
 *
 * WHAT IT RENDERS: the INSIDE of one menu row, not the row. That is the label "Founders Circle"
 * and, when `item.beenThereCount` is above 0, the count as a small dark badge with a
 * screen-reader text saying what it counts (F2). The host wraps it in its own menu link to
 * `item.href` and marks the current page itself, so the row looks and behaves like the host's
 * other rows. At hand-over the OS's own menu link takes the shell's place and this part does not
 * change.
 *
 * A Server Component: it holds no state.
 */

import type { ReactNode } from 'react';

import { Badge, Inline, VisuallyHidden } from '@/ui';

import { boardCopy } from '../copy';
import type { NetworkMenuItemView } from '../types';

/** Props of `NetworkMenuItem`. */
export interface NetworkMenuItemProps {
  /** From `getNetworkMenuItem(ctx)`. Never null here: the host does not render the item then. */
  readonly item: NetworkMenuItemView;
}

/**
 * Renders the label and count of the "Founders Circle" menu row.
 *
 * F2: the number is the size of the "You've been there" group. No badge for 0 (the contract's
 * `NetworkMenuItemView`): an empty badge would say "0 founders" on every page at launch.
 */
export function NetworkMenuItem({ item }: NetworkMenuItemProps): ReactNode {
  if (item.beenThereCount <= 0) return boardCopy.pageTitle;
  return (
    <Inline as="span" gap="2" justify="between" wrap={false}>
      <span>{boardCopy.pageTitle}</span>
      <Badge tone="dark">
        {/* The bare number is for the eye; a screen reader gets the sentence instead. */}
        <span aria-hidden="true">{item.beenThereCount}</span>
        <VisuallyHidden>{boardCopy.menuCountLabel(item.beenThereCount)}</VisuallyHidden>
      </Badge>
    </Inline>
  );
}
