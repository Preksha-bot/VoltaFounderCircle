/**
 * Signed codes that carry their own meaning and expiry (H2).
 *
 * Used for the three no-login links of the weekly email (spec 07 D1: a link "carries a code only
 * our server could have made") and for the stand-in sign-in cookie (J1). Nothing is stored: the
 * code holds what it is for, for whom and until when, and an HMAC-SHA256 signature over exactly
 * that. Changing one character, or making a code without the secret, fails the check.
 *
 * Form: `v1.<body>.<signature>`, both parts base64url without padding. The body is the JSON
 * `{ "p": <payload>, "e": <expiry, seconds since 1970> }`.
 *
 * A token is signed, not encrypted: whoever holds it can read the payload. Put ids and words
 * from a closed set in it, never text, names or email addresses (privacy rule 6: a link ends up
 * in mail logs and browser history).
 *
 * This module never reads the clock: "now" is a parameter, so the prototype's movable clock and
 * the tests' fixed clock decide what has expired.
 */

import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

const VERSION = 'v1';
const MIN_SECRET_LENGTH_BYTES = 32;
const TOKEN_PATTERN = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/;

/** The body every token carries: the caller's payload and when it stops working. */
const bodySchema = z.object({
  p: z.unknown(),
  e: z.number().int().positive(),
});

/** Why a token was not accepted. */
export type TokenRejection =
  /** Not a token of ours, or its payload is not what the caller's schema allows. */
  | 'malformed'
  /** Made without our secret, or changed after it was made. */
  | 'bad_signature'
  /** Genuine, but past its expiry. */
  | 'expired';

/** What checking a token gives: the payload it carries, or why it was refused. */
export type TokenVerification<Payload> =
  | { readonly ok: true; readonly payload: Payload }
  | { readonly ok: false; readonly reason: TokenRejection };

/** Makes and checks signed tokens with one secret. */
export interface TokenSigner {
  /**
   * Makes a token carrying `payload` that works until `expiresAt`.
   *
   * @param payload plain JSON data: ids and words from a closed set only.
   * @param expiresAt the first instant at which the token is no longer accepted.
   */
  sign(payload: unknown, expiresAt: Date): string;
  /**
   * Checks a token: the signature first, then the expiry, then the payload against `schema`.
   *
   * @param schema what the caller expects the payload to be. A genuine token whose payload the
   *   schema rejects (a token made for another purpose) is reported as `malformed`.
   * @param now the current time, from `ctx.clock.now()`.
   */
  verify<Payload>(token: string, schema: z.ZodType<Payload>, now: Date): TokenVerification<Payload>;
}

function rejected(reason: TokenRejection): { readonly ok: false; readonly reason: TokenRejection } {
  return { ok: false, reason };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Builds a signer over one secret.
 *
 * Use a different secret for each purpose (links, the session cookie), so a code made for one
 * can never pass as the other.
 *
 * @throws Error when the secret is shorter than 32 bytes. The message does not contain it.
 */
export function createTokenSigner(secret: Uint8Array): TokenSigner {
  if (secret.byteLength < MIN_SECRET_LENGTH_BYTES) {
    throw new Error(`A signing secret must be at least ${MIN_SECRET_LENGTH_BYTES} bytes long.`);
  }
  // Copied, so a caller that later changes its own bytes cannot change the secret in use.
  const key = Buffer.from(secret);

  function signatureOf(body: string): Buffer {
    return createHmac('sha256', key).update(`${VERSION}.${body}`).digest();
  }

  return {
    sign(payload, expiresAt) {
      const expirySeconds = Math.floor(expiresAt.getTime() / 1000);
      // An invalid date would be written as `null` and give a token that can never be read.
      if (!Number.isFinite(expirySeconds)) throw new RangeError('expiresAt is not a valid date.');
      const body = Buffer.from(JSON.stringify({ p: payload, e: expirySeconds })).toString(
        'base64url',
      );
      return `${VERSION}.${body}.${signatureOf(body).toString('base64url')}`;
    },

    verify(token, schema, now) {
      const parts = TOKEN_PATTERN.exec(token);
      if (parts === null) return rejected('malformed');
      const [, body = '', signatureText = ''] = parts;

      const given = Buffer.from(signatureText, 'base64url');
      const expected = signatureOf(body);
      // timingSafeEqual needs equal lengths; a wrong length is a wrong signature either way.
      if (given.byteLength !== expected.byteLength || !timingSafeEqual(given, expected)) {
        return rejected('bad_signature');
      }

      const parsedBody = bodySchema.safeParse(
        parseJson(Buffer.from(body, 'base64url').toString('utf8')),
      );
      if (!parsedBody.success) return rejected('malformed');
      // Written as "not before the expiry" so an invalid `now` (NaN) is refused, not let through.
      if (!(now.getTime() < parsedBody.data.e * 1000)) return rejected('expired');

      const parsedPayload = schema.safeParse(parsedBody.data.p);
      return parsedPayload.success
        ? { ok: true, payload: parsedPayload.data }
        : rejected('malformed');
    },
  };
}
