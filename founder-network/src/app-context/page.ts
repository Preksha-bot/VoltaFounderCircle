/**
 * What a page (a Server Component) calls to find out who is asking and whether they may be here.
 *
 * ```tsx
 * // src/app/(os)/network/page.tsx
 * export default async function NetworkPage() {
 *   const access = await requireFounderWithNetwork('/network');
 *   if (access.kind === 'not_available') return <NotAvailable reason={access.reason} />;
 *   const board = await loadBoard(access.ctx);
 *   ...
 * }
 * ```
 *
 * - Nobody signed in: the guard redirects to `/sign-in?returnTo=<the page>` and does not return
 *   (spec 07 A1.5: after sign-in the founder lands on the page the link named).
 * - Signed in but not allowed (the off switch is set, the founder is not on the pilot list, the
 *   wrong role): the guard RETURNS `{ kind: 'not_available', reason, ctx }` and the page renders
 *   a plain message. There is no "not available" route to redirect to.
 *
 * These guards are a courtesy to the person, not the access control: the row rules refuse in
 * the database whatever a page does, and every Server Action checks again by itself
 * (`./action.ts`; spec 08 S11, H6).
 *
 * The person is resolved once per request however many components ask (React's `cache`), and
 * every helper first calls Next.js's `connection()`, so a page is never rendered at build time
 * with whatever the database held then.
 */

import 'server-only';

import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';

import { checkAccess, type AccessRefusal, type AccessRule } from './access';
import { resolvePersonContext } from './current-person';
import { getAppContext } from './index';
import { signInUrl } from './return-to';
import type { AppContext, PersonContext } from './types';

export { DEFAULT_RETURN_TO, SIGN_IN_PATH, safeReturnTo, signInUrl } from './return-to';

/** Why a signed-in person cannot use a page. Never `not_signed_in`: that case redirects. */
export type NotAvailableReason = Exclude<AccessRefusal, 'not_signed_in'>;

/** What a page guard gives back for a signed-in person. */
export type PageAccess =
  /** They may be here. `ctx` is what the page passes to its services. */
  | { readonly kind: 'allowed'; readonly ctx: PersonContext }
  /**
   * They may not. The page renders a plain message in the shell; `ctx.person` is who they are.
   * Do not pass this `ctx` to a feature's service.
   */
  | {
      readonly kind: 'not_available';
      readonly reason: NotAvailableReason;
      readonly ctx: PersonContext;
    };

/** The page helpers. Built once for the app below, and by tests over a test context. */
export interface PageGuards {
  /**
   * Returns the signed-in person's context, or null when nobody is signed in. Never redirects.
   * For the shell layout and for pages that render differently when signed out.
   */
  getPersonContext(): Promise<PersonContext | null>;
  /**
   * Returns the signed-in person's context, whoever they are and whether or not the network is
   * on. For the stand-in OS's own pages (dashboard, settings, the monthly form).
   *
   * @param returnTo this page's own path, to come back to after sign-in.
   */
  requirePerson(returnTo: string): Promise<PersonContext>;
  /**
   * For every founder-facing page of the network: the off switch must be unset (I3) and the
   * person must be a founder on the pilot list.
   *
   * @param returnTo this page's own path, to come back to after sign-in.
   */
  requireFounderWithNetwork(returnTo: string): Promise<PageAccess>;
  /**
   * For the staff dashboard (C7, I1): the off switch must be unset and the person must be Volta
   * staff or a coach.
   *
   * @param returnTo this page's own path, to come back to after sign-in.
   */
  requireStaffOrCoach(returnTo: string): Promise<PageAccess>;
}

/**
 * Builds the page helpers over a way to resolve the signed-in person.
 *
 * @param resolvePerson resolves the signed-in person of the current request, or null.
 */
export function createPageGuards(resolvePerson: () => Promise<PersonContext | null>): PageGuards {
  async function requirePerson(returnTo: string): Promise<PersonContext> {
    const ctx = await resolvePerson();
    // redirect() does not return: it throws the signal Next.js turns into the redirect.
    return ctx ?? redirect(signInUrl(returnTo));
  }

  async function requireAllowed(rule: AccessRule, returnTo: string): Promise<PageAccess> {
    const ctx = await requirePerson(returnTo);
    const refusal = checkAccess(rule, ctx.config.isNetworkEnabled, ctx.person);
    if (refusal === null) return { kind: 'allowed', ctx };
    if (refusal === 'not_signed_in') return redirect(signInUrl(returnTo));
    return { kind: 'not_available', reason: refusal, ctx };
  }

  return {
    getPersonContext: resolvePerson,
    requirePerson,
    requireFounderWithNetwork: (returnTo) => requireAllowed('founder_with_network', returnTo),
    requireStaffOrCoach: (returnTo) => requireAllowed('staff_or_coach', returnTo),
  };
}

/**
 * Returns the app's context for the current request.
 *
 * The same object as `getAppContext()`, after telling Next.js that what follows depends on the
 * request. Use it in a page that needs no signed-in person: `/sign-in` and the three no-login
 * email Confirm pages.
 */
export async function getRequestContext(): Promise<AppContext> {
  await connection();
  return getAppContext();
}

const appPageGuards = createPageGuards(
  // Once per request: the layout, the page and its components share one answer.
  cache(async () => resolvePersonContext(await getRequestContext())),
);

/** See `PageGuards.getPersonContext`. */
export function getPersonContext(): Promise<PersonContext | null> {
  return appPageGuards.getPersonContext();
}

/** See `PageGuards.requirePerson`. */
export function requirePerson(returnTo: string): Promise<PersonContext> {
  return appPageGuards.requirePerson(returnTo);
}

/** See `PageGuards.requireFounderWithNetwork`. */
export function requireFounderWithNetwork(returnTo: string): Promise<PageAccess> {
  return appPageGuards.requireFounderWithNetwork(returnTo);
}

/** See `PageGuards.requireStaffOrCoach`. */
export function requireStaffOrCoach(returnTo: string): Promise<PageAccess> {
  return appPageGuards.requireStaffOrCoach(returnTo);
}
