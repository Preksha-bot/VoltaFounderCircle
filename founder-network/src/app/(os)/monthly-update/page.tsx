/**
 * STAND-IN. `/monthly-update`: a stand-in for the Founder OS's monthly update form, carrying
 * the Founders Circle's blocker section (connection C3; ASSUMPTIONS J3; CONTRACTS, section 4,
 * "The monthly form").
 *
 * The whole of the seam is here:
 * - the month comes from `matching.atlanticMonthOf(ctx.clock.now())` (inside
 *   `getMonthlyUpdateState`; CONTRACTS, position 10) and is handed to
 *   `blockers.getBlockersFormSection` unchanged;
 * - the form keeps the OS's own layout (`MonthlyUpdateForm`, as on Preksha's screenshot of
 *   27 Nov). With the network on, the page renders it inside `BlockersFormSection`, the one
 *   `<form>`, with the blockers feature's `BlockerQuestion` where the OS's blocker box was and its
 *   `BlockersNextButton` where "Submit" was. "Next" opens the cards (or, with no new blocker, the
 *   step with none) on the same page and saves nothing; "Submit" under them saves the update and
 *   the blockers in one step and redirects to `/network?tab=help` (ASSUMPTIONS B1, B2, confirmed
 *   by Laura on 20 Nov, L1; spec 08 S4, S6, S12). The host renders no button labelled "Next",
 *   "Back" or "Submit" there, only its own "Save";
 * - a null view (the off switch, a founder off the pilot list: I3) shows the OS's own form: its
 *   plain blocker box, "Save" and its own "Submit".
 *
 * Once the month's update is in, the form is not shown again (J3: one update per company per
 * month).
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { requirePerson } from '@/app-context/page';
import {
  BlockerQuestion,
  BlockersFormSection,
  BlockersNextButton,
  getBlockersFormSection,
} from '@/features/blockers';
import {
  getMonthlyUpdateState,
  MonthlyUpdateForm,
  NoUpdateToWrite,
  OwnQuestionsForm,
  pageMetadata,
  SHELL_PATHS,
  StandinPage,
  SubmittedUpdate,
} from '@/shell';

export const metadata: Metadata = pageMetadata.monthlyUpdate;

/** Renders this month's update for the signed-in person's company: the form, or what was sent. */
export default async function MonthlyUpdatePage(): Promise<ReactElement> {
  const ctx = await requirePerson(SHELL_PATHS.monthlyUpdate);
  const update = await getMonthlyUpdateState(ctx);

  if (update.kind === 'not_a_founder') {
    return (
      <StandinPage page="monthly_update">
        <NoUpdateToWrite />
      </StandinPage>
    );
  }
  if (update.kind === 'submitted') {
    return (
      <StandinPage page="monthly_update">
        <SubmittedUpdate update={update} />
      </StandinPage>
    );
  }

  const blockersView = await getBlockersFormSection(ctx, { updateMonth: update.month });
  const formProps = {
    companyName: update.companyName,
    draft: update.draft,
    draftSavedAt: update.draftSavedAt,
  };
  return (
    <StandinPage page="monthly_form">
      {blockersView === null ? (
        <OwnQuestionsForm>
          <MonthlyUpdateForm {...formProps} networkParts={null} />
        </OwnQuestionsForm>
      ) : (
        <BlockersFormSection view={blockersView}>
          <MonthlyUpdateForm
            {...formProps}
            networkParts={{ question: <BlockerQuestion />, nextButton: <BlockersNextButton /> }}
          />
        </BlockersFormSection>
      )}
    </StandinPage>
  );
}
