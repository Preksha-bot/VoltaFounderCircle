/**
 * STAND-IN. The stand-in dashboard's own card: is this month's update in (ASSUMPTIONS J3).
 *
 * It stands for whatever the real Founder OS dashboard already shows. The Founders Circle's
 * one card (`NetworkDashboardCard`, connection C4) sits beside it and is not this file's.
 */

import type { ReactElement } from 'react';

import { formatDate, formatMonth } from '@/lib/format';
import { Card, Inline, LinkButton, Text } from '@/ui';

import { dashboardCopy } from '../copy';
import { SHELL_PATHS } from '../menu';
import type { MonthlyUpdateState } from '../types';

/** Props of `DashboardUpdateCard`. */
export interface DashboardUpdateCardProps {
  /** From `getMonthlyUpdateState(ctx)`. */
  readonly update: MonthlyUpdateState;
}

/**
 * Renders where this month's update stands, with a link to the form.
 *
 * - Not in yet: one line and "Write the update".
 * - In: the day it was submitted and "See the update".
 * - Volta staff and coaches have no update: one line saying what founders see here.
 */
export function DashboardUpdateCard({ update }: DashboardUpdateCardProps): ReactElement {
  if (update.kind === 'not_a_founder') {
    return (
      <Card as="section" heading={dashboardCopy.updateHeading}>
        <Text tone="soft">{dashboardCopy.voltaLine}</Text>
      </Card>
    );
  }
  const month = formatMonth(update.month);
  const isSubmitted = update.kind === 'submitted';
  return (
    <Card as="section" heading={dashboardCopy.updateHeading}>
      <Inline justify="between" gap="3">
        <Text tone="soft">
          {isSubmitted
            ? dashboardCopy.updateIn(month, formatDate(update.submittedAt))
            : dashboardCopy.updateDue(month)}
        </Text>
        <LinkButton href={SHELL_PATHS.monthlyUpdate} size="sm">
          {isSubmitted ? dashboardCopy.updateViewLink : dashboardCopy.updateLink}
        </LinkButton>
      </Inline>
    </Card>
  );
}
