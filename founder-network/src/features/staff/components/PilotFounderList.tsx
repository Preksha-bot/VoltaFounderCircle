/**
 * One of the pilot section's two lists: founders, each with the one button that changes whether
 * the network is on for them (F14; ASSUMPTIONS I3).
 *
 * It holds no state and carries no directive of its own: it is rendered only inside
 * `PilotListEditor`, a Client Component, which hands it the rows and the handler.
 */

import type { ReactElement } from 'react';

import { Stack } from '@/ui';

import { PilotFounderRow } from './PilotFounderRow';

/** One founder as a pilot list shows them. */
export interface PilotListFounder {
  /** The founder's sign-in id. */
  readonly personId: string;
  readonly fullName: string;
  /** The small line under the name. */
  readonly detail: string;
}

/** The words of the one button every row of a list carries. */
export interface PilotListButtonWording {
  /** The button's text: "Remove" or "Put on the list". */
  readonly label: string;
  /** The button's text while that row's change is being saved. */
  readonly pendingLabel: string;
  /** The button's accessible name, which names the founder. */
  readonly accessibleLabel: (founderName: string) => string;
}

/** Props of `PilotFounderList`. */
export interface PilotFounderListProps<Founder extends PilotListFounder> {
  /** The rows to show, already narrowed by the search. */
  readonly founders: readonly Founder[];
  readonly wording: PilotListButtonWording;
  /** The founder whose change is being saved, or null when none is. */
  readonly savingPersonId: string | null;
  /** Called with the founder whose button was pressed. */
  readonly onPress: (founder: Founder) => void;
}

/** Renders the rows as a list, or nothing when there is none: an empty list is not announced. */
export function PilotFounderList<Founder extends PilotListFounder>({
  founders,
  wording,
  savingPersonId,
  onPress,
}: PilotFounderListProps<Founder>): ReactElement | null {
  if (founders.length === 0) return null;
  return (
    <Stack as="ul" gap="2">
      {founders.map((founder) => (
        <PilotFounderRow
          key={founder.personId}
          founder={founder}
          label={wording.label}
          pendingLabel={wording.pendingLabel}
          accessibleLabel={wording.accessibleLabel(founder.fullName)}
          isPending={savingPersonId === founder.personId}
          // One change at a time: every row waits while any row is being saved.
          isDisabled={savingPersonId !== null}
          onPress={() => onPress(founder)}
        />
      ))}
    </Stack>
  );
}
