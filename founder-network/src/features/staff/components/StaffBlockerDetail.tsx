/**
 * The whole of `/staff/blockers/<blockerId>`: one blocker as Volta staff read it, with each
 * reply's words and each call offer's details (F14; ASSUMPTIONS G15, I1; Laura 20 Nov, L2: "If
 * you're using this portal, I would say Volta is gonna see it").
 *
 * STAFF ONLY (privacy rule 4): reply and call-offer words are readable by the two founders and
 * Volta staff only. The page gives this component a `StaffBlockerView`, which the service hands
 * to the staff role and to nobody else; a coach who types the address gets the not-allowed
 * notice and nothing of the blocker.
 *
 * A Server Component. Nothing on the page changes a word of the blocker, a reply or a call
 * offer (B12). The blocker's original text and wording are not shown; its headline is the title,
 * as on the dashboard. What staff can do from here is at the foot of the page (Preksha, 11 Dec):
 * name one founder to ask about the blocker in the next weekly email (E14; `./StaffAskNext.tsx`),
 * mark an open blocker as closed, and take any blocker down, each of those two behind a warning
 * (I5; `./StaffBlockerControls.tsx`).
 */

import type { ReactElement } from 'react';

import { BackLink, PageHeader, Stack } from '@/ui';

import { staffCopy } from '../copy';
import { STAFF_DASHBOARD_PATH } from '../staff-addresses';
import type { StaffBlockerView } from '../types';

import { StaffAskNext } from './StaffAskNext';
import { StaffBlockerControls } from './StaffBlockerControls';
import { StaffBlockerFacts } from './StaffBlockerFacts';
import { StaffCallOfferList } from './StaffCallOfferList';
import { StaffReplyList } from './StaffReplyList';

/** Props of `StaffBlockerDetail`. */
export interface StaffBlockerDetailProps {
  /** What `staff.getStaffBlocker` returned, for a member of Volta staff. */
  readonly view: StaffBlockerView;
}

const copy = staffCopy.blockerPage;

/** Renders the blocker page's content, inside the page's own container. */
export function StaffBlockerDetail({ view }: StaffBlockerDetailProps): ReactElement {
  return (
    <>
      <PageHeader
        title={view.blocker.headline}
        lead={copy.lead}
        back={<BackLink href={STAFF_DASHBOARD_PATH}>{copy.back}</BackLink>}
      />
      <Stack gap="6">
        <StaffBlockerFacts row={view.blocker} />
        <StaffReplyList replies={view.replies} retention={view.retention} />
        <StaffCallOfferList callOffers={view.callOffers} retention={view.retention} />
        <StaffAskNext blockerId={view.blocker.blockerId} view={view.askNext} />
        <StaffBlockerControls
          blockerId={view.blocker.blockerId}
          isOpen={view.blocker.status === 'open'}
        />
      </Stack>
    </>
  );
}
