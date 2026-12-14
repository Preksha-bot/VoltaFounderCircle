/**
 * Small helpers for the staff feature's database tests: the asker's taps on a reply and on a call
 * offer, a recorded run of the weekly digest, and reads of the two tables the feature writes.
 *
 * What a founder does goes through the same statements the app uses, as that founder, with the
 * row rules applied (`docs/database.md`, sections 6 and 12). What a job or the seed owns is
 * written as the service. Made-up data only (privacy rule 8).
 */

import type { AppContext } from '@/app-context/types';
import { runAs } from '@/db/actor';

import type { TestPerson } from '../../support/factories';

/** The asker taps "This helped" on a reply, at the context's "now". */
export async function tapThisHelped(
  ctx: AppContext,
  asker: TestPerson,
  replyId: string,
): Promise<void> {
  await runAs(ctx.db, { kind: 'person', personId: asker.id }, (sql) =>
    sql.query(`update network.replies set helped_at = $2 where id = $1`, [
      replyId,
      ctx.clock.now().toISOString(),
    ]),
  );
}

/** The asker taps to book on a call offer and answers "Did you and … talk?", at "now". */
export async function tapToBookAndAnswer(
  ctx: AppContext,
  asker: TestPerson,
  callOfferId: string,
  answer: 'yes_it_helped' | 'yes' | 'not_yet' | 'did_not_happen',
): Promise<void> {
  const now = ctx.clock.now().toISOString();
  await runAs(ctx.db, { kind: 'person', personId: asker.id }, async (sql) => {
    await sql.query(`update network.call_offers set booking_tapped_at = $2 where id = $1`, [
      callOfferId,
      now,
    ]);
    await sql.query(
      `update network.call_offers set did_talk_answer = $2, did_talk_answered_at = $3
       where id = $1`,
      [callOfferId, answer, now],
    );
  });
}

/** Records a finished run of the weekly digest job, as the jobs feature would. */
export async function recordDigestRun(
  ctx: AppContext,
  run: { readonly startedAt: Date; readonly status: 'succeeded' | 'failed' },
): Promise<void> {
  await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query(
      `insert into network.job_runs (job_name, started_at, finished_at, status)
       values ('weekly_digest', $1, $1, $2)`,
      [run.startedAt.toISOString(), run.status],
    ),
  );
}

/** One row of `network.flags_sent`, as a test compares it. */
export interface FlagRow {
  readonly kind: string;
  readonly subject_id: string;
  readonly sent_at: Date;
}

/** Reads every flag staff were told about, in a fixed order. */
export function readFlags(ctx: AppContext): Promise<FlagRow[]> {
  return runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<FlagRow>(
      `select f.kind, f.subject_id, f.sent_at
       from network.flags_sent f
       order by f.kind, f.subject_id`,
    ),
  );
}

/** Empties what the flag check keeps and reads, so each test starts from nothing. */
export async function clearFlagsAndJobRuns(ctx: AppContext): Promise<void> {
  await runAs(ctx.db, { kind: 'service' }, async (sql) => {
    await sql.query(`delete from network.flags_sent`);
    await sql.query(`delete from network.job_runs`);
  });
}

/** Reads the ids on the pilot list, in a fixed order. */
export async function readPilotListIds(ctx: AppContext): Promise<string[]> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ person_id: string }>(
      `select p.person_id from network.pilot_list p order by p.person_id`,
    ),
  );
  return rows.map((row) => row.person_id);
}

/** Asks the database's one helper whether a founder has the network (I3). */
export async function personHasNetwork(ctx: AppContext, personId: string): Promise<boolean> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ has_network: boolean }>(
      `select network.person_has_network($1::uuid) as has_network`,
      [personId],
    ),
  );
  return rows[0]?.has_network ?? false;
}

/** One row of `network.topics`, as a test of a rename, a merge or an addition compares it. */
export interface TopicRow {
  readonly id: string;
  readonly broad_name: string;
  readonly specific_name: string;
  readonly is_active: boolean;
  /** True on Laura's main list; false while it waits for Volta staff (30 Nov). */
  readonly is_listed: boolean;
  readonly merged_into_topic_id: string | null;
}

/** Reads one topic as the service, whether or not it is still on the list. */
export async function readTopic(ctx: AppContext, topicId: string): Promise<TopicRow | undefined> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<TopicRow>(
      `select t.id, t.broad_name, t.specific_name, t.is_active, t.is_listed,
              t.merged_into_topic_id
       from network.topics t
       where t.id = $1`,
      [topicId],
    ),
  );
  return rows[0];
}

/** Reads the topic each of the given blockers sits under now, by blocker id. */
export async function readBlockerTopics(
  ctx: AppContext,
  blockerIds: readonly string[],
): Promise<Record<string, string>> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ id: string; topic_id: string }>(
      `select b.id, b.topic_id from network.blockers b where b.id = any($1::uuid[])`,
      [blockerIds],
    ),
  );
  return Object.fromEntries(rows.map((row) => [row.id, row.topic_id]));
}

/**
 * Adds every topic still waiting off the main list to it, as `staff` through `network.list_topic`
 * (30 Nov), so a test starts with no new topic and an empty subtopic pile.
 */
export async function listEveryWaitingTopic(ctx: AppContext, staff: TestPerson): Promise<void> {
  await runAs(ctx.db, { kind: 'person', personId: staff.id }, (sql) =>
    sql.query(
      `select network.list_topic(t.id, $1::timestamptz)
       from network.topics t
       where t.is_active and not t.is_listed`,
      [ctx.clock.now().toISOString()],
    ),
  );
}

/** Counts the rows of the record of additions to the main list, renames and merges. */
export async function countTopicChanges(ctx: AppContext): Promise<number> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ change_count: number }>(
      `select count(c.id)::int as change_count from network.topic_changes c`,
    ),
  );
  return rows[0]?.change_count ?? 0;
}

/**
 * Runs the database's own clean-up of reply and call-offer words at the context's "now", as the
 * help feature's job does (spec 08 P2: 30 days after the blocker closed).
 */
export async function deleteExpiredWords(ctx: AppContext): Promise<void> {
  await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query(`select network.delete_expired_help_texts($1::timestamptz, 30)`, [
      ctx.clock.now().toISOString(),
    ]),
  );
}
