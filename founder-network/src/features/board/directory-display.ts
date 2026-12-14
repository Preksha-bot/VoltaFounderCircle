/**
 * Small display helpers for the Founder directory's company card (Preksha, 30 Nov): the initials
 * drawn where a logo or a photo was not given, and the bare host a website link shows.
 *
 * Pure, and safe to import from a Client Component.
 */

/**
 * The initials drawn in place of a missing logo or photo: the first letter of each of the first
 * two words, in capitals. "Brinewater Acoustics" gives "BA", "Ferrybill" gives "F", "Ana Lund"
 * gives "AL". A name with no letter at all gives "".
 */
export function initialsOf(name: string): string {
  return name
    .split(/[\s\-–—]+/u)
    .map((word) => Array.from(word).find((character) => /\p{L}|\p{N}/u.test(character)) ?? '')
    .filter((initial) => initial !== '')
    .slice(0, 2)
    .join('')
    .toLocaleUpperCase('en-CA');
}

/**
 * What a website link shows: the address's host without "www.", as "ferrybill.example". Falls
 * back to the address itself if it cannot be read (it always can: the service passes only https
 * addresses).
 */
export function websiteHost(address: string): string {
  try {
    return new URL(address).hostname.replace(/^www\./, '');
  } catch {
    return address;
  }
}
