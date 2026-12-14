/**
 * STAND-IN. One group of made-up people on the stand-in sign-in page, each as a button that
 * signs in as that person (ASSUMPTIONS J1).
 *
 * The buttons are plain submit buttons of the form around them (`SignInPanel`): each carries
 * the person's sign-in id as `personId`, so picking a person works with no script.
 */

import type { ReactElement } from 'react';

import { Badge, Button } from '@/ui';

import { signInCopy } from '../copy';
import type { SignInPerson } from '../types';

import styles from './SignInPanel.module.css';

/** Props of `SignInPeople`. */
export interface SignInPeopleProps {
  /** The people of one group: a company's founders, Volta staff, or the coaches. */
  readonly people: readonly SignInPerson[];
}

/**
 * Renders the people as a list of buttons. A founder the Founders Circle is not switched on
 * for (I3) is marked, so whoever demonstrates the pilot list knows who to pick.
 */
export function SignInPeople({ people }: SignInPeopleProps): ReactElement {
  return (
    <ul className={styles.people}>
      {people.map((person) => (
        <li key={person.personId} className={styles.person}>
          <Button
            type="submit"
            size="sm"
            name="personId"
            value={person.personId}
            aria-label={signInCopy.signInAs(person.fullName)}
          >
            {person.fullName}
          </Button>
          {!person.hasNetwork && <Badge tone="outline">{signInCopy.noNetwork}</Badge>}
        </li>
      ))}
    </ul>
  );
}
