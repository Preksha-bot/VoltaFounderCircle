'use client';

/**
 * The warning "Take down" opens on the founder's own open blocker, in the page, before anything
 * is removed (ASSUMPTIONS B18, which replaces B11).
 *
 * Taking a blocker down removes it from everywhere and cannot be undone, so this is the one
 * place in the feature where a press is asked for twice. The card says what will go, and offers
 * "Take down", which removes the blocker, and "Keep it", which closes the card and changes
 * nothing. "Keep it" takes the keyboard's focus when the card opens, so Enter on a card opened by
 * mistake keeps the blocker.
 *
 * Nothing is removed until "Take down" is pressed here: the card is the page's own state.
 */

import type { ReactElement } from 'react';

import { Button, Card, Inline, Notice, Stack, Text } from '@/ui';

import { takeDownCopy } from '../copy';

/** Props of `TakeDownWarning`. */
export interface TakeDownWarningProps {
  /** True while the blocker is being taken down. */
  readonly isWorking: boolean;
  /** The message of a take-down that failed, or null. */
  readonly failure: string | null;
  /** Called by "Take down": removes the blocker. */
  readonly onConfirm: () => void;
  /** Called by "Keep it": closes the warning. */
  readonly onKeep: () => void;
}

/** Renders the warning with its "Take down" and "Keep it". */
export function TakeDownWarning({
  isWorking,
  failure,
  onConfirm,
  onKeep,
}: TakeDownWarningProps): ReactElement {
  return (
    <Card as="section" heading={takeDownCopy.warningHeading}>
      <Stack gap="4">
        <Text>{takeDownCopy.warningBody}</Text>
        {failure !== null && <Notice tone="error">{failure}</Notice>}
        <Inline gap="2">
          <Button
            variant="danger"
            pending={isWorking}
            pendingLabel={takeDownCopy.working}
            onClick={onConfirm}
          >
            {takeDownCopy.confirm}
          </Button>
          <Button autoFocus disabled={isWorking} onClick={onKeep}>
            {takeDownCopy.keep}
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
