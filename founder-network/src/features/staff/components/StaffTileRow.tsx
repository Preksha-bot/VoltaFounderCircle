/**
 * One labelled row of tiles among the numbers at the top of the staff dashboard: a small heading
 * and the tiles under it, side by side (F14; spec 01 L-1; ASSUMPTIONS I1).
 *
 * `StaffTotalsSection` has four of these ("Open", "Closed", the help between founders, how long
 * it took), so the heading's level and the tiles' spacing are written once.
 */

import type { ReactElement, ReactNode } from 'react';

import { Inline, SectionHeading, Stack } from '@/ui';

/** Props of `StaffTileRow`. */
export interface StaffTileRowProps {
  /** What the row's tiles are about: the small heading above them. */
  readonly heading: string;
  /** The row's tiles, in the order to show them. */
  readonly children: ReactNode;
}

/** Renders the heading with its tiles in one row under it. */
export function StaffTileRow({ heading, children }: StaffTileRowProps): ReactElement {
  return (
    <Stack gap="2">
      <SectionHeading level={3} variant="label">
        {heading}
      </SectionHeading>
      <Inline gap="3" align="start">
        {children}
      </Inline>
    </Stack>
  );
}
