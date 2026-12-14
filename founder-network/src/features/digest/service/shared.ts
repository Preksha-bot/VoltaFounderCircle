/**
 * What both halves of the digest service need (F8; `docs/database.md`, section 5): the switches
 * of a person who has no settings row.
 *
 * Private to `src/features/digest/service/`: `./index.ts` does not pass it on.
 */

import 'server-only';

import type { DigestSwitches } from '@/features/settings';

/** `docs/database.md`, section 5: a person with no settings row has every part on. */
export const ALL_PARTS_ON: DigestSwitches = {
  isDigestOn: true,
  isRepliesPartOn: true,
  isAsksPartOn: true,
  isThanksPartOn: true,
  isStatusPartOn: true,
};
