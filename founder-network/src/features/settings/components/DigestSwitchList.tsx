'use client';

/**
 * The weekly email's five switches: one for the whole email, then one for each of its four
 * parts in the email's own order (spec 01 E-2, E-3, G-16; spec 07 A3.2).
 *
 * Each switch saves on its own tap: no Save button and no confirm (phase2-code-standards,
 * section 5, "one tap wherever a tap will do"). The switch moves at once and shows the tap while
 * its save is on its way; after that it shows what is saved, so a refused save puts it back and
 * the reason is shown. A change applies to the very next email, because the digest job reads the
 * switches when it sends (spec 07 A3.11).
 *
 * Not in the drafts: while the whole email is off, the four part switches keep their positions
 * and can still be changed, and one line says they are kept for when the email is switched back
 * on. The drafts say only that both kinds of switch exist (spec 01 E-3).
 *
 * A Client Component because a tap saves. Its props are the founder's own five switches.
 */

import { useState, type ReactNode } from 'react';

import { Divider, InlineMessage, SectionHeading, Stack, Switch } from '@/ui';

import { setDigestSwitchAction } from '../actions';
import { settingsCopy } from '../copy';
import {
  DIGEST_PART_SWITCH_NAMES,
  shownSwitch,
  switchChange,
  withSwitch,
  withTapAnswered,
  type WaitingTaps,
} from '../digest-switches';
import type { DigestSwitchName, DigestSwitches } from '../types';

import { NOTHING_TO_REPORT, SAVED, sendSave, type SaveStatus } from './save-request';
import { SaveStatusLine } from './SaveStatusLine';

const copy = settingsCopy.weeklyEmail;

/** Props of `DigestSwitchList`. */
export interface DigestSwitchListProps {
  /** The five switches as saved, from `getNetworkSettingsSection`. */
  readonly switches: DigestSwitches;
}

/** Renders the five switches of the weekly email, each saving on its own tap. */
export function DigestSwitchList({ switches: savedSwitches }: DigestSwitchListProps): ReactNode {
  const [saved, setSaved] = useState(savedSwitches);
  const [waiting, setWaiting] = useState<WaitingTaps>({});
  const [status, setStatus] = useState<SaveStatus>(NOTHING_TO_REPORT);

  async function saveSwitch(name: DigestSwitchName, isOn: boolean): Promise<void> {
    setStatus(NOTHING_TO_REPORT);
    setWaiting((current) => ({ ...current, ...switchChange(name, isOn) }));
    const result = await sendSave(() => setDigestSwitchAction({ name, isOn }));
    setWaiting((current) => withTapAnswered(current, name, isOn));
    if (result.ok) {
      // Only this switch is taken from the answer: another one tapped meanwhile has its own.
      setSaved((current) => withSwitch(current, name, isOn));
      setStatus(SAVED);
      return;
    }
    setStatus({ kind: 'failed', message: result.error.message });
  }

  function renderSwitch(name: DigestSwitchName): ReactNode {
    return (
      <Switch
        key={name}
        name={name}
        label={copy.switches[name].label}
        hint={copy.switches[name].hint}
        checked={shownSwitch(saved, waiting, name)}
        onChange={(event) => void saveSwitch(name, event.currentTarget.checked)}
      />
    );
  }

  return (
    <Stack gap="3">
      {renderSwitch('digest')}
      {!shownSwitch(saved, waiting, 'digest') && (
        <InlineMessage>{copy.wholeEmailOffNote}</InlineMessage>
      )}
      <Divider />
      <SectionHeading level={4} variant="label">
        {copy.partsLabel}
      </SectionHeading>
      <Stack gap="2">{DIGEST_PART_SWITCH_NAMES.map(renderSwitch)}</Stack>
      <SaveStatusLine status={status} />
    </Stack>
  );
}
