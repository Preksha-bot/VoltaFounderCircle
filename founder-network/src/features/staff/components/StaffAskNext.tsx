/**
 * "Who to ask next" on a blocker's own page, for the staff role only (F14; ASSUMPTIONS E14, E9;
 * Preksha, 11 Dec): the founder Volta staff named to be asked about this blocker in the next
 * weekly email, why the last weekly run could not ask them if it could not, and the list to name
 * a founder from.
 *
 * A Server Component: it writes the lines, and hands the two controls (the list with its button,
 * and "Clear") to `StaffAskNextForm`, the section's one Client Component.
 *
 * For a blocker that cannot have a name, an Only Volta one or a closed one, it says why in one
 * line and shows no control.
 *
 * Privacy: this is the one screen that names who is asked about a blocker, and it is for Volta
 * staff alone. The founder who posted the blocker never learns it (spec 03 R15).
 */

import type { ReactElement } from 'react';

import { Card, Stack, Text } from '@/ui';

import { staffCopy } from '../copy';
import type { StaffAskNextView } from '../types';

import { StaffAskNextForm } from './StaffAskNextForm';
import { StaffNamedFounderLines } from './StaffNamedFounderLines';

/** Props of `StaffAskNext`. */
export interface StaffAskNextProps {
  readonly blockerId: string;
  /** What `staff.getStaffBlocker` returned as `askNext`. */
  readonly view: StaffAskNextView;
}

const copy = staffCopy.askNext;

/** Renders the section: the one line for a blocker that cannot have a name, or the whole part. */
export function StaffAskNext({ blockerId, view }: StaffAskNextProps): ReactElement {
  if (view.kind === 'not_available') {
    return (
      <Card as="section" heading={copy.heading}>
        <Text tone="muted">{copy.notAvailable[view.reason]}</Text>
      </Card>
    );
  }
  const { named, candidates } = view;
  return (
    <Card as="section" heading={copy.heading}>
      <Stack gap="4">
        <Text>{copy.lead}</Text>
        {named !== null && <StaffNamedFounderLines named={named} />}
        <StaffAskNextForm
          blockerId={blockerId}
          founderOptions={candidates.map((founder) => ({
            value: founder.personId,
            label: copy.founderChoice(founder.fullName, founder.companyName),
          }))}
          waitingFounderName={named?.state === 'waiting' ? named.founder.fullName : null}
        />
      </Stack>
    </Card>
  );
}
