'use client';

/**
 * The warning Volta staff see in the page before a blocker is closed or taken down (F14;
 * ASSUMPTIONS I5, B18; Preksha, 11 Dec: "do give warnings before doing both").
 *
 * Neither can be undone, so these are the two places on Volta's side where a press is asked for
 * twice. The card says what will happen, and offers the button that does it and the button that
 * closes the card and changes nothing. It looks and behaves as the founder's own take-down
 * warning does (`blockers/components/TakeDownWarning.tsx`): the keeping button takes the
 * keyboard's focus when the card opens, so Enter on a card opened by mistake changes nothing;
 * the doing button shows that it is working and both are switched off meanwhile; a failure is
 * said in the card, which stays open.
 *
 * Nothing is saved until the doing button is pressed here: the card is the page's own state.
 */

import type { ReactElement } from 'react';

import { Button, Card, Inline, Notice, Stack, Text } from '@/ui';

/** Props of `StaffWarningCard`. */
export interface StaffWarningCardProps {
  /** The question, as the card's heading: "Take this blocker down?". */
  readonly heading: string;
  /** What will happen, and that it cannot be undone. */
  readonly body: string;
  /** The label of the button that does it, and what it says while working. */
  readonly confirmLabel: string;
  readonly workingLabel: string;
  /** `danger` for a removal, `primary` for a close. */
  readonly confirmVariant: 'danger' | 'primary';
  /** The label of the button that closes the card and changes nothing. */
  readonly keepLabel: string;
  /** True while the request is on its way. */
  readonly isWorking: boolean;
  /** The message of a request that failed or was refused, or null. */
  readonly failure: string | null;
  /** Called by the doing button. */
  readonly onConfirm: () => void;
  /** Called by the keeping button: closes the warning. */
  readonly onKeep: () => void;
}

/** Renders the warning with its two buttons. */
export function StaffWarningCard({
  heading,
  body,
  confirmLabel,
  workingLabel,
  confirmVariant,
  keepLabel,
  isWorking,
  failure,
  onConfirm,
  onKeep,
}: StaffWarningCardProps): ReactElement {
  return (
    <Card as="section" heading={heading}>
      <Stack gap="4">
        <Text>{body}</Text>
        {failure !== null && <Notice tone="error">{failure}</Notice>}
        <Inline gap="2">
          <Button
            variant={confirmVariant}
            pending={isWorking}
            pendingLabel={workingLabel}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
          <Button autoFocus disabled={isWorking} onClick={onKeep}>
            {keepLabel}
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
