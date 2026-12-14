/**
 * Rows of "name: value", such as "How they can reach you" and "How to book" on the help
 * screens (spec 04), or the facts about one blocker on the staff dashboard.
 *
 * Marked up as a description list, so a screen reader pairs each name with its value.
 */

import type { ReactElement, ReactNode } from 'react';

import styles from './DefinitionList.module.css';

/** One row of a {@link DefinitionList}. */
export interface DefinitionItem {
  /** The name of the value. Must be unique within the list. */
  readonly term: string;
  /** The value. */
  readonly description: ReactNode;
  /** An optional control at the right of the row, such as a "Change" button. */
  readonly action?: ReactNode;
}

/** Props for {@link DefinitionList}. */
export interface DefinitionListProps {
  /** The rows, in order. */
  readonly items: readonly DefinitionItem[];
}

/** Renders a `<dl>`: name beside value on a wide screen, name above value on a narrow one. */
export function DefinitionList({ items }: DefinitionListProps): ReactElement {
  return (
    <dl className={styles.list}>
      {items.map((item) => (
        <div key={item.term} className={styles.row}>
          <dt className={styles.term}>{item.term}</dt>
          <dd className={styles.description}>
            <div className={styles.value}>{item.description}</div>
            {item.action !== undefined && <div className={styles.action}>{item.action}</div>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
