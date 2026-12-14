/**
 * What the help feature's database tests start from: one made-up scene of people around one
 * shared blocker, and the small reads a test uses to look at what was stored.
 *
 * Every person, company and text is made up (privacy rule 8). A scene is cheap, so each test
 * builds its own: tests never depend on each other's rows, and no company reaches the cap of 4
 * open blockers.
 */

import type { CurrentPerson } from '@/app-context/types';
import { runAs } from '@/db/actor';
import type { ContactDetails } from '@/features/settings';
import type { LogFields, Logger } from '@/lib/logger';

import { personContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  postBlocker,
  type PostBlockerOptions,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

/** A test context with a signed-in person: what a service function is called with. */
export type TestPersonContext = TestContext & { readonly person: CurrentPerson };

/** The people around one blocker. */
export interface HelpScene {
  /** The founder who posted the blocker. */
  readonly asker: TestPerson;
  readonly askerCompany: TestCompany;
  /** Another founder of the asker's company: sees the facts, never the words (G15). */
  readonly coFounder: TestPerson;
  /** A founder of another company, who helps. */
  readonly helper: TestPerson;
  readonly helperCompany: TestCompany;
  /** A founder of a third company, who has nothing to do with the blocker. */
  readonly bystander: TestPerson;
  readonly staff: TestPerson;
  readonly coach: TestPerson;
  /** The asker's blocker. Shared without a name unless the test says otherwise. */
  readonly blockerId: string;
}

/**
 * Builds a fresh scene: three companies, the asker's blocker posted through the database's own
 * save function, one staff member and one coach. Needs the starting topics.
 */
export async function buildHelpScene(
  ctx: TestContext,
  blocker: PostBlockerOptions = {},
): Promise<HelpScene> {
  const askerCompany = await insertCompany(ctx);
  const helperCompany = await insertCompany(ctx);
  const bystanderCompany = await insertCompany(ctx);
  const asker = await insertFounder(ctx, askerCompany);
  const coFounder = await insertFounder(ctx, askerCompany);
  const helper = await insertFounder(ctx, helperCompany);
  const bystander = await insertFounder(ctx, bystanderCompany);
  const staff = await insertStaff(ctx);
  const coach = await insertCoach(ctx);
  const { blockerId } = await postBlocker(ctx, asker, blocker);
  return {
    asker,
    askerCompany,
    coFounder,
    helper,
    helperCompany,
    bystander,
    staff,
    coach,
    blockerId,
  };
}

/** The context of one made-up person, as a request would load it. */
export function as(ctx: TestContext, person: TestPerson): Promise<TestPersonContext> {
  return personContext(ctx, person.id);
}

/** The contact details the mocked settings feature hands the helper's page. */
export function contactDetailsOf(person: TestPerson): ContactDetails {
  return { email: person.email, slackMemberId: null, bookingUrl: null, videoUrl: null };
}

/** Gives a person a Slack member ID in their settings row, as Settings would have saved it. */
export async function setSlackMemberId(
  ctx: TestContext,
  person: TestPerson,
  slackMemberId: string,
): Promise<void> {
  await runAs(ctx.db, { kind: 'person', personId: person.id }, async (sql) => {
    await sql.query(`select s.person_id from network.ensure_my_settings() s`);
    await sql.query(
      `update network.network_settings set slack_member_id = $2 where person_id = $1`,
      [person.id, slackMemberId],
    );
  });
}

/**
 * Reads, as the service, exactly what is stored for a reply's text: plain text (Laura 20 Nov,
 * L2). Null when there is no row.
 */
export async function storedReplyText(ctx: TestContext, replyId: string): Promise<string | null> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ text: string }>(`select t.text from network.reply_texts t where t.reply_id = $1`, [
      replyId,
    ]),
  );
  return rows[0]?.text ?? null;
}

/** Reads, as the service, the stored optional line of a call offer. Null when there is none. */
export async function storedOfferNote(ctx: TestContext, offerId: string): Promise<string | null> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ note: string | null }>(
      `select d.note from network.call_offer_details d where d.call_offer_id = $1`,
      [offerId],
    ),
  );
  return rows[0]?.note ?? null;
}

/** A call offer's details as stored, read as the service. */
export interface StoredOfferDetails {
  readonly bookingUrl: string | null;
  readonly typedTimes: readonly string[];
  readonly videoUrl: string | null;
  readonly note: string | null;
}

/** Reads, as the service, everything stored for a call offer's details. Null when there is no row. */
export async function storedOfferDetails(
  ctx: TestContext,
  offerId: string,
): Promise<StoredOfferDetails | null> {
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{
      booking_url: string | null;
      typed_times: string[];
      video_url: string | null;
      note: string | null;
    }>(
      `select d.booking_url, d.typed_times, d.video_url, d.note
       from network.call_offer_details d where d.call_offer_id = $1`,
      [offerId],
    ),
  );
  const [row] = rows;
  if (row === undefined) return null;
  return {
    bookingUrl: row.booking_url,
    typedTimes: row.typed_times,
    videoUrl: row.video_url,
    note: row.note,
  };
}

/** Counts, as the service, the rows of one of the help tables for one blocker. */
export async function countHelpRows(
  ctx: TestContext,
  table: 'replies' | 'call_offers',
  blockerId: string,
): Promise<number> {
  const statement =
    table === 'replies'
      ? `select count(*)::int as n from network.replies r where r.blocker_id = $1`
      : `select count(*)::int as n from network.call_offers o where o.blocker_id = $1`;
  const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query<{ n: number }>(statement, [blockerId]),
  );
  return rows[0]?.n ?? 0;
}

/** A logger that keeps every line, so a test can check what was (and was not) logged. */
export interface RecordingLogger extends Logger {
  /** Every line so far, as one JSON string each. */
  readonly lines: readonly string[];
}

/** Builds a logger that records instead of writing. */
export function createRecordingLogger(): RecordingLogger {
  const lines: string[] = [];
  const record = (level: string, event: string, fields: LogFields = {}): void => {
    lines.push(JSON.stringify({ level, event, ...fields }));
  };
  return {
    lines,
    info: (event, fields) => record('info', event, fields),
    warn: (event, fields) => record('warn', event, fields),
    error: (event, fields) => record('error', event, fields),
  };
}
