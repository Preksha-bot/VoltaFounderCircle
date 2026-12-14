/**
 * Tests for the signed codes behind the no-login email links and the stand-in session (H2).
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createTokenSigner } from '@/lib/signed-token';

const SECRET = new Uint8Array(32).fill(7);
const OTHER_SECRET = new Uint8Array(32).fill(8);
const NOW = new Date('2026-11-20T15:00:00.000Z');
const EXPIRES_AT = new Date('2026-12-04T15:00:00.000Z');

const stopLinkSchema = z.object({
  kind: z.literal('stop_digest'),
  personId: z.uuid(),
});
const PAYLOAD = { kind: 'stop_digest', personId: '5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11' } as const;

describe('createTokenSigner', () => {
  const signer = createTokenSigner(SECRET);

  it('accepts its own token before the expiry and gives the payload back', () => {
    const token = signer.sign(PAYLOAD, EXPIRES_AT);

    expect(signer.verify(token, stopLinkSchema, NOW)).toEqual({ ok: true, payload: PAYLOAD });
  });

  it('makes a token that is safe to put in a web address', () => {
    expect(signer.sign(PAYLOAD, EXPIRES_AT)).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
  });

  it('refuses a token at the moment it expires, and after', () => {
    const token = signer.sign(PAYLOAD, EXPIRES_AT);
    const oneSecondBefore = new Date(EXPIRES_AT.getTime() - 1000);
    const oneDayAfter = new Date(EXPIRES_AT.getTime() + 24 * 60 * 60 * 1000);

    expect(signer.verify(token, stopLinkSchema, oneSecondBefore).ok).toBe(true);
    expect(signer.verify(token, stopLinkSchema, EXPIRES_AT)).toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(signer.verify(token, stopLinkSchema, oneDayAfter)).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('refuses a token when the time to compare it with is not a valid date', () => {
    const token = signer.sign(PAYLOAD, EXPIRES_AT);
    expect(signer.verify(token, stopLinkSchema, new Date(Number.NaN))).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('will not sign a token whose expiry is not a valid date', () => {
    expect(() => signer.sign(PAYLOAD, new Date(Number.NaN))).toThrow(RangeError);
  });

  it('refuses a token made with another secret', () => {
    const forged = createTokenSigner(OTHER_SECRET).sign(PAYLOAD, EXPIRES_AT);

    expect(signer.verify(forged, stopLinkSchema, NOW)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  it('refuses a token whose payload was changed after signing', () => {
    const [version = '', , signature = ''] = signer.sign(PAYLOAD, EXPIRES_AT).split('.');
    const otherBody = Buffer.from(
      JSON.stringify({
        p: { ...PAYLOAD, personId: '0d9a4e52-3a61-4f0e-8a44-6c3f8f1b7c22' },
        e: Math.floor(EXPIRES_AT.getTime() / 1000),
      }),
    ).toString('base64url');

    expect(signer.verify([version, otherBody, signature].join('.'), stopLinkSchema, NOW)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  it('refuses a token whose expiry was pushed back after signing', () => {
    const expired = signer.sign(PAYLOAD, new Date(NOW.getTime() - 1000));
    const [version = '', , signature = ''] = expired.split('.');
    const laterBody = Buffer.from(
      JSON.stringify({ p: PAYLOAD, e: Math.floor(EXPIRES_AT.getTime() / 1000) }),
    ).toString('base64url');

    expect(signer.verify([version, laterBody, signature].join('.'), stopLinkSchema, NOW)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  it('refuses a signature of the wrong length without throwing', () => {
    const [version = '', body = ''] = signer.sign(PAYLOAD, EXPIRES_AT).split('.');

    expect(signer.verify(`${version}.${body}.abc`, stopLinkSchema, NOW)).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
  });

  it.each(['', 'not a token', 'v1.only-two-parts', 'v2.abc.def', 'v1..abc', 'v1.a b.c'])(
    'reports %j as malformed',
    (token) => {
      expect(signer.verify(token, stopLinkSchema, NOW)).toEqual({ ok: false, reason: 'malformed' });
    },
  );

  it('reports a genuine token as malformed when the schema rejects its payload', () => {
    const tokenForAnotherPurpose = signer.sign({ kind: 'session', personId: 'x' }, EXPIRES_AT);

    expect(signer.verify(tokenForAnotherPurpose, stopLinkSchema, NOW)).toEqual({
      ok: false,
      reason: 'malformed',
    });
  });

  it('reports expiry before it looks at the payload', () => {
    const expiredAndWrong = signer.sign({ kind: 'session' }, new Date(NOW.getTime() - 1000));

    expect(signer.verify(expiredAndWrong, stopLinkSchema, NOW)).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('will not start with a secret shorter than 32 bytes', () => {
    expect(() => createTokenSigner(new Uint8Array(16))).toThrow(/at least 32 bytes/);
  });
});
