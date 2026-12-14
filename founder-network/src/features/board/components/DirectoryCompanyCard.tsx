/**
 * The card a company opens in the Founder directory (Preksha, 30 Nov: "logo, description,
 * website, and founder photo"; departs from Laura 20 Nov, L4, "name and company ... nothing
 * more detailed").
 *
 * WHAT IT SHOWS, top to bottom: the logo (or the initials mark) and the company's name; what the
 * company does, when it chose to show it; its website, when given, as a link that opens in a new
 * tab and shows the bare host; then each listed founder with their photo (or initials) and
 * name. A detail that was not given is left out entirely: no label, no placeholder, no gap.
 * There is no email address and no way to contact anyone: help between founders starts from a
 * blocker (ASSUMPTIONS A1).
 *
 * No directive: rendered inside the directory's Client Component, and on the server in tests.
 */

import type { ReactElement } from 'react';

import { SectionHeading, VisuallyHidden } from '@/ui';

import { boardCopy } from '../copy';
import { websiteHost } from '../directory-display';
import type { DirectoryEntry } from '../types';

import styles from './Directory.module.css';
import { DirectoryAvatar } from './DirectoryAvatar';
import { DirectoryLogo } from './DirectoryLogo';

/** Props of `DirectoryCompanyCard`. */
export interface DirectoryCompanyCardProps {
  readonly entry: DirectoryEntry;
  /** The id the company's button names in `aria-controls`. */
  readonly id: string;
}

/** Renders one company's card: only the details it gave. */
export function DirectoryCompanyCard({ entry, id }: DirectoryCompanyCardProps): ReactElement {
  return (
    <div id={id} className={styles.card}>
      <div className={styles.cardHeader}>
        <DirectoryLogo companyName={entry.companyName} logoUrl={entry.logoUrl} size="card" />
        <p className={styles.cardTitle}>{entry.companyName}</p>
      </div>
      {entry.companyDescription !== null && (
        <p className={styles.description}>{entry.companyDescription}</p>
      )}
      {entry.websiteUrl !== null && (
        <p className={styles.website}>
          <a href={entry.websiteUrl} target="_blank" rel="noopener noreferrer">
            {websiteHost(entry.websiteUrl)}
            <VisuallyHidden> {boardCopy.directoryOpensInNewTab}</VisuallyHidden>
          </a>
        </p>
      )}
      <SectionHeading level={3} variant="label">
        {boardCopy.directoryFoundersLabel(entry.founders.length)}
      </SectionHeading>
      <ul className={styles.founders}>
        {entry.founders.map((founder, position) => (
          // Names are what is shown; the position keeps two founders of one name apart.
          <li key={`${position}-${founder.fullName}`} className={styles.founder}>
            <DirectoryAvatar fullName={founder.fullName} photoUrl={founder.photoUrl} />
            <span>{founder.fullName}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
