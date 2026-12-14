/**
 * The whole of `/staff/dashboard`: the one read-only dashboard for Volta staff and coaches (F14;
 * spec 01 L-1, L-3, L-5; ASSUMPTIONS I1, I6), with, for the staff role only, the "New topics"
 * and "Subtopic pile" sections and the record of changes to topics (D5, D6; Laura 20 Nov, L5;
 * Laura's main list, 30 Nov) and the pilot list (I3) under it.
 *
 * A Server Component. The page hands it what the staff service returned and it renders the
 * title, the numbers, the table of blockers, the topics waiting off the main list and, for staff,
 * the pilot list. Nothing here changes a blocker, a share or a match: the dashboard is a view,
 * not a gate (spec 01 L-3, L-4). The controls on the page, for staff, change the topic list and
 * the pilot list. The two searches (I6), over the table of blockers for staff and coaches and
 * over the pilot list for staff, change nothing: they narrow what is shown, in the browser.
 *
 * Privacy rule 4: the view it is given has no field that could hold a reply's words or a call
 * offer's details, so none can be rendered here. For the staff role each row links to the
 * blocker's own page, which has them (L2).
 *
 * Not in the drafts: whether staff see the waiting topics twice. They do not: for the staff role
 * the two topic sections, which list the same rows with their controls, take the place of the
 * read-only list a coach is shown.
 */

import type { ReactElement } from 'react';

import type { TopicGroup } from '@/features/topics';
import { formatDate } from '@/lib/format';
import { PageHeader, Stack } from '@/ui';

import { staffCopy } from '../copy';
import { summariseDashboard } from '../dashboard-numbers';
import type { AddedTopicsReview, PilotMember, StaffDashboardView } from '../types';

import { NewTopicsSection } from './NewTopicsSection';
import { PilotListSection } from './PilotListSection';
import { StaffAddedTopics } from './StaffAddedTopics';
import { StaffBlockersSection } from './StaffBlockersSection';
import { StaffTotalsSection } from './StaffTotalsSection';
import { SubtopicPileSection } from './SubtopicPileSection';
import { TopicChangesList } from './TopicChangesList';

/** What the dashboard shows to a member of Volta staff and never to a coach. */
export interface StaffOnlyParts {
  /** What `staff.listPilotMembers` returned (I3). */
  readonly pilotMembers: readonly PilotMember[];
  /** What `staff.getAddedTopicsReview` returned (L5; 30 Nov). */
  readonly topicsReview: AddedTopicsReview;
  /** What `topics.listTopicsGroupedByBroad` returned: the main list, to merge a topic into. */
  readonly mergeTargets: readonly TopicGroup[];
}

/** Props of `StaffDashboard`. */
export interface StaffDashboardProps {
  /** What `staff.getStaffDashboard` returned. */
  readonly view: StaffDashboardView;
  /**
   * The staff role's own parts. Null for a coach, who cannot add a topic to the list, rename or
   * merge it, read the pilot list or open a blocker's page: those parts and the links are then
   * left out.
   */
  readonly staffOnly: StaffOnlyParts | null;
}

/** Renders the dashboard page's content, inside the page's own container. */
export function StaffDashboard({ view, staffOnly }: StaffDashboardProps): ReactElement {
  return (
    <>
      <PageHeader title={staffCopy.pageTitle} lead={staffCopy.pageLead(formatDate(view.asOf))} />
      <Stack gap="7">
        <StaffTotalsSection totals={view.totals} numbers={summariseDashboard(view)} />
        <StaffBlockersSection blockers={view.blockers} linksToBlockerPages={staffOnly !== null} />
        {staffOnly === null ? (
          <StaffAddedTopics topics={view.addedTopics} />
        ) : (
          <>
            <NewTopicsSection
              newTopics={staffOnly.topicsReview.newTopics}
              mergeTargets={staffOnly.mergeTargets}
            />
            <SubtopicPileSection
              pile={staffOnly.topicsReview.subtopicPile}
              mergeTargets={staffOnly.mergeTargets}
            />
            <TopicChangesList changes={staffOnly.topicsReview.changes} />
            <PilotListSection members={staffOnly.pilotMembers} view={view} />
          </>
        )}
      </Stack>
    </>
  );
}
