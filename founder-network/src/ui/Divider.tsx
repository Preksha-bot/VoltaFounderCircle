/**
 * A hairline between two parts of a card or a page, such as the line between a preview card's
 * wording and its "who sees this" choice (spec 09, step 3).
 */

import type { ReactElement } from 'react';

import styles from './Divider.module.css';

/** Renders a horizontal rule. It adds no space of its own: the surrounding `Stack` sets the gap. */
export function Divider(): ReactElement {
  return <hr className={styles.divider} />;
}
