/**
 * STAND-IN for the Founder OS's sign-in (connections C1 and C7; ASSUMPTIONS J1).
 *
 * The prototype has no accounts and no passwords: a person is picked from a list on `/sign-in`,
 * and this file remembers the pick in a signed cookie. The cookie is `httpOnly` (no script can
 * read it), `sameSite=lax` (it is not sent on a cross-site POST) and signed with
 * `SESSION_SECRET`, so a browser cannot name itself somebody else by editing it.
 *
 * To swap for the real thing: implement `SessionConnection.getSignedInPersonId()` with the `sub`
 * of `supabase.auth.getClaims()` (spec 08 V10), and delete this file together with `/sign-in`.
 * Nothing else reads the cookie.
 */

import 'server-only';

import { cookies } from 'next/headers';
import { z } from 'zod';

import { addDays, systemClock, type Clock } from '@/lib/clock';
import { createTokenSigner } from '@/lib/signed-token';

import type { SessionConnection } from '../types';

/** The cookie the stand-in sign-in keeps. */
export const STANDIN_SESSION_COOKIE = 'founder_network_standin_session';

/** How long a pick on the sign-in page lasts. */
const SESSION_LENGTH_DAYS = 7;

const sessionPayloadSchema = z.object({
  kind: z.literal('standin_session'),
  personId: z.uuid(),
});

/** The part of Next.js's cookie store this file uses. Lets a test pass a plain object. */
export interface SessionCookieStore {
  get(name: string): { readonly value: string } | undefined;
  set(
    name: string,
    value: string,
    options: {
      readonly httpOnly: boolean;
      readonly sameSite: 'lax';
      readonly secure: boolean;
      readonly path: string;
      readonly expires: Date;
    },
  ): unknown;
  delete(name: string): unknown;
}

/** What the stand-in sign-in is built from. */
export interface StandinSessionOptions {
  /** `config.secrets.sessionSecret`. */
  readonly secret: Uint8Array;
  /** Whether the cookie is marked `secure`: true when the app is served over https. */
  readonly isSecure: boolean;
  /**
   * The clock the cookie's expiry is measured on. The real one by default, and deliberately not
   * the prototype's movable clock (J5): moving time forward 30 days to show the deletion rule
   * must not sign the demonstrator out.
   */
  readonly clock?: Clock;
  /** Where the request's cookies are read and written. Next.js's `cookies()` by default. */
  readonly cookieStore?: () => Promise<SessionCookieStore>;
}

/** The stand-in sign-in: the port, plus what the prototype's sign-in page needs. */
export interface StandinSession extends SessionConnection {
  /**
   * STAND-IN ONLY. Signs the browser in as a made-up person. Sets a cookie, so it can only be
   * called from a Server Action or a route handler.
   *
   * @throws Error when `personId` is not a uuid.
   */
  signInAs(personId: string): Promise<void>;
  /** STAND-IN ONLY. Signs the browser out. Server Action or route handler only. */
  signOut(): Promise<void>;
}

/** Builds the stand-in sign-in. */
export function createStandinSession(options: StandinSessionOptions): StandinSession {
  const signer = createTokenSigner(options.secret);
  const clock = options.clock ?? systemClock;
  const cookieStore = options.cookieStore ?? cookies;

  return {
    async getSignedInPersonId() {
      const cookie = (await cookieStore()).get(STANDIN_SESSION_COOKIE);
      if (cookie === undefined) return null;
      const checked = signer.verify(cookie.value, sessionPayloadSchema, clock.now());
      // A forged, changed or expired cookie is simply "nobody is signed in".
      return checked.ok ? checked.payload.personId : null;
    },

    async signInAs(personId) {
      const payload = sessionPayloadSchema.parse({ kind: 'standin_session', personId });
      const expiresAt = addDays(clock.now(), SESSION_LENGTH_DAYS);
      (await cookieStore()).set(STANDIN_SESSION_COOKIE, signer.sign(payload, expiresAt), {
        httpOnly: true,
        sameSite: 'lax',
        secure: options.isSecure,
        path: '/',
        expires: expiresAt,
      });
    },

    async signOut() {
      (await cookieStore()).delete(STANDIN_SESSION_COOKIE);
    },
  };
}
