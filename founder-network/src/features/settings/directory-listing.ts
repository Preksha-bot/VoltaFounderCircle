/**
 * The Founder directory switch as plain data: its three saved states, and how they combine with
 * Volta's consent list (ASSUMPTIONS F6; spec 01 P-10; connection C11; Laura 20 Nov, L4).
 *
 * The directory starts from Volta's consent list. Until a founder taps the switch their choice is
 * `none` and the list decides: on it means shown, not on it means hidden. A tap is their own
 * choice, `listed` or `hidden`, and stands whatever the list says. The database keeps the same
 * rule for everyone else's eyes in `network.listed_founder_ids()`; this file is how the founder's
 * own Settings page shows it.
 *
 * Pure and client-safe: the repository, the service and the section all use it.
 */

import type { DirectoryChoice, DirectoryListing } from './types';

/** The choice a tap on the switch saves: never `none` again (F6). */
export type OwnDirectoryChoice = Exclude<DirectoryChoice, 'none'>;

/** Every word `network_settings.directory_choice` can hold. */
export const DIRECTORY_CHOICES = [
  'none',
  'listed',
  'hidden',
] as const satisfies readonly DirectoryChoice[];

/** True for one of the three words the database's own check allows. */
export function isDirectoryChoice(value: string): value is DirectoryChoice {
  return DIRECTORY_CHOICES.some((choice) => choice === value);
}

/**
 * Says how the directory switch stands for one founder (F6).
 *
 * @param choice the founder's own choice, as saved.
 * @param isOnConsentList whether they said yes on Volta's consent form (C11).
 * @returns the listing: they are listed when they switched themselves on, or made no choice and
 *   are on the consent list. Never when they switched themselves off.
 */
export function directoryListing(
  choice: DirectoryChoice,
  isOnConsentList: boolean,
): DirectoryListing {
  const isListed = choice === 'listed' || (choice === 'none' && isOnConsentList);
  return { choice, isOnConsentList, isListed };
}

/** The choice one tap on the switch saves: `listed` for on, `hidden` for off. */
export function directoryChoiceForTap(isListed: boolean): OwnDirectoryChoice {
  return isListed ? 'listed' : 'hidden';
}

/**
 * True while the founder is listed although they never used the switch: Volta's consent list put
 * them there. The section then says why the switch is on.
 */
export function isListedByConsentListAlone(listing: DirectoryListing): boolean {
  return listing.choice === 'none' && listing.isListed;
}
