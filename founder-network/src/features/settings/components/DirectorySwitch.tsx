'use client';

/**
 * The Founder directory switch (ASSUMPTIONS F6; spec 01 P-10; Laura 20 Nov, L4).
 *
 * The switch starts where Volta's consent list puts it: on for a founder who said yes on the
 * consent form, off for one who did not. On lists their name and their company to the other
 * founders in the network; nothing else of their settings is ever shown to anyone. The line
 * under the label says what is shown, so a founder switches on knowing it (spec 01 G-11). A tap
 * is the founder's own choice and stands from then on.
 *
 * Not in the drafts: while the switch is on only because of the consent list, a line under it
 * says so, because the founder never switched it on themselves. The line goes once a tap is
 * saved. (The change set allows the line; no draft gives it.)
 *
 * It saves on its own tap, with no confirm (phase2-code-standards, section 5). The switch moves
 * at once and shows the tap while its save is on its way; after that it shows what is saved, so
 * a refused save puts it back and the reason is shown.
 *
 * A Client Component because a tap saves. Its two props are the founder's own: whether they
 * are listed, and whether that is the consent list's doing alone.
 */

import { useState, type ReactNode } from 'react';

import { InlineMessage, Stack, Switch } from '@/ui';

import { setDirectoryListingAction } from '../actions';
import { settingsCopy } from '../copy';

import { NOTHING_TO_REPORT, SAVED, sendSave, type SaveStatus } from './save-request';
import { SaveStatusLine } from './SaveStatusLine';

const copy = settingsCopy.directory;

/** Props of `DirectorySwitch`. */
export interface DirectorySwitchProps {
  /**
   * Whether the founder is in the directory now (`DirectoryListing.isListed`): they switched
   * themselves on, or made no choice and are on Volta's consent list (F6).
   */
  readonly isListed: boolean;
  /**
   * True while they are listed although they never used the switch: the consent list put them
   * there (`isListedByConsentListAlone`). The switch then says why it is on.
   */
  readonly isListedByConsentListAlone: boolean;
}

/** Renders the one switch that lists the founder in the Founder directory, or takes them off. */
export function DirectorySwitch({
  isListed: savedIsListed,
  isListedByConsentListAlone,
}: DirectorySwitchProps): ReactNode {
  const [isListed, setIsListed] = useState(savedIsListed);
  // False once a tap is saved: from then on the position is the founder's own choice (F6).
  const [isConsentListDeciding, setIsConsentListDeciding] = useState(isListedByConsentListAlone);
  // The founder's tap while its save is on its way; null when no save is waiting.
  const [waitingTap, setWaitingTap] = useState<boolean | null>(null);
  const [status, setStatus] = useState<SaveStatus>(NOTHING_TO_REPORT);

  async function saveListing(isNowListed: boolean): Promise<void> {
    setStatus(NOTHING_TO_REPORT);
    setWaitingTap(isNowListed);
    const result = await sendSave(() => setDirectoryListingAction({ isListed: isNowListed }));
    // A later tap that is still on its way holds the other position: it is left waiting.
    setWaitingTap((current) => (current === isNowListed ? null : current));
    if (result.ok) {
      setIsListed(result.value);
      setIsConsentListDeciding(false);
      setStatus(SAVED);
      return;
    }
    setStatus({ kind: 'failed', message: result.error.message });
  }

  const isShownAsListed = waitingTap ?? isListed;

  return (
    <Stack gap="2">
      <Switch
        name="directory"
        label={copy.switch.label}
        hint={copy.switch.hint}
        checked={isShownAsListed}
        onChange={(event) => void saveListing(event.currentTarget.checked)}
      />
      {isConsentListDeciding && isShownAsListed && (
        <InlineMessage>{copy.listedByConsentListNote}</InlineMessage>
      )}
      <SaveStatusLine status={status} />
    </Stack>
  );
}
