/**
 * What is read off an error the database raised (`src/lib/errors.ts`): its five-character code,
 * the name of the rule it broke, and whether the database refused the statement outright. None
 * of the three ever returns words a person wrote (privacy rule 6).
 */

import { describe, expect, it } from 'vitest';

import { databaseRuleBroken, isNotPermittedError, sqlStateOf } from '@/lib/errors';

describe('reading the code off a thrown value', () => {
  it('returns a five-character Postgres code', () => {
    expect(sqlStateOf({ code: '23505' })).toBe('23505');
    expect(sqlStateOf(Object.assign(new Error('x'), { code: 'P0001' }))).toBe('P0001');
  });

  it.each([new Error('boom'), { code: 'ENOENT' }, { code: 42501 }, 'P0001', null, undefined])(
    'returns nothing for %j, which carries no Postgres code',
    (thrown) => {
      expect(sqlStateOf(thrown)).toBeUndefined();
    },
  );
});

describe('recognising the database’s own refusal', () => {
  it('is true for a refused row rule or a missing privilege', () => {
    expect(isNotPermittedError({ code: '42501' })).toBe(true);
  });

  it('is false for any other error', () => {
    expect(isNotPermittedError({ code: '23505' })).toBe(false);
    expect(isNotPermittedError(new Error('permission denied'))).toBe(false);
  });
});

describe('reading the rule a database error names', () => {
  it('returns the token one of our triggers raised', () => {
    expect(databaseRuleBroken({ code: 'P0001', message: 'blocker_cap_reached' })).toBe(
      'blocker_cap_reached',
    );
  });

  it('returns nothing for a raised message that is not a token: it may quote a person', () => {
    expect(
      databaseRuleBroken({ code: 'P0001', message: 'user dana@harbourline.example not allowed' }),
    ).toBeUndefined();
    expect(databaseRuleBroken({ code: 'P0001', message: '' })).toBeUndefined();
  });

  it.each(['23505', '23514', '23503'])('returns the constraint name for code %s', (code) => {
    expect(databaseRuleBroken({ code, constraint: 'replies_blocker_id_fkey' })).toBe(
      'replies_blocker_id_fkey',
    );
  });

  it('returns nothing for an error that names no rule', () => {
    expect(databaseRuleBroken({ code: '42501', message: 'permission denied' })).toBeUndefined();
    expect(databaseRuleBroken(new Error('blocker_cap_reached'))).toBeUndefined();
    expect(databaseRuleBroken(null)).toBeUndefined();
  });
});
