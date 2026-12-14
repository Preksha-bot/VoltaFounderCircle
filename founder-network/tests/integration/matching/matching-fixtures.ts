/**
 * Small helpers for the matching tests (F7): reading what the service saved in `network.asks`,
 * and setting up the few facts `tests/support/factories.ts` has no helper for.
 *
 * Reads run as the service, so a test sees what is stored whoever may read it. Everything a
 * founder does still goes through the factories, as that founder.
 */

import type { AppContext } from '@/app-context/types';
import type { Logger } from '@/lib/logger';

import { asPersonInTest, asServiceInTest } from '../../support/database';
import type { TestPerson } from '../../support/factories';

/** Every switch of the weekly email on: what a founder with no settings row has. */
export const ALL_SWITCHES_ON = {
  isDigestOn: true,
  isRepliesPartOn: true,
  isAsksPartOn: true,
  isThanksPartOn: true,
  isStatusPartOn: true,
} as const;

/** One row of `network.asks`, as stored. */
export interface StoredAsk {
  readonly askId: string;
  readonly blockerId: string;
  readonly helperId: string;
  readonly week: string;
  readonly askedAt: Date;
  readonly answer: string;
  readonly answeredAt: Date | null;
}

interface StoredAskRow {
  id: string;
  blocker_id: string;
  helper_id: string;
  week: string;
  asked_at: Date;
  answer: string;
  answered_at: Date | null;
}

function toStoredAsk(row: StoredAskRow): StoredAsk {
  return {
    askId: row.id,
    blockerId: row.blocker_id,
    helperId: row.helper_id,
    week: row.week,
    askedAt: new Date(row.asked_at),
    answer: row.answer,
    answeredAt: row.answered_at === null ? null : new Date(row.answered_at),
  };
}

/** Reads every ask stored about one blocker, oldest first. */
export async function readAsksAbout(ctx: AppContext, blockerId: string): Promise<StoredAsk[]> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<StoredAskRow>(
      `select a.id, a.blocker_id, a.helper_id, a.week, a.asked_at, a.answer, a.answered_at
       from network.asks a
       where a.blocker_id = $1
       order by a.asked_at, a.helper_id`,
      [blockerId],
    ),
  );
  return rows.map(toStoredAsk);
}

/** Reads the ids of the founders asked about one blocker, sorted, so two sets can be compared. */
export async function readHelpersAskedAbout(ctx: AppContext, blockerId: string): Promise<string[]> {
  const asks = await readAsksAbout(ctx, blockerId);
  return asks.map((ask) => ask.helperId).sort();
}

/** Reads one stored ask by its id. */
export async function readAsk(ctx: AppContext, askId: string): Promise<StoredAsk> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<StoredAskRow>(
      `select a.id, a.blocker_id, a.helper_id, a.week, a.asked_at, a.answer, a.answered_at
       from network.asks a
       where a.id = $1`,
      [askId],
    ),
  );
  const [row] = rows;
  if (row === undefined) throw new Error('Expected the ask to be stored.');
  return toStoredAsk(row);
}

/** Reads `blockers.asks_sent_count`: all the asker ever sees of the asks (E11). */
export async function readAsksSentCount(ctx: AppContext, blockerId: string): Promise<number> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<{ asks_sent_count: number }>(
      `select b.asks_sent_count from network.blockers b where b.id = $1`,
      [blockerId],
    ),
  );
  const [row] = rows;
  if (row === undefined) throw new Error('Expected the blocker to be stored.');
  return row.asks_sent_count;
}

/** Counts every stored ask, about any blocker. */
export async function countAsks(ctx: AppContext): Promise<number> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<{ total: number }>(`select count(*)::int as total from network.asks`),
  );
  return rows[0]?.total ?? 0;
}

/** Records that `person` already had the weekly email of `week`, as the digest job does. */
export async function markDigestSent(
  ctx: AppContext,
  person: TestPerson,
  week: string,
): Promise<void> {
  await asServiceInTest(ctx.db, (sql) =>
    sql.query(`insert into network.digests_sent (person_id, week, sent_at) values ($1, $2, $3)`, [
      person.id,
      week,
      ctx.clock.now().toISOString(),
    ]),
  );
}

/** Takes a founder off the pilot list (I3), as Volta staff would. */
export async function takeOffPilotList(ctx: AppContext, person: TestPerson): Promise<void> {
  await asServiceInTest(ctx.db, (sql) =>
    sql.query(`delete from network.pilot_list where person_id = $1`, [person.id]),
  );
}

/**
 * Takes a topic off a founder's been-there list, as that founder does in Settings (spec 03 R4).
 */
export async function removeFromBeenThereList(
  ctx: AppContext,
  person: TestPerson,
  topicId: string,
): Promise<void> {
  await asPersonInTest(ctx.db, person.id, (sql) =>
    sql.query(`delete from network.been_there where person_id = $1 and topic_id = $2`, [
      person.id,
      topicId,
    ]),
  );
}

/** One line the service logged. */
export interface LoggedLine {
  readonly event: string;
  readonly fields: Readonly<Record<string, unknown>>;
}

/** A logger that keeps what it was given, for checking that a log line holds counts only. */
export function createRecordingLogger(): { readonly logger: Logger; readonly lines: LoggedLine[] } {
  const lines: LoggedLine[] = [];
  const record = (event: string, fields: Readonly<Record<string, unknown>> = {}): void => {
    lines.push({ event, fields });
  };
  return { logger: { info: record, warn: record, error: record }, lines };
}
