/**
 * PROTOTYPE ONLY. The controls page, `/prototype/controls`: the message about the control that
 * was just used, then the clock, the scheduled jobs, "Reset data" and who is signed in
 * (ASSUMPTIONS J5, H8, J2, J1; connection C6).
 *
 * A Server Component. Every control is a plain `<form>` on this folder's Server Actions.
 */

import type { ReactElement } from 'react';

import { Notice } from '@/ui';

import { PrototypeFrame } from '../../frame/PrototypeFrame';
import { controlsCopy } from '../copy';
import type { ControlsPageView } from '../types';

import { ClockCard } from './ClockCard';
import { ControlsNoticeBanner } from './ControlsNoticeBanner';
import { JobsCard } from './JobsCard';
import { ResetDataCard } from './ResetDataCard';
import { SignedInCard } from './SignedInCard';

/** Props of `ControlsPage`. */
export interface ControlsPageProps {
  /** From `getControlsPage(ctx, clock, query)`. */
  readonly view: ControlsPageView;
}

/** Renders the page inside the prototype tools' frame, which is its `<main>`. */
export function ControlsPage({ view }: ControlsPageProps): ReactElement {
  return (
    <PrototypeFrame currentPage="controls" title={controlsCopy.title} lead={controlsCopy.lead}>
      <ControlsNoticeBanner notice={view.notice} />
      {!view.isNetworkEnabled && <Notice tone="warning">{controlsCopy.networkOff}</Notice>}
      <ClockCard clock={view.clock} />
      <JobsCard jobNames={view.jobNames} recentRuns={view.recentRuns} />
      <ResetDataCard counts={view.dataCounts} />
      <SignedInCard signedIn={view.signedIn} isNetworkEnabled={view.isNetworkEnabled} />
    </PrototypeFrame>
  );
}
