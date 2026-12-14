/**
 * SQL for `network.digests_sent`, the one table the digest feature writes (F8; spec 07 A4.4,
 * A4.5, D5; ASSUMPTIONS H9; `docs/database.md`, sections 5 and 10).
 *
 * Every statement here runs as the service (`asService`): no signed-in person can read or write
 * the table. Business dates are parameters, never SQL `now()`.
 *
 * The table's unique rule (`digests_sent_one_per_person_per_week`) is the guard against a second
 * email in one week: the job claims the row BEFORE it sends, and a claim that inserts nothing
 * means the founder already has this week's email.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

/** What the job needs to know about one founder before it writes to them. */
export interface DigestRecipientState {
  readonly personId: string;
  /** I3: `network.person_has_network(person)`, the one place the pilot list is read. */
  readonly hasNetwork: boolean;
  /** True when a `digests_sent` row exists for them for the week of the run. */
  readonly hasThisWeeksDigest: boolean;
  /** When their newest weekly email was claimed, in any week. Null when they never had one. */
  readonly lastSentAt: Date | null;
}

/** One row to claim: one founder's email for one week. */
export interface DigestClaim {
  readonly personId: string;
  /** The ISO week (UTC), for example `2026-W47` (E3). */
  readonly week: string;
  /** Ids and counts only: never a headline, a name or reply text (privacy rules 4 and 6). */
  readonly contents: Readonly<Record<string, unknown>>;
  /** `ctx.clock.now()` of the run. */
  readonly sentAt: Date;
}

interface RecipientStateRow {
  person_id: string;
  has_network: boolean;
  has_this_weeks_digest: boolean;
  last_sent_at: Date | null;
}

/**
 * Reads, for several founders in one statement: whether they have the network, whether they
 * already have this week's email, and when their last one went (spec 07 A4.5: "who hasn't had
 * this week's digest?").
 *
 * @returns one entry per id given, in the order of the ids.
 */
export async function selectRecipientStates(
  sql: SqlExecutor,
  personIds: readonly string[],
  week: string,
): Promise<DigestRecipientState[]> {
  if (personIds.length === 0) return [];
  const rows = await sql.query<RecipientStateRow>(
    `select p.person_id,
            network.person_has_network(p.person_id) as has_network,
            exists (
              select 1 from network.digests_sent d
              where d.person_id = p.person_id and d.week = $2
            ) as has_this_weeks_digest,
            (
              select max(d.sent_at) from network.digests_sent d
              where d.person_id = p.person_id
            ) as last_sent_at
     from unnest($1::uuid[]) with ordinality as p(person_id, position)
     order by p.position`,
    [personIds, week],
  );
  return rows.map((row) => ({
    personId: row.person_id,
    hasNetwork: row.has_network,
    hasThisWeeksDigest: row.has_this_weeks_digest,
    lastSentAt: row.last_sent_at,
  }));
}

/**
 * Claims one founder's email for one week (spec 07 D5 step 5: claim first, then send).
 *
 * @returns the new row's id, or null when the founder already has a row for that week (another
 *   run has them, or had them): the caller then sends nothing.
 */
export async function claimDigest(sql: SqlExecutor, claim: DigestClaim): Promise<string | null> {
  const rows = await sql.query<{ id: string }>(
    `insert into network.digests_sent (person_id, week, contents, sent_at)
     values ($1, $2, $3::jsonb, $4)
     on conflict on constraint digests_sent_one_per_person_per_week do nothing
     returning id`,
    [claim.personId, claim.week, JSON.stringify(claim.contents), claim.sentAt.toISOString()],
  );
  return rows[0]?.id ?? null;
}

/**
 * Removes a claimed row whose email could not be handed over, so the next run tries that founder
 * again (`docs/database.md`, section 10).
 */
export async function releaseDigestClaim(sql: SqlExecutor, digestId: string): Promise<void> {
  await sql.query(`delete from network.digests_sent where id = $1`, [digestId]);
}
