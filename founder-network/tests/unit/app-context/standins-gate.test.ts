/**
 * The production gate on the stand-ins (`src/app-context/standins-gate.ts`): the made-up sign-in
 * and the prototype's tools are on outside production, and in production only when the
 * deployment says it is a demo.
 */

import { describe, expect, it } from 'vitest';

import {
  areStandinsAllowed,
  assertStandinsAllowed,
  StandinsNotAllowedError,
} from '@/app-context/standins-gate';

describe('whether the stand-ins may be used', () => {
  it.each([
    ['development', { NODE_ENV: 'development' }],
    ['a test run', { NODE_ENV: 'test' }],
    ['a command-line script, which sets no NODE_ENV', {}],
  ])('allows them in %s', (_case, env) => {
    expect(areStandinsAllowed(env)).toBe(true);
  });

  it('refuses them in production', () => {
    expect(areStandinsAllowed({ NODE_ENV: 'production' })).toBe(false);
  });

  it('allows them in production for a deployment that says it is a demo', () => {
    expect(areStandinsAllowed({ NODE_ENV: 'production', ALLOW_STANDINS: 'true' })).toBe(true);
  });

  it.each(['TRUE', '1', 'yes', ' true', ''])(
    'keeps them off in production for ALLOW_STANDINS=%j: only the exact word switches them on',
    (value) => {
      expect(areStandinsAllowed({ NODE_ENV: 'production', ALLOW_STANDINS: value })).toBe(false);
    },
  );
});

describe('stopping a stand-in where they are off', () => {
  it('throws an error that names the setting and no value', () => {
    expect(() => assertStandinsAllowed({ NODE_ENV: 'production' })).toThrow(
      StandinsNotAllowedError,
    );
    expect(() => assertStandinsAllowed({ NODE_ENV: 'production' })).toThrow(/ALLOW_STANDINS/);
  });

  it('does nothing where they are on', () => {
    expect(() => assertStandinsAllowed({ NODE_ENV: 'development' })).not.toThrow();
  });
});
