/**
 * STAND-IN. The form of the stand-in sign-in page: every made-up person as a button, founders
 * under their company, then Volta staff, then the coaches (ASSUMPTIONS J1, J2).
 *
 * One plain `<form>` on the shell's own Server Action, so picking a person works with no
 * script. `returnTo` rides along in a hidden field and is checked again on the server
 * (`safeReturnTo`), because anyone can write anything into a form.
 */

import type { ReactElement } from 'react';

import { Card, Stack } from '@/ui';

import { signInFromForm } from '../actions';
import { signInCopy } from '../copy';
import type { SignInPageView } from '../types';

import styles from './SignInPanel.module.css';
import { SignInPeople } from './SignInPeople';

/** Props of `SignInForm`. */
export interface SignInFormProps {
  /** From `getSignInPage(ctx)`. */
  readonly view: SignInPageView;
  /** Where to go after sign-in: already made safe with `safeReturnTo`. */
  readonly returnTo: string;
}

/** Renders the three groups of people, leaving out a group that has nobody in it. */
export function SignInForm({ view, returnTo }: SignInFormProps): ReactElement {
  return (
    <form action={signInFromForm}>
      <input type="hidden" name="returnTo" value={returnTo} />
      <Stack gap="5">
        {view.companies.length > 0 && (
          <Card as="section" heading={signInCopy.founders}>
            <Stack gap="4">
              {view.companies.map((company) => (
                <div key={company.companyName} className={styles.company}>
                  <h3 className={styles.companyName}>{company.companyName}</h3>
                  <SignInPeople people={company.founders} />
                </div>
              ))}
            </Stack>
          </Card>
        )}
        {view.staff.length > 0 && (
          <Card as="section" heading={signInCopy.staff}>
            <SignInPeople people={view.staff} />
          </Card>
        )}
        {view.coaches.length > 0 && (
          <Card as="section" heading={signInCopy.coaches}>
            <SignInPeople people={view.coaches} />
          </Card>
        )}
      </Stack>
    </form>
  );
}
