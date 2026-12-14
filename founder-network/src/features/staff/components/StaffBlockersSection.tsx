/**
 * The "Every blocker" section of the staff dashboard: its heading, and under it the table of
 * blockers with its search (F14; spec 01 L-1, L-5; ASSUMPTIONS I1, I6).
 *
 * A Server Component. It hands the view's rows, which are plain data, to `StaffBlockersSearch`,
 * the Client Component that narrows them as a category is picked or a word is typed. While no
 * blocker has been posted there is nothing to search, so the table is rendered here with its one
 * line and no control.
 */

import type { ReactElement } from 'react';

import { SectionHeading, Stack } from '@/ui';

import { staffCopy } from '../copy';
import type { StaffBlockerRow } from '../types';

import { StaffBlockersSearch } from './StaffBlockersSearch';
import { StaffBlockersTable } from './StaffBlockersTable';

/** Props of `StaffBlockersSection`. */
export interface StaffBlockersSectionProps {
  /** The view's rows, already in the order the page lists them. */
  readonly blockers: readonly StaffBlockerRow[];
  /** True for the staff role: each headline links to the blocker's own page (L2). */
  readonly linksToBlockerPages: boolean;
}

/** Renders the heading, and the searchable table or the line that says no blocker was posted. */
export function StaffBlockersSection({
  blockers,
  linksToBlockerPages,
}: StaffBlockersSectionProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{staffCopy.table.heading}</SectionHeading>
      {blockers.length === 0 ? (
        <StaffBlockersTable blockers={blockers} linksToBlockerPages={linksToBlockerPages} />
      ) : (
        <StaffBlockersSearch blockers={blockers} linksToBlockerPages={linksToBlockerPages} />
      )}
    </Stack>
  );
}
