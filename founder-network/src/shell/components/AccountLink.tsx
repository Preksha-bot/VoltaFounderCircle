/**
 * STAND-IN. The account control at the right of the stand-in Founder OS's top bar (spec 09 Part
 * B, "Page shell": "shows the company name for a founder or "{name} · Volta" for staff, with an
 * up-down icon").
 *
 * In the earlier stand-in it opened a menu of made-up accounts. Here it is a plain link to the
 * stand-in sign-in page, where another made-up person can be picked (ASSUMPTIONS J1): one list
 * of people, in one place. The real Founder OS has its own account control.
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import { SIGN_IN_PATH } from '@/app-context/return-to';
import { VisuallyHidden } from '@/ui';

import { shellCopy } from '../copy';

import styles from './AccountLink.module.css';
import { ShellIcon } from './ShellIcon';

/** Props of `AccountLink`. */
export interface AccountLinkProps {
  /** `ShellView.topBarAccount`: the company for a founder, "{name} · Volta" otherwise. */
  readonly label: string;
}

/** Renders who is signed in as a link to the stand-in sign-in page. */
export function AccountLink({ label }: AccountLinkProps): ReactElement {
  return (
    <Link href={SIGN_IN_PATH} className={styles.account}>
      <span className={styles.name}>
        <VisuallyHidden>{shellCopy.accountLabel} </VisuallyHidden>
        {label}
        <VisuallyHidden>, {shellCopy.switchPerson}</VisuallyHidden>
      </span>
      <span className={styles.icon}>
        <ShellIcon name="switch" />
      </span>
    </Link>
  );
}
