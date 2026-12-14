/**
 * Small helpers for the board's database tests, on top of `tests/support`.
 *
 * What a founder does goes through the same statements the app uses, as that founder, so the row
 * rules apply. What a test only LOOKS at afterwards (which rows exist) is read as the service.
 * Made-up data only (privacy rule 8).
 */

import type { AppContext } from '@/app-context/types';

import { asPersonInTest, asServiceInTest } from '../../support/database';
import type { TestPerson } from '../../support/factories';

/**
 * A fixed, random-looking (version 4) blocker id ending in `serial`, so a test can say which of
 * two cards shared on one day comes first: inside a day the board orders by id (G16).
 */
export function blockerIdEnding(serial: number): string {
  return `aaaaaaaa-0000-4000-8000-${String(serial).padStart(12, '0')}`;
}

/** `days` days before the test clock's "now", at `hourUtc` o'clock UTC: a date for a factory. */
export function daysAgo(ctx: AppContext, days: number, hourUtc = 12): Date {
  const instant = ctx.clock.now();
  instant.setUTCDate(instant.getUTCDate() - days);
  instant.setUTCHours(hourUtc, 0, 0, 0);
  return instant;
}

/**
 * Uses the directory switch as `founder`, the way the settings feature does it: the settings row
 * first, then the one column (F6; Laura 20 Nov, L4). `listed` is "I switched myself on",
 * `hidden` is "I switched myself off"; either one overrides Volta's consent list. A founder who
 * never used the switch is listed or not by the consent list alone: for that, give
 * `saidYesToDirectory` to `insertFounder`.
 */
export async function setDirectoryChoice(
  ctx: AppContext,
  founder: TestPerson,
  choice: 'listed' | 'hidden',
): Promise<void> {
  await asPersonInTest(ctx.db, founder.id, async (sql) => {
    await sql.query(`select person_id from network.ensure_my_settings()`);
    await sql.query(
      `update network.network_settings set directory_choice = $2 where person_id = $1`,
      [founder.id, choice],
    );
  });
}

/**
 * Stores "listed" for a founder who cannot use the switch themselves (one who is off the pilot
 * list), as the service: the strongest case a test can set up for "is never shown".
 */
export async function storeListedChoiceAsService(
  ctx: AppContext,
  founder: TestPerson,
): Promise<void> {
  await asServiceInTest(ctx.db, (sql) =>
    sql.query(
      `insert into network.network_settings (person_id, directory_choice) values ($1, 'listed')
       on conflict (person_id) do update set directory_choice = 'listed'`,
      [founder.id],
    ),
  );
}

/** One stored been-there record, as the service reads it. */
export interface StoredBeenThere {
  readonly topicId: string;
  readonly source: string;
  readonly sourceBlockerId: string | null;
  readonly happenedAt: Date;
}

interface BeenThereRow {
  topic_id: string;
  source: string;
  source_blocker_id: string | null;
  happened_at: Date | string;
}

/** Reads every been-there record of `person`, as the service: what a write really stored. */
export async function readStoredBeenThere(
  ctx: AppContext,
  person: TestPerson,
): Promise<StoredBeenThere[]> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<BeenThereRow>(
      `select bt.topic_id, bt.source, bt.source_blocker_id, bt.happened_at
       from network.been_there bt
       where bt.person_id = $1
       order by bt.topic_id, bt.source`,
      [person.id],
    ),
  );
  return rows.map((row) => ({
    topicId: row.topic_id,
    source: row.source,
    sourceBlockerId: row.source_blocker_id,
    happenedAt: new Date(row.happened_at),
  }));
}
