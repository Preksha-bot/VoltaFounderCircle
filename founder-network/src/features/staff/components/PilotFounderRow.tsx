/**
 * One founder in the pilot list's editor: their name, a small line under it, and the one button
 * that changes whether the network is on for them (F14; ASSUMPTIONS I3).
 *
 * It carries no directive of its own: it is rendered only inside `PilotListEditor`, a Client
 * Component, which hands it the handler.
 */

import type { ReactElement } from 'react';

import { Button, Card, Inline, Stack, Text } from '@/ui';

/** Props of `PilotFounderRow`. */
export interface PilotFounderRowProps {
  /** Who the row is about: a name and the line under it. */
  readonly founder: { readonly fullName: string; readonly detail: string };
  /** The button's text: "Remove" or "Put on the list". */
  readonly label: string;
  /** The button's text while this row's change is being saved. */
  readonly pendingLabel: string;
  /** The button's accessible name, which names the founder. */
  readonly accessibleLabel: string;
  /** True while this row's change is being saved. */
  readonly isPending: boolean;
  /** True while any row's change is being saved: one change at a time. */
  readonly isDisabled: boolean;
  /** Called when the button is pressed. */
  readonly onPress: () => void;
}

/** Renders one list item with the founder on the left and the button on the right. */
export function PilotFounderRow({
  founder,
  label,
  pendingLabel,
  accessibleLabel,
  isPending,
  isDisabled,
  onPress,
}: PilotFounderRowProps): ReactElement {
  return (
    <Card as="li" variant="item">
      <Inline justify="between">
        <Stack gap="0">
          <Text as="span" weight="medium">
            {founder.fullName}
          </Text>
          <Text as="span" size="xs" tone="muted">
            {founder.detail}
          </Text>
        </Stack>
        <Button
          size="sm"
          onClick={onPress}
          pending={isPending}
          pendingLabel={pendingLabel}
          disabled={isDisabled}
          aria-label={accessibleLabel}
        >
          {label}
        </Button>
      </Inline>
    </Card>
  );
}
