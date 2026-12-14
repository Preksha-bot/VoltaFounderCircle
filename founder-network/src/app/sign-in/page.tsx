/**
 * STAND-IN. `/sign-in`: pick a made-up person (ASSUMPTIONS J1, J2). It stands in for the
 * Founder OS's own sign-in (connection C1) and goes when that is connected.
 *
 * Outside the `(os)` group: no shell and no session are needed to see it. The first visit to an
 * empty database fills it with the made-up data (`getSignInPage` calls the seed), so the list
 * always has people. After a pick, the shell's own Server Action sends the browser to the page
 * `returnTo` names, or to the dashboard (spec 07 A1.5).
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';

import { getPersonContext, getRequestContext } from '@/app-context/page';
import { areStandinsAllowed } from '@/app-context/standins-gate';
import { getSignInPage, pageMetadata, readSignInQuery, SignInPanel } from '@/shell';

export const metadata: Metadata = pageMetadata.signIn;

/**
 * Rendered on every request, never when the app is built. The gate below reads the environment
 * the server RUNS in: left to be worked out at build time, the page would be saved as "not
 * found" for good and `ALLOW_STANDINS=true` on a demo deployment would change nothing.
 */
export const dynamic = 'force-dynamic';

/** Props of the sign-in page: its query, which Next.js hands over as a promise. */
interface SignInPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Renders the list of made-up people, with who is signed in already, if anybody. */
export default async function SignInPage({ searchParams }: SignInPageProps): Promise<ReactElement> {
  // In production the made-up sign-in does not exist unless the deployment is a demo.
  if (!areStandinsAllowed()) notFound();
  const query = readSignInQuery(await searchParams);
  const view = await getSignInPage(await getRequestContext());
  const signedIn = await getPersonContext();
  return (
    <SignInPanel
      view={view}
      returnTo={query.returnTo}
      hasFailed={query.hasFailed}
      signedInName={signedIn?.person.fullName ?? null}
    />
  );
}
