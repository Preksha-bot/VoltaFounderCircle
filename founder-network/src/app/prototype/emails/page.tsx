/**
 * PROTOTYPE ONLY. `/prototype/emails`: the outbox of the stand-in email sender (connection C5;
 * ASSUMPTIONS H1). Every email the prototype would have sent is kept and shown here; nothing is
 * sent. This page goes with the stand-in sender.
 *
 * Outside the `(os)` group, so it renders its own `<main>` (CONTRACTS, section 4). It needs a
 * signed-in person and no role: `requirePerson` sends anybody else to the stand-in sign-in and
 * back to this exact address. `?email=<id>` opens one email.
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';

import { getPrototypeStandins } from '@/app-context';
import { requirePerson } from '@/app-context/page';
import { areStandinsAllowed } from '@/app-context/standins-gate';
import {
  getOutboxPage,
  OutboxPage,
  outboxPageMetadata,
  outboxReturnTo,
  readOutboxQuery,
} from '@/prototype/emails';

export const metadata: Metadata = outboxPageMetadata;

/**
 * Rendered on every request, never when the app is built. The gate below reads the environment
 * the server RUNS in: left to be worked out at build time, the page would be saved as "not
 * found" for good and `ALLOW_STANDINS=true` on a demo deployment would change nothing.
 */
export const dynamic = 'force-dynamic';

/** Props of the outbox page: its query, which Next.js hands over as a promise. */
interface PrototypeEmailsPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Renders the kept emails, newest first, with the one the address names opened above them. */
export default async function PrototypeEmailsPage({
  searchParams,
}: PrototypeEmailsPageProps): Promise<ReactElement> {
  // In production the local tools do not exist unless the deployment is a demo.
  if (!areStandinsAllowed()) notFound();
  const query = readOutboxQuery(await searchParams);
  await requirePerson(outboxReturnTo(query));
  const { outbox } = await getPrototypeStandins();
  return <OutboxPage view={await getOutboxPage(outbox, query)} />;
}
