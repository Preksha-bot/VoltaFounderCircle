/**
 * PROTOTYPE ONLY. `/prototype/controls`: the prototype's clock, the five scheduled jobs run by
 * hand, "Reset data", and who is signed in (ASSUMPTIONS J5, H8, J2; connection C6). The real
 * Founder OS has no such page: its scheduler runs the jobs and its clock is the real one.
 *
 * Outside the `(os)` group, so it renders its own `<main>` (CONTRACTS, section 4). It needs a
 * signed-in person and no role: `requirePerson` sends anybody else to the stand-in sign-in and
 * back here.
 *
 * Not in the drafts: the guard is handed the page's plain address, without its query. The query
 * only says what a control just did (`?done=…`), which is no longer news after a sign-in.
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';

import { getPrototypeStandins } from '@/app-context';
import { requirePerson } from '@/app-context/page';
import { areStandinsAllowed } from '@/app-context/standins-gate';
import {
  ControlsPage,
  controlsPageMetadata,
  getControlsPage,
  PROTOTYPE_CONTROLS_PATH,
  readControlsQuery,
} from '@/prototype/controls';

export const metadata: Metadata = controlsPageMetadata;

/**
 * Rendered on every request, never when the app is built. The gate below reads the environment
 * the server RUNS in: left to be worked out at build time, the page would be saved as "not
 * found" for good and `ALLOW_STANDINS=true` on a demo deployment would change nothing.
 */
export const dynamic = 'force-dynamic';

/** Props of the controls page: its query, which Next.js hands over as a promise. */
interface PrototypeControlsPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Renders the controls, with the message about the one that was just used. */
export default async function PrototypeControlsPage({
  searchParams,
}: PrototypeControlsPageProps): Promise<ReactElement> {
  // In production the local tools do not exist unless the deployment is a demo.
  if (!areStandinsAllowed()) notFound();
  const query = readControlsQuery(await searchParams);
  const ctx = await requirePerson(PROTOTYPE_CONTROLS_PATH);
  const { clock } = await getPrototypeStandins();
  return <ControlsPage view={await getControlsPage(ctx, clock, query)} />;
}
