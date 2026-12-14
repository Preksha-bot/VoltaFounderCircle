/**
 * The one order the staff pages list founders in: by company name, then by name (F14; ASSUMPTIONS
 * I3, E14).
 *
 * Pure. The pilot list (`./pilot-list.ts`) and "Who to ask next" (`./ask-next.ts`) both sort with
 * it, so a founder is found in the same place on both.
 */

import type { FounderIdentity } from '@/features/help';

/**
 * Compares two founders for `Array.prototype.sort`: by company name, then by name, in English
 * order. The id breaks a tie, so the order never changes between two loads of a page.
 */
export function byCompanyThenName(first: FounderIdentity, second: FounderIdentity): number {
  return (
    first.companyName.localeCompare(second.companyName, 'en') ||
    first.fullName.localeCompare(second.fullName, 'en') ||
    first.personId.localeCompare(second.personId, 'en')
  );
}
