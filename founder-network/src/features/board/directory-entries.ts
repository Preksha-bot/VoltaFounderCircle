/**
 * Turns the Founder directory's rows (one per listed founder) into one entry per company, and
 * keeps out any detail that cannot be shown safely (F6; Preksha, 30 Nov: the company card).
 *
 * Pure: no database, no React. `./repository.ts` maps the view's rows to `DirectoryListing`s and
 * calls `groupDirectoryListings`.
 *
 * Why the addresses are checked here too: the stand-in OS refuses a bad address with a check
 * constraint, but the real OS's tables are Matt's and may not, and an address from the OS ends
 * up in an `href` or an `src` on another founder's screen. So a picture is shown only from a
 * path on our own site or an https address, and a website only from an https address. Anything
 * else (`javascript:`, `data:`, `http:`, a `//host` address) counts as not given.
 */

import { z } from 'zod';

import type { DirectoryEntry, DirectoryFounder } from './types';

/** The longest address shown, as in the stand-in's check constraints. */
const MAX_ADDRESS_LENGTH = 500;

/** An https address. */
const httpsAddressSchema = z.url({ protocol: /^https$/ }).max(MAX_ADDRESS_LENGTH);

/** A path on our own site: one leading slash, not two (`//host` is another site). */
const sitePathSchema = z
  .string()
  .max(MAX_ADDRESS_LENGTH)
  .regex(/^\/(?!\/)[^\s\\]*$/);

/** A picture: a path on our own site, or an https address. */
const pictureAddressSchema = z.union([sitePathSchema, httpsAddressSchema]);

/**
 * One listed founder as the directory's view gives them, with their company's details repeated
 * on every founder of the company.
 */
export interface DirectoryListing {
  /** Used to put a company's founders together; never shown and never returned. */
  readonly companyId: string;
  readonly companyName: string;
  readonly companyDescription: string | null;
  readonly logoUrl: string | null;
  readonly websiteUrl: string | null;
  readonly fullName: string;
  readonly photoUrl: string | null;
}

/** A picture's address when it is safe to show, else null (treated as not given). */
export function toShownPictureUrl(address: string | null): string | null {
  if (address === null) return null;
  return pictureAddressSchema.safeParse(address).success ? address : null;
}

/** A website's address when it is an https address, else null (treated as not given). */
export function toShownWebsiteUrl(address: string | null): string | null {
  if (address === null) return null;
  return httpsAddressSchema.safeParse(address).success ? address : null;
}

/** A description with nothing in it is no description: the card then shows no line for it. */
function toShownDescription(description: string | null): string | null {
  return description === null || description.trim() === '' ? null : description;
}

function toEntry(listing: DirectoryListing): DirectoryEntry {
  return {
    companyName: listing.companyName,
    companyDescription: toShownDescription(listing.companyDescription),
    logoUrl: toShownPictureUrl(listing.logoUrl),
    websiteUrl: toShownWebsiteUrl(listing.websiteUrl),
    founders: [],
  };
}

function toFounder(listing: DirectoryListing): DirectoryFounder {
  return { fullName: listing.fullName, photoUrl: toShownPictureUrl(listing.photoUrl) };
}

/**
 * Puts the listed founders of each company into one entry, keeping the order the listings come
 * in: companies in the order each first appears, founders in their order within it.
 *
 * @returns one entry per company that has at least one listing; every entry has a founder.
 */
export function groupDirectoryListings(listings: readonly DirectoryListing[]): DirectoryEntry[] {
  const entries = new Map<string, { entry: DirectoryEntry; founders: DirectoryFounder[] }>();
  for (const listing of listings) {
    const known = entries.get(listing.companyId);
    if (known === undefined) {
      entries.set(listing.companyId, { entry: toEntry(listing), founders: [toFounder(listing)] });
    } else {
      known.founders.push(toFounder(listing));
    }
  }
  return [...entries.values()].map(({ entry, founders }) => ({ ...entry, founders }));
}
