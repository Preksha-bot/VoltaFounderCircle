/**
 * PROTOTYPE ONLY. Fixed ids for seeded rows (ASSUMPTIONS J2, J4).
 *
 * The seed is deterministic: the same dataset gives the same ids on every machine and after
 * every reset, so a sign-in cookie, a bookmarked blocker page and a test all keep pointing at
 * the same made-up row. An id is derived from the row's own key in the dataset (`F01`, `C03`,
 * `B12`) and never from a clock or a counter.
 *
 * The ids are written as random (version 4) uuids on purpose. The database refuses a
 * time-ordered blocker id (`blockers_id_is_not_time_ordered`), and the shared tables are ordered
 * by id inside a day precisely because an id says nothing about what was saved together
 * (`docs/database.md`, section 2, point 6). A readable `…0001`, `…0002` series would put the
 * board in dataset order.
 */

import { createHash } from 'node:crypto';

/** What a seeded id is for. Part of what is hashed, so `F01` the person is not `F01` anything else. */
export type SeedIdKind =
  'company' | 'person' | 'team_member' | 'been_there' | 'blocker' | 'reply' | 'call_offer' | 'ask';

/** Changing this text changes every seeded id. It is not a secret. */
const SEED_NAMESPACE = 'founder-network-prototype-seed';
const UUID_BYTES = 16;
/** The byte whose high half holds the uuid version, and the value for "random" (version 4). */
const VERSION_BYTE = 6;
const VERSION_4 = 0x40;
/** The byte whose two high bits hold the uuid variant, and the value for RFC 4122. */
const VARIANT_BYTE = 8;
const VARIANT_RFC_4122 = 0x80;

/**
 * Returns the fixed id of a seeded row.
 *
 * @param kind what the row is.
 * @param key the row's own key in the dataset or the seed plan, for example `F01` or `B12`.
 * @returns a uuid in the version 4 form: the first 16 bytes of a SHA-256 over the namespace, the
 *   kind and the key, with the version and variant bits set. The same input always gives the
 *   same id.
 */
export function seedId(kind: SeedIdKind, key: string): string {
  const bytes = createHash('sha256')
    .update(`${SEED_NAMESPACE}/${kind}/${key}`, 'utf8')
    .digest()
    .subarray(0, UUID_BYTES);
  bytes[VERSION_BYTE] = ((bytes[VERSION_BYTE] ?? 0) & 0x0f) | VERSION_4;
  bytes[VARIANT_BYTE] = ((bytes[VARIANT_BYTE] ?? 0) & 0x3f) | VARIANT_RFC_4122;
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}
