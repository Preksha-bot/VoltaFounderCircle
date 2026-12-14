/**
 * Where the Founders Circle's settings are found (connection C9; `phase2-build-kit/CONTRACTS.md`,
 * section 4, "Addresses": `/settings#founder-network`).
 *
 * Pure and client-safe. The weekly email's "Choose what's in this email" link (H5) and the
 * section's own root element both depend on these two values staying as they are.
 */

/** The Settings page the section is placed in. The page itself is the host's (the stand-in OS). */
export const SETTINGS_PAGE_PATH = '/settings';

/** The `id` of the section's root element: the `#founder-network` part of the address. */
export const SETTINGS_SECTION_ID = 'founder-network';
