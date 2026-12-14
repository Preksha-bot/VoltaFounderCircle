/**
 * The settings feature's public surface (F8, F13; connection C9; ARCHITECTURE, section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only; a Client Component imports the TYPES from here and is handed the data as props.
 */

import 'server-only';

export type {
  ContactDetails,
  DigestPreferences,
  DigestPreferencesInput,
  DigestSwitchName,
  DigestSwitches,
  DirectoryChoice,
  DirectoryListing,
  NetworkSettings,
  NetworkSettingsSectionView,
  SetDigestSwitchInput,
  SetDirectoryListingInput,
  StopDigestInput,
  StopDigestOutcome,
  UpdateContactDetailsInput,
} from './types';
export {
  getMyContactDetails,
  getNetworkSettingsSection,
  listDigestPreferencesForJob,
  setDigestSwitch,
  setDirectoryListing,
  stopDigest,
  updateContactDetails,
} from './service';
export { NetworkSettingsSection } from './components/NetworkSettingsSection';
export type { NetworkSettingsSectionProps } from './components/NetworkSettingsSection';
