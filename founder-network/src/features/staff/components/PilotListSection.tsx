/**
 * The pilot list on the staff dashboard: who the Founders Circle is switched on for (F14; spec
 * 08 H5; ASSUMPTIONS I3, I6). Shown to Volta staff only; a coach's page leaves it out.
 *
 * A Server Component. It turns the service's data into the plain strings the editor needs, with
 * every date already written out, and names the founders the editor can offer to put on the
 * list. The editor, a Client Component, holds the search that narrows both lists (I6).
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { SectionHeading, Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import { foundersOffPilotList } from '../pilot-list';
import type { PilotMember, StaffDashboardView } from '../types';

import { PilotListEditor } from './PilotListEditor';

/** Props of `PilotListSection`. */
export interface PilotListSectionProps {
  /** What `staff.listPilotMembers` returned: by company name, then by name. */
  readonly members: readonly PilotMember[];
  /** The dashboard, for the founders it names who are not on the list. */
  readonly view: StaffDashboardView;
}

const copy = staffCopy.pilot;

/** Renders the pilot list's heading and its editor. */
export function PilotListSection({ members, view }: PilotListSectionProps): ReactElement {
  return (
    <Stack gap="3">
      <SectionHeading>{copy.heading}</SectionHeading>
      <Text size="sm" tone="muted">
        {copy.lead}
      </Text>
      <PilotListEditor
        members={members.map(({ founder, addedAt }) => ({
          personId: founder.personId,
          fullName: founder.fullName,
          companyName: founder.companyName,
          detail: copy.onSince(founder.companyName, formatDate(addedAt)),
        }))}
        offTheList={foundersOffPilotList(view, members).map((founder) => ({
          personId: founder.personId,
          fullName: founder.fullName,
          companyName: founder.companyName,
          detail: founder.companyName,
        }))}
      />
    </Stack>
  );
}
