/**
 * How many founders found an answer helpful, as a line of text: what an answer from the
 * founder's own company shows in place of the "This helped" button (Preksha, 30 Nov; ASSUMPTIONS
 * F7). A founder cannot mark their own company's answer, but sees how it landed.
 *
 * Nothing at 0. No state; it renders wherever `SharedAnswerItem` is rendered.
 */

import type { ReactElement } from 'react';

import { Icon, Text } from '@/ui';

import { boardCopy } from '../copy';

/** Props of `HelpfulCountLine`. */
export interface HelpfulCountLineProps {
  /** How many founders marked the answer "This helped". */
  readonly count: number;
}

/** Renders "3 founders found this helpful" with a thumb, or nothing for a count of 0. */
export function HelpfulCountLine({ count }: HelpfulCountLineProps): ReactElement | null {
  if (count === 0) return null;
  return (
    <Text size="sm" tone="muted">
      <Icon name="thumbs-up" /> {boardCopy.helpfulCount(count)}
    </Text>
  );
}
