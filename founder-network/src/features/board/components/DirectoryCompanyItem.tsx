/**
 * One company in the Founder directory: its logo (or initials), its name and its listed
 * founders' names, as one button that opens the company's card in place under it (Preksha,
 * 30 Nov). A disclosure, not a modal: the button carries `aria-expanded`, and while the card is
 * open it names the card in `aria-controls`.
 *
 * Controlled: the list (`DirectoryList`) says whether this card is open and is told of a press,
 * so it can keep one card open at a time.
 *
 * No directive: rendered inside the directory's Client Component, and on the server in tests.
 */

import { useId, type ReactElement } from 'react';

import { boardCopy } from '../copy';
import type { DirectoryEntry } from '../types';

import styles from './Directory.module.css';
import { DirectoryCompanyCard } from './DirectoryCompanyCard';
import { DirectoryLogo } from './DirectoryLogo';

/** Props of `DirectoryCompanyItem`. */
export interface DirectoryCompanyItemProps {
  readonly entry: DirectoryEntry;
  /** Whether the company's card is open. */
  readonly isOpen: boolean;
  /** Called when the button is pressed, to open or close the card. */
  readonly onToggle: () => void;
}

/** Renders one company as a list item: the button, and its card while open. */
export function DirectoryCompanyItem({
  entry,
  isOpen,
  onToggle,
}: DirectoryCompanyItemProps): ReactElement {
  const cardId = useId();
  const founderNames = entry.founders.map((founder) => founder.fullName);
  return (
    <li className={styles.item}>
      <h2 className={styles.heading}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={isOpen}
          aria-controls={isOpen ? cardId : undefined}
          onClick={onToggle}
        >
          <DirectoryLogo companyName={entry.companyName} logoUrl={entry.logoUrl} size="list" />
          <span className={styles.names}>
            <span className={styles.companyName}>{entry.companyName}</span>
            <span className={styles.founderNames}>
              {boardCopy.directoryFounderNames(founderNames)}
            </span>
          </span>
          <span className={styles.chevron} aria-hidden="true" />
        </button>
      </h2>
      {isOpen && <DirectoryCompanyCard id={cardId} entry={entry} />}
    </li>
  );
}
