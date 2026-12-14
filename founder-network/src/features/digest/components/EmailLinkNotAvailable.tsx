/**
 * What a no-login Confirm page shows while the Founders Circle is switched off (ASSUMPTIONS I3,
 * I4; CONTRACTS, section 0 rule 7 and position 14).
 *
 * WHERE IT GOES: `src/app/email/[action]/[token]/page.tsx`, for "Not this time" and "Did you and
 * … talk?" when the off switch is set. "Stop these emails" never shows it: that link keeps
 * working whatever the switch says (I4).
 *
 * WHAT IT RENDERS: the same plain notice every page of the network shows when it is not
 * available, and nothing else of the feature: no headline, no answer, no button.
 *
 * A Server Component: it holds no state.
 */

import type { ReactElement } from 'react';

import { accessError, type AccessRefusal } from '@/app-context/access';
import { ConfirmLayout, Notice } from '@/ui';

import { confirmPageCopy } from '../copy';

/** Props of `EmailLinkNotAvailable`. */
export interface EmailLinkNotAvailableProps {
  /** Why the page is not available, from `checkAccess('anyone', …)`. */
  readonly reason: AccessRefusal;
}

/** Renders the not-available notice on the bare Confirm layout. */
export function EmailLinkNotAvailable({ reason }: EmailLinkNotAvailableProps): ReactElement {
  return (
    <ConfirmLayout title={confirmPageCopy.notAvailableTitle}>
      <Notice>{accessError(reason).message}</Notice>
    </ConfirmLayout>
  );
}
