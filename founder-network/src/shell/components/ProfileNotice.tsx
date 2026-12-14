/**
 * STAND-IN. The monthly form's yellow line, "Changes to your team or funding? Add them to your
 * company profile.", shown above and below the questions as the Founder OS shows it today
 * (Preksha's screenshot, 27 Nov).
 *
 * "company profile" is a link in the OS. The company profile page is the OS's and is not here, so
 * the words are drawn as a link and lead nowhere, like the menu's "Company" row.
 */

import type { ReactElement } from 'react';

import { monthlyUpdateCopy } from '../copy';

import styles from './MonthlyUpdateForm.module.css';

/** Renders the line. */
export function ProfileNotice(): ReactElement {
  const { before, link, after } = monthlyUpdateCopy.profileNotice;
  return (
    <p className={styles.profileNotice}>
      {before}
      <span className={styles.profileLink}>{link}</span>
      {after}
    </p>
  );
}
