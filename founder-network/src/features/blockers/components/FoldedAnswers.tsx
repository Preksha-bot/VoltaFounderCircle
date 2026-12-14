'use client';

/**
 * The answers on a founder's own blocker card, folded to one line (spec 03 R44, B5; U5).
 *
 * With three or four cards the top of the network page grows tall, so on all but the newest card
 * the answers show as one line, "2 answers on this topic · Show". One tap opens them in place;
 * nothing is loaded and nothing is saved: the answers were rendered on the server and arrive as
 * `children`.
 *
 * The one Client Component of the network page's top section: it holds whether the line is open.
 */

import { useState, type ReactElement, type ReactNode } from 'react';

import { Button } from '@/ui';

import { foldedAnswersLine } from '../copy';

/** Props of `FoldedAnswers`. */
export interface FoldedAnswersProps {
  /** How many answers the card holds: 1 or 2 (F4). */
  readonly answerCount: number;
  /** The answers as the card shows them unfolded. */
  readonly children: ReactNode;
}

/** Renders the one folded line, or the answers once it was tapped. */
export function FoldedAnswers({ answerCount, children }: FoldedAnswersProps): ReactElement {
  const [isShown, setIsShown] = useState(false);
  if (isShown) return <>{children}</>;

  return (
    <div>
      <Button variant="link" aria-expanded={false} onClick={() => setIsShown(true)}>
        {foldedAnswersLine(answerCount)}
      </Button>
    </div>
  );
}
