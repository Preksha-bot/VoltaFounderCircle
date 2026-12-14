/**
 * STAND-IN. `/settings`: a stand-in for the Founder OS settings page, carrying the Founder
 * network's section (connection C9).
 *
 * The page is the OS's own, so it opens for any signed-in person. Our section is there exactly
 * when `settings.getNetworkSettingsSection` gives a view: null means the off switch, a founder
 * off the pilot list, or Volta staff (I3; spec 08 H6). The section brings its own title and its
 * own `id="founder-network"`, which is where the weekly email's "Choose what's in this email"
 * link lands after sign-in (H5), so the guard is handed that address to come back to.
 */

import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { requirePerson } from '@/app-context/page';
import { getNetworkSettingsSection, NetworkSettingsSection } from '@/features/settings';
import { AccountCard, pageMetadata, SETTINGS_RETURN_TO, StandinPage } from '@/shell';

export const metadata: Metadata = pageMetadata.settings;

/** Renders the stand-in settings page: the person's own account, then our section. */
export default async function SettingsPage(): Promise<ReactElement> {
  const ctx = await requirePerson(SETTINGS_RETURN_TO);
  const networkSettings = await getNetworkSettingsSection(ctx);
  const { fullName, email, companyName, role } = ctx.person;
  return (
    <StandinPage page="settings">
      <AccountCard fullName={fullName} email={email} companyName={companyName} role={role} />
      {networkSettings !== null && <NetworkSettingsSection view={networkSettings} />}
    </StandinPage>
  );
}
