/**
 * The Founders Circle's section of the Settings page (connection C9; spec 01 E-3; spec 03 R4;
 * ASSUMPTIONS F6, G12, H5; Laura 20 Nov, L4).
 *
 * WHERE IT GOES: the stand-in Settings page (`src/app/(os)/settings/page.tsx`, the shell's). The
 * page loads `getNetworkSettingsSection(ctx)` and renders this only when the result is not null.
 * The weekly email's "Choose what's in this email" link lands here after sign-in (H5), so the
 * section's root element carries `id="founder-network"`.
 *
 * WHAT IT RENDERS, top to bottom, under its own title ("Founders Circle", a level-2 heading, so
 * the host needs none):
 * 1. The weekly email: one switch for the whole email, then one for each of its four parts.
 * 2. How a founder you helped can reach you: email, Slack member ID, booking link, video link.
 *    The Slack field takes the member ID the founder pastes in, with a hint saying where to
 *    find it (Slack profile, More, "Copy member ID": spec 07 G3, route a; G18). There is no
 *    phone number field (G17).
 * 3. The Founder directory: one switch, showing `view.settings.directory.isListed`, with a line
 *    saying what the directory shows. It starts where Volta's consent list puts it (connection
 *    C11): on for a founder who said yes on the consent form, with a line saying so, and off for
 *    one who did not. A tap is the founder's own choice from then on (F6).
 * 4. What you've been through: the board feature's `MyBeenThereList`, given `view.beenThere`.
 *    Its remove control and its empty line are the board's.
 *
 * Each switch saves on its own tap (no Save button for switches, no confirm). The contact
 * fields save together. A failed save keeps what the founder entered and shows the message.
 *
 * A Server Component. The controls are three small Client Components of this feature, each
 * handed only the founder's own values.
 */

import type { ReactNode } from 'react';

import { MyBeenThereList } from '@/features/board';
import { Card, SectionHeading, Stack, Text } from '@/ui';

import { SETTINGS_SECTION_ID } from '../addresses';
import { settingsCopy } from '../copy';
import { isListedByConsentListAlone } from '../directory-listing';
import type { NetworkSettingsSectionView } from '../types';

import { ContactDetailsForm } from './ContactDetailsForm';
import { DigestSwitchList } from './DigestSwitchList';
import { DirectorySwitch } from './DirectorySwitch';
import styles from './NetworkSettingsSection.module.css';

/** The `id` of the section's title, which names the section for a screen reader. */
const SECTION_TITLE_ID = `${SETTINGS_SECTION_ID}-title`;

/** Props of `NetworkSettingsSection`. */
export interface NetworkSettingsSectionProps {
  /** From `getNetworkSettingsSection(ctx)`. Never null here. */
  readonly view: NetworkSettingsSectionView;
}

/** Renders the Founders Circle's settings for the signed-in founder. */
export function NetworkSettingsSection({ view }: NetworkSettingsSectionProps): ReactNode {
  const { settings, beenThere, isSlackLinkAvailable } = view;
  return (
    <section id={SETTINGS_SECTION_ID} aria-labelledby={SECTION_TITLE_ID} className={styles.section}>
      <Stack gap="5">
        <SectionHeading id={SECTION_TITLE_ID}>{settingsCopy.title}</SectionHeading>

        <Card as="section" heading={settingsCopy.weeklyEmail.heading} headingLevel={3}>
          <Stack gap="3">
            <Text size="sm" tone="muted">
              {settingsCopy.weeklyEmail.lead}
            </Text>
            <DigestSwitchList switches={settings.switches} />
          </Stack>
        </Card>

        <Card as="section" heading={settingsCopy.contact.heading} headingLevel={3}>
          <Stack gap="3">
            <Text size="sm" tone="muted">
              {settingsCopy.contact.lead}
            </Text>
            <ContactDetailsForm
              contact={settings.contact}
              isSlackLinkAvailable={isSlackLinkAvailable}
            />
          </Stack>
        </Card>

        <Card as="section" heading={settingsCopy.directory.heading} headingLevel={3}>
          <DirectorySwitch
            isListed={settings.directory.isListed}
            isListedByConsentListAlone={isListedByConsentListAlone(settings.directory)}
          />
        </Card>

        <Card as="section" heading={settingsCopy.beenThere.heading} headingLevel={3}>
          <Stack gap="3">
            <Text size="sm" tone="muted">
              {settingsCopy.beenThere.lead}
            </Text>
            <MyBeenThereList topics={beenThere} />
          </Stack>
        </Card>
      </Stack>
    </section>
  );
}
