/**
 * STAND-IN. What the stand-in monthly form shows a member of Volta staff or a coach: they have
 * no company, so there is no update to write (ASSUMPTIONS J3).
 */

import type { ReactElement } from 'react';

import { LinkButton, Notice } from '@/ui';

import { monthlyUpdateCopy } from '../copy';
import { SHELL_PATHS } from '../menu';

/** Renders one plain message and a way back to the dashboard. */
export function NoUpdateToWrite(): ReactElement {
  return (
    <Notice
      title={monthlyUpdateCopy.notAFounderTitle}
      action={
        <LinkButton href={SHELL_PATHS.dashboard} size="sm">
          {monthlyUpdateCopy.toDashboard}
        </LinkButton>
      }
    >
      {monthlyUpdateCopy.notAFounder}
    </Notice>
  );
}
