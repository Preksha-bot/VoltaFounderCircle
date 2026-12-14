'use server';

/**
 * The settings feature's Server Actions: the three writes a founder makes from the Founder
 * network's section of the Settings page (F8, F13; connection C9; spec 01 E-3; spec 04 M6;
 * ASSUMPTIONS F6).
 *
 * Each is one `action(...)` call (`src/app-context/action.ts`): the signed-in person is resolved
 * again and must be a founder who has the network, the argument is validated, and one service
 * function runs. A Server Action is a public endpoint, so nothing here trusts what the page
 * showed (spec 08 S11).
 *
 * Only actions are exported: everything exported from this file can be called from the browser.
 * "Stop these emails" is not here. It needs no sign-in and belongs to the digest feature, which
 * verifies the signed link and then calls `stopDigest`.
 */

import { revalidatePath } from 'next/cache';

import { action } from '@/app-context/action';
import type { Result } from '@/lib/result';

import { SETTINGS_PAGE_PATH } from './addresses';
import {
  contactDetailsFormSchema,
  setDigestSwitchInputSchema,
  setDirectoryListingInputSchema,
} from './schemas';
import { setDigestSwitch, setDirectoryListing, updateContactDetails } from './service';

/**
 * After a save, has the Settings page rendered again, so the page shows what is saved
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 6). A refused save changed nothing, so
 * nothing is rendered again and the open page keeps what the founder entered.
 */
function refreshSettingsPage<Output>(result: Result<Output>): Result<Output> {
  if (result.ok) revalidatePath(SETTINGS_PAGE_PATH);
  return result;
}

/**
 * Flips one switch of the weekly email in one tap (spec 01 E-3, G-16).
 *
 * @returns all five switches as they now are.
 */
export const setDigestSwitchAction = action(
  {
    allow: 'founder_with_network',
    input: setDigestSwitchInputSchema,
    name: 'settings.set_digest_switch',
  },
  async (ctx, input) => refreshSettingsPage(await setDigestSwitch(ctx, input)),
);

/**
 * Saves the contact details form: email, Slack member ID, booking link, video link (spec 04 M6;
 * G12, G17, G18).
 *
 * The schema here checks shape and size only. The rules for each field are the service's, which
 * answers a refused field with that field's own reason and message (`email_invalid`,
 * `slack_member_id_invalid`, `booking_url_invalid`, `video_url_invalid`), so the form can say
 * which field to fix.
 *
 * @returns the contact details as they now are.
 */
export const updateContactDetailsAction = action(
  {
    allow: 'founder_with_network',
    input: contactDetailsFormSchema,
    name: 'settings.update_contact_details',
  },
  async (ctx, input) => refreshSettingsPage(await updateContactDetails(ctx, input)),
);

/**
 * Lists the founder in the Founder directory, or takes them off it, in one tap (F6; spec 01 P-10;
 * Laura 20 Nov, L4). The tap is saved as the founder's own choice, which stands whatever Volta's
 * consent list says. The argument is on or off only: nothing a caller sends can hand the decision
 * back to the consent list.
 *
 * @returns whether they are now listed.
 */
export const setDirectoryListingAction = action(
  {
    allow: 'founder_with_network',
    input: setDirectoryListingInputSchema,
    name: 'settings.set_directory_listing',
  },
  async (ctx, input) => refreshSettingsPage(await setDirectoryListing(ctx, input)),
);
