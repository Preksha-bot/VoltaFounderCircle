/**
 * How a service opens database work: as the person asking, or as the service itself.
 *
 * Both run `work` in ONE transaction and are thin wrappers over `runAs` (`src/db/actor.ts`),
 * which sets the Postgres role and the sign-in claims exactly as Supabase does for a request.
 *
 * Two rules from ARCHITECTURE, section 4:
 * - A write that touches more than one table is one `asPerson` / `asService` call, so it is all
 *   saved or none of it is.
 * - Never call an outside seam (`ctx.connections.ai`, `ctx.connections.email`) inside `work`.
 *   Read what is needed, let the transaction end, call the seam, then open another to save.
 */

import 'server-only';

import { runAs } from '@/db/actor';
import type { SqlExecutor } from '@/db/types';

import type { AppContext, PersonContext } from './types';

/**
 * Runs `work` as the signed-in person: Postgres role `authenticated`, `auth.uid()` their id.
 * Row rules apply, so a query can only ever return what that person may see.
 *
 * This is what every page and every signed-in Server Action uses (spec 08 H2, P12).
 */
export function asPerson<T>(
  ctx: PersonContext,
  work: (sql: SqlExecutor) => Promise<T>,
): Promise<T> {
  return runAs(ctx.db, { kind: 'person', personId: ctx.person.personId }, work);
}

/**
 * Runs `work` as `service_role`: for nobody, with row rules bypassed.
 *
 * Only for the scheduled jobs and the three token-verified email actions (spec 08 H2: "the
 * secret key is for scheduled jobs only"). Never use it to serve a page to a signed-in person,
 * and never to read a reply's words or a call offer's details for a screen: a screen reads as
 * the person, so the row rules decide who sees them (privacy rule 4; spec 08 P12).
 */
export function asService<T>(ctx: AppContext, work: (sql: SqlExecutor) => Promise<T>): Promise<T> {
  return runAs(ctx.db, { kind: 'service' }, work);
}
