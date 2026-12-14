/**
 * The numbers at the top of the staff dashboard (F14; spec 01 L-1; ASSUMPTIONS I1, I2, I6).
 *
 * Four rows of tiles (`StaffTileRow`): what is open, how closed blockers ended, the help between
 * founders, and how long it took. Every number is counted from the rows of the table under it
 * (`../dashboard-view.ts`, `../dashboard-numbers.ts`), so the two cannot disagree.
 *
 * I6: the seven tiles that count BLOCKERS are each one category of `../blocker-categories.ts`.
 * A tile takes its name and its number from the category, as the "Show" list above the table
 * does for its choice of that category, so the tile and the choice always read the same.
 */

import type { ReactElement } from 'react';

import type { DidTalkAnswer } from '@/features/help';
import { SectionHeading, Stack, StatTile } from '@/ui';

import type { BlockerCategory } from '../blocker-categories';
import { staffCopy } from '../copy';
import type { DashboardNumbers } from '../dashboard-numbers';
import type { StaffTotals } from '../types';

import { StaffTileRow } from './StaffTileRow';

/** Props of `StaffTotalsSection`. */
export interface StaffTotalsSectionProps {
  /** The contract's totals, from `StaffDashboardView`. */
  readonly totals: StaffTotals;
  /** The numbers worked out beside them, from the same view. */
  readonly numbers: DashboardNumbers;
}

const copy = staffCopy.totals;

/** The four answers to "Did you and … talk?", in the drafts' order (spec 04 C23). */
const DID_TALK_ANSWERS: readonly DidTalkAnswer[] = [
  'yes_it_helped',
  'yes',
  'not_yet',
  'did_not_happen',
];

/** A median as a tile shows it: the number, or "None yet" when there was nothing to take it of. */
function medianValue(median: number | null): number | string {
  return median ?? copy.noMedian;
}

/** The tiles of the "Open" row after "Open blockers", which has a hint of its own. */
const OPEN_CATEGORIES: readonly BlockerCategory[] = ['open_too_long', 'open_without_help'];

/** The tiles of the "Closed" row: every closed blocker, then how they ended. */
const CLOSED_CATEGORIES: readonly BlockerCategory[] = [
  'closed',
  'solved',
  'solved_with_help',
  'no_longer_priority',
];

/** Renders the dashboard's numbers as labelled rows of tiles. */
export function StaffTotalsSection({ totals, numbers }: StaffTotalsSectionProps): ReactElement {
  const categoryTile = (category: BlockerCategory, hint?: string): ReactElement => (
    <StatTile
      key={category}
      label={staffCopy.categoryLabels[category]}
      value={numbers.blockersByCategory[category]}
      hint={hint}
    />
  );
  const didTalkTotal = DID_TALK_ANSWERS.reduce(
    (sum, answer) => sum + numbers.didTalkAnswers[answer],
    0,
  );
  const didTalkBreakdown = DID_TALK_ANSWERS.map((answer) =>
    copy.didTalkAnswer(staffCopy.didTalkAnswerLabels[answer], numbers.didTalkAnswers[answer]),
  ).join(copy.didTalkAnswerSeparator);

  return (
    <Stack gap="4">
      <SectionHeading>{copy.heading}</SectionHeading>
      <StaffTileRow heading={copy.openGroup}>
        {categoryTile(
          'open',
          copy.openBlockersHint(totals.openSharedBlockers, numbers.openOnlyVolta),
        )}
        {OPEN_CATEGORIES.map((category) => categoryTile(category))}
      </StaffTileRow>
      <StaffTileRow heading={copy.closedGroup}>
        {CLOSED_CATEGORIES.map((category) => categoryTile(category))}
      </StaffTileRow>
      <StaffTileRow heading={copy.helpGroup}>
        <StatTile
          label={copy.repliesSent}
          value={totals.repliesSent}
          hint={copy.onBlockers(numbers.blockersWithReplies)}
        />
        <StatTile
          label={copy.callOffersSent}
          value={totals.callOffersSent}
          hint={copy.onBlockers(numbers.blockersWithCallOffers)}
        />
        <StatTile label={copy.didTalkAnswers} value={didTalkTotal} hint={didTalkBreakdown} />
        <StatTile label={copy.sharedAnswers} value={totals.sharedAnswers} />
      </StaffTileRow>
      <StaffTileRow heading={copy.timeGroup}>
        <StatTile
          label={copy.medianDaysToFirstHelp}
          value={medianValue(numbers.medianDaysToFirstHelp)}
        />
        <StatTile label={copy.medianDaysToClose} value={medianValue(numbers.medianDaysToClose)} />
      </StaffTileRow>
    </Stack>
  );
}
