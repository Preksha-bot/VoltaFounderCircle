/**
 * A topic written the one way the drafts write it: "Broad › Specific".
 *
 * The pattern is spec 02, B2 ("Sales › First paying customer") and spec 03, B5. Keeping it in
 * one place means the board, the preview card, the founder's own cards and Find help cannot
 * drift into different separators.
 *
 * A topic a founder typed with no subtopic of its own is its own subtopic (30 Nov): when the two
 * names are the same, ignoring capitals and spacing, the name is shown once.
 *
 * `look="strong"` (30 Nov) draws the label a step bigger and bold, for a card whose topic is its
 * main line: Preksha found it too small on the founder's own blocker cards, "How can I help?",
 * Find help and the preview card. Since 11 Dec (ASSUMPTIONS B20) the founder's own blocker views
 * no longer use it: they wrap the label, with who sees the blocker, in the blockers feature's own
 * bold italic line, and the label inherits that.
 */

import type { ReactElement } from 'react';

import { classNames } from './class-names';
import styles from './TopicLabel.module.css';

/** Props for {@link TopicLabel}. */
export interface TopicLabelProps {
  /** The broad topic's name, such as "Sales". */
  readonly broad: string;
  /** The specific topic's name, such as "First paying customer". Left out when there is none. */
  readonly specific?: string;
  /**
   * `inherit` (the default) takes the surrounding text's size and weight. `strong` is 14px and
   * bold in the main text colour, whatever surrounds it: a card's topic line.
   */
  readonly look?: 'inherit' | 'strong';
}

/** The form two names are compared in: capitals and spacing ignored. */
function comparable(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Renders "Broad › Specific" as inline text, or the broad topic alone. Wrap in `Tag` for a pill. */
export function TopicLabel({ broad, specific, look = 'inherit' }: TopicLabelProps): ReactElement {
  const isSameName = specific !== undefined && comparable(specific) === comparable(broad);
  return (
    <span className={classNames(styles.topic, look === 'strong' && styles.strong)}>
      {broad}
      {specific !== undefined && !isSameName && (
        <>
          <span className={styles.separator}>{' › '}</span>
          {specific}
        </>
      )}
    </span>
  );
}
