/**
 * The one small line under a control that says its last change is saved, or why it was not
 * (connection C9). A failure is announced at once and a success politely: `InlineMessage` sets
 * the live roles.
 *
 * It has no directive of its own: it is rendered only by the section's Client Components.
 */

import type { ReactNode } from 'react';

import { InlineMessage } from '@/ui';

import { settingsCopy } from '../copy';

import type { SaveStatus } from './save-request';

/** Props of `SaveStatusLine`. */
export interface SaveStatusLineProps {
  /** What the control remembers about its last save. */
  readonly status: SaveStatus;
}

/** Renders "Saved.", the failure's own message, or nothing while there is nothing to report. */
export function SaveStatusLine({ status }: SaveStatusLineProps): ReactNode {
  if (status.kind === 'idle') return null;
  if (status.kind === 'saved') {
    return <InlineMessage tone="success">{settingsCopy.saved}</InlineMessage>;
  }
  return <InlineMessage tone="error">{status.message}</InlineMessage>;
}
