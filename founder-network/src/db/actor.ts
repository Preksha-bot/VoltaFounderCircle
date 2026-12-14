/**
 * Who a piece of database work runs as.
 *
 * Supabase runs every request as a Postgres role and puts the signed-in person's id where
 * `auth.uid()` can read it; row-level security policies do the rest. The prototype does exactly
 * the same thing, so the policies in `supabase/migrations` are exercised for real and move to a
 * Supabase project unchanged.
 */

import 'server-only';

import type { Database, SqlExecutor } from './types';

/** The party a unit of database work is done for. */
export type Actor =
  /** A signed-in person (founder, coach or Volta staff). Row rules apply. */
  | { readonly kind: 'person'; readonly personId: string }
  /** Our own scheduled jobs and token-verified email actions. Row rules are bypassed. */
  | { readonly kind: 'service' };

const ROLE_BY_ACTOR_KIND: Readonly<Record<Actor['kind'], string>> = {
  person: 'authenticated',
  service: 'service_role',
};

/**
 * Runs `work` in one transaction as `actor`.
 *
 * The role and the claims are set with `set_config(..., true)`, so they last for this
 * transaction only and can never leak into the next request on the same connection.
 */
export async function runAs<T>(
  db: Database,
  actor: Actor,
  work: (sql: SqlExecutor) => Promise<T>,
): Promise<T> {
  const claims = actor.kind === 'person' ? { sub: actor.personId, role: 'authenticated' } : {};
  return db.transaction(async (sql) => {
    await sql.query(
      `select set_config('request.jwt.claims', $1, true), set_config('role', $2, true)`,
      [JSON.stringify(claims), ROLE_BY_ACTOR_KIND[actor.kind]],
    );
    return work(sql);
  });
}
