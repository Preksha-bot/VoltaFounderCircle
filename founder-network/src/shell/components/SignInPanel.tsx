/**
 * STAND-IN. The stand-in sign-in page: pick a made-up person from a list grouped by role
 * (ASSUMPTIONS J1, J2). There are no passwords.
 *
 * The real Founder OS has its own sign-in (connection C1). This page, its action and the
 * stand-in session cookie go together when it is swapped in.
 *
 * A Server Component: nothing on this page needs a script.
 */

import type { ReactElement } from 'react';

import { EmptyState, LinkButton, Notice, PageHeader, Stack } from '@/ui';

import { signInCopy } from '../copy';
import type { SignInPageView } from '../types';

import { SignInForm } from './SignInForm';
import styles from './SignInPanel.module.css';

/** Props of `SignInPanel`. */
export interface SignInPanelProps {
  /** From `getSignInPage(ctx)`. */
  readonly view: SignInPageView;
  /** Where to go after sign-in: already made safe with `safeReturnTo`. */
  readonly returnTo: string;
  /** True when the last pick could not be signed in (`?failed=1`). */
  readonly hasFailed: boolean;
  /** The name of the person already signed in on this browser, or null. */
  readonly signedInName: string | null;
}

function isEmpty(view: SignInPageView): boolean {
  return view.companies.length === 0 && view.staff.length === 0 && view.coaches.length === 0;
}

/**
 * Renders the sign-in page inside its own `<main>` (it sits outside the shell).
 *
 * - A pick that did not work shows a message above the list, announced at once.
 * - Somebody already signed in is told who they are and can carry on, or pick another person.
 * - An empty stand-in OS says how to fill it, instead of showing an empty list.
 */
export function SignInPanel({
  view,
  returnTo,
  hasFailed,
  signedInName,
}: SignInPanelProps): ReactElement {
  return (
    <main className={styles.page}>
      <Stack gap="5">
        <PageHeader title={signInCopy.title} />
        {hasFailed && <Notice tone="error">{signInCopy.failed}</Notice>}
        {signedInName !== null && (
          <Notice
            action={
              <LinkButton href={returnTo} size="sm">
                {signInCopy.continueLink}
              </LinkButton>
            }
          >
            {signInCopy.signedInAs(signedInName)}
          </Notice>
        )}
        {isEmpty(view) ? (
          <EmptyState title={signInCopy.noPeople}>{signInCopy.noPeopleHint}</EmptyState>
        ) : (
          <SignInForm view={view} returnTo={returnTo} />
        )}
      </Stack>
    </main>
  );
}
