/**
 * One number with its label, for the row of counts at the top of the staff dashboard.
 */

import type { ReactElement } from 'react';

import styles from './StatTile.module.css';

/** Props for {@link StatTile}. */
export interface StatTileProps {
  /** What the number counts. */
  readonly label: string;
  /** The number, or a short formatted value such as "12 days". */
  readonly value: number | string;
  /** An optional small line under the value. */
  readonly hint?: string;
}

/** Renders a bordered tile with a small label, a large value and an optional hint. */
export function StatTile({ label, value, hint }: StatTileProps): ReactElement {
  return (
    <div className={styles.tile}>
      <p className={styles.label}>{label}</p>
      <p className={styles.value}>{value}</p>
      {hint !== undefined && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}
