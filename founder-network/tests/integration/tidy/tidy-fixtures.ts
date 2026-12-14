/**
 * What the tidy step's database tests share: one made-up company whose names layer 1 must take
 * out, answers in the shape the AI seam is asked for, and a logger that keeps its lines so a
 * test can read them (F2; spec 05 C2, A5; privacy rule 6).
 *
 * Everything is made up (privacy rule 8).
 */

import type { AppContext, PersonContext } from '@/app-context/types';
import { runAs } from '@/db/actor';
import type { LogFields, Logger } from '@/lib/logger';

import { personContext, type TestContext } from '../../support/context';
import {
  insertCompany,
  insertFounder,
  insertStartingTopics,
  insertTeamMember,
  type TestPerson,
} from '../../support/factories';

/** The company every test's founder belongs to. Its name is two words, neither an everyday word. */
export const COMPANY_NAME = 'Tidewrack Labs';
/** The founder who types the blockers. */
export const FOUNDER_NAME = 'Mei Tanaka';
/** Their co-founder: a teammate who can sign in. */
export const CO_FOUNDER_NAME = 'Sam Oduya';
/** A teammate without a login (`os.team_members`). */
export const TEAM_MEMBER_NAME = 'Priya Raman';

/** The people of one test database. */
export interface TidyPeople {
  readonly founder: TestPerson;
  readonly coFounder: TestPerson;
  /** A founder of another company, who has the network too. */
  readonly otherFounder: TestPerson;
}

/**
 * Inserts the six test topics, the company above with its two founders and one team member, and
 * a founder of another company.
 */
export async function insertTidyPeople(ctx: AppContext): Promise<TidyPeople> {
  await insertStartingTopics(ctx);
  const company = await insertCompany(ctx, { name: COMPANY_NAME });
  const founder = await insertFounder(ctx, company, { fullName: FOUNDER_NAME });
  const coFounder = await insertFounder(ctx, company, { fullName: CO_FOUNDER_NAME });
  await insertTeamMember(ctx, company, TEAM_MEMBER_NAME);
  const otherCompany = await insertCompany(ctx, { name: 'Kelpline Systems' });
  const otherFounder = await insertFounder(ctx, otherCompany, { fullName: 'Lucas Brandt' });
  return { founder, coFounder, otherFounder };
}

/** One log line as a test reads it. */
export interface RecordedLogLine {
  readonly level: 'info' | 'warn' | 'error';
  readonly event: string;
  readonly fields: LogFields;
}

/** A logger that keeps every line it is given. */
export interface RecordingLogger extends Logger {
  readonly lines: readonly RecordedLogLine[];
}

/** Builds a logger that keeps its lines instead of writing them. */
export function createRecordingLogger(): RecordingLogger {
  const lines: RecordedLogLine[] = [];
  const keep =
    (level: RecordedLogLine['level']) =>
    (event: string, fields: LogFields = {}): void => {
      lines.push({ level, event, fields });
    };
  return { lines, info: keep('info'), warn: keep('warn'), error: keep('error') };
}

/**
 * The context of a signed-in person whose log lines the test can read.
 *
 * @returns the person's context, and the logger it writes to.
 */
export async function personContextWithLog(
  ctx: TestContext,
  personId: string,
): Promise<{ readonly asPerson: PersonContext; readonly log: RecordingLogger }> {
  const log = createRecordingLogger();
  return { asPerson: { ...(await personContext(ctx, personId)), logger: log }, log };
}

/** One card of an answer, in the shape the AI seam is asked for. Any part can be replaced. */
export function cardAnswer(
  overrides: Readonly<Record<string, unknown>> = {},
): Readonly<Record<string, unknown>> {
  return {
    identifying: [],
    wording: 'We cannot agree on hiring our first salesperson.',
    headline: 'Hiring a first salesperson',
    would_help: null,
    anonymity: 'yes',
    is_personal: false,
    topic: { verdict: 'placed', topic_id: 'hiring' },
    ...overrides,
  };
}

/** A whole answer for one blocker: the card, and no split unless one is given. */
export function blockerAnswer(
  card: Readonly<Record<string, unknown>> = cardAnswer(),
  split: unknown = null,
): Readonly<Record<string, unknown>> {
  return { is_blocker: true, blocker: card, split };
}

/** The topic part of an answer that suggests a new topic. */
export function newTopicAnswer(newTopic: {
  readonly broad_name: string;
  readonly specific_name: string;
  readonly example: string | null;
}): Readonly<Record<string, unknown>> {
  return {
    verdict: 'nothing_fits',
    closest_topic_id: 'hiring',
    closest_fit: 'loose',
    new_topic: newTopic,
  };
}

/** The tables a tidy step could wrongly have written to, with how many rows each holds. */
export async function countSavedRows(ctx: AppContext): Promise<Readonly<Record<string, number>>> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ name: string; rows: number }>(
      `select 'blockers' as name, count(*)::int as rows from network.blockers
       union all select 'shared_blockers', count(*)::int from network.shared_blockers
       union all select 'sharing_log', count(*)::int from network.sharing_log
       union all select 'topics', count(*)::int from network.topics
       union all select 'been_there', count(*)::int from network.been_there
       union all select 'monthly_update_drafts', count(*)::int from os.monthly_update_drafts`,
    ),
  );
  return Object.fromEntries(rows.map((row) => [row.name, row.rows]));
}
