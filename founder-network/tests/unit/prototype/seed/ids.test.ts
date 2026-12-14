/**
 * PROTOTYPE ONLY. Tests for the seed's fixed ids (`src/prototype/seed/ids.ts`).
 */

import { describe, expect, it } from 'vitest';

import { seedId } from '@/prototype/seed/ids';

const UUID_VERSION_4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('seedId', () => {
  it('gives the same id for the same kind and key every time', () => {
    expect(seedId('person', 'F01')).toBe(seedId('person', 'F01'));
  });

  it('gives a random-style (version 4) uuid, which the blockers table accepts', () => {
    for (const key of ['B01', 'B02', 'B12', 'B48']) {
      expect(seedId('blocker', key)).toMatch(UUID_VERSION_4);
    }
  });

  it('gives different ids for different keys and for different kinds of row', () => {
    const ids = new Set([
      seedId('person', 'F01'),
      seedId('person', 'F02'),
      seedId('company', 'F01'),
      seedId('blocker', 'F01'),
    ]);

    expect(ids.size).toBe(4);
  });
});
