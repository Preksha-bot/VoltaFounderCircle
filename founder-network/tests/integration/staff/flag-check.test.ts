/**
 * The daily flag check against a real (in-memory) database: one flag per blocker open 30 days,
 * new topics in the same email, a weekly digest that did not run, who the email goes to, what it
 * may say, and that nothing is told twice (F14; spec 01 L-2; spec 02 A4.11; spec 07 A3.12, A4.7,
 * A4.8, D7; ASSUMPTIONS I2, I3, E10; Laura 20 Nov, L5: each new topic with the headline of the
 * blocker it came from; Laura's main list, 30 Nov: only new topics that wait for staff, and the
 * subtopic pile counted in one line, never flagged).
 *
 * The digest, matching and help features are replaced (`phase2-build-kit/CONTRACTS.md`, section 0,
 * rule 3): the flag check asks them only "when was the last digest due" and "which week is
 * that", and the tests below give the answers. The topics feature is the real one.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppContext } from '@/app-context/types';
import type { EmailMessage } from '@/connections/types';
import { runAs } from '@/db/actor';
import { lastDigestDueAt } from '@/features/digest';
import { isoWeekOf } from '@/features/matching';
import { runFlagCheck, type FlagCheckCounts } from '@/features/staff';
import type * as FlagEmailModule from '@/features/staff/flag-email';
import { buildFlagEmail } from '@/features/staff/flag-email';
import { addDays } from '@/lib/clock';
import type { LogFields, Logger } from '@/lib/logger';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCoach,
  insertCompanyWithFounder,
  insertStaff,
  insertStartingTopics,
  insertWaitingTopic,
  mergeTopic,
  postBlocker,
  renameTopic,
  sendReply,
  TEST_TOPICS,
  type PostBlockerOptions,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import {
  clearFlagsAndJobRuns,
  listEveryWaitingTopic,
  readFlags,
  recordDigestRun,
} from './staff-fixtures';

vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));
// The real builder, watched: how often a run builds the email, and one test makes it throw.
vi.mock('@/features/staff/flag-email', async (importOriginal) => {
  const original = await importOriginal<typeof FlagEmailModule>();
  return { ...original, buildFlagEmail: vi.fn(original.buildFlagEmail) };
});

const NOW = new Date(TEST_NOW);
/** The Tuesday 13:00 UTC before the tests' "now" (a Friday), and its ISO week. */
const DIGEST_DUE_AT = new Date('2026-11-17T13:00:00.000Z');
const DIGEST_WEEK = '2026-W47';
const ONE_SECOND_IN_DAYS = 1 / (24 * 60 * 60);
const ORIGINAL_TEXT = 'Harbourline Foods has sat on our pilot contract since June.';
const WORDING = 'A large buyer has sat on our pilot contract for months.';

const NOTHING_FLAGGED: FlagCheckCounts = {
  blockersFlagged: 0,
  newTopicsFlagged: 0,
  digestsMissedFlagged: 0,
  emailsSent: 0,
  emailsFailed: 0,
};

interface PostedTestBlocker {
  readonly blockerId: string;
  readonly founder: TestPerson;
  readonly company: TestCompany;
}

let ctx: TestContext;
let offCtx: TestContext;
let staff: TestPerson;
let secondStaff: TestPerson;
let coach: TestPerson;
let founder: TestPerson;
let topicsMade = 0;

/** A blocker of a new company, posted `daysAgo` days before the test's "now". */
async function blockerPostedDaysAgo(
  daysAgo: number,
  options: PostBlockerOptions = {},
): Promise<PostedTestBlocker> {
  const made = await insertCompanyWithFounder(ctx);
  const { blockerId } = await postBlocker(ctx, made.founder, {
    ...options,
    at: addDays(ctx.clock.now(), -daysAgo),
  });
  return { blockerId, founder: made.founder, company: made.company };
}

/**
 * A topic no row of the main list has, fresh for each call: what a founder types under it is a
 * new topic that waits for staff (30 Nov).
 */
function aNewTopicName(): string {
  topicsMade += 1;
  return `Robotics ${topicsMade}`;
}

/**
 * A new topic a founder added, waiting off the main list, with no blocker under it, as a seed
 * would leave it.
 */
async function addedTopic(): Promise<{
  readonly id: string;
  readonly broadName: string;
  readonly specificName: string;
}> {
  const broadName = aNewTopicName();
  const specificName = `Made-up topic ${topicsMade}`;
  const id = await insertWaitingTopic(ctx, {
    id: `made-up-topic-${topicsMade}`,
    broadName,
    specificName,
  });
  return { id, broadName, specificName };
}

/**
 * Starts a test from nothing to tell: the weekly digest ran, whatever earlier tests of this file
 * added waits no more (staff added it to the main list, so the subtopic pile is empty), and
 * whatever they left open is flagged here, silently, by a check run far in the future. So each
 * test counts only what it sets up itself, whatever ran before it.
 */
async function startClean(): Promise<void> {
  ctx.clock.set(NOW);
  await listEveryWaitingTopic(ctx, staff);
  await clearFlagsAndJobRuns(ctx);
  await recordDigestRun(ctx, { startedAt: DIGEST_DUE_AT, status: 'succeeded' });
  ctx.clock.set(addDays(NOW, 4000));
  await runFlagCheck(ctx);
  ctx.clock.set(NOW);
  ctx.connections.email.clear();
}

/** As `startClean`, but with no recorded run of the weekly digest and no flag about one. */
async function startCleanWithoutDigestRun(): Promise<void> {
  await startClean();
  await runAs(ctx.db, { kind: 'service' }, async (sql) => {
    await sql.query(`delete from network.job_runs`);
    await sql.query(`delete from network.flags_sent where kind = 'digest_missed'`);
  });
}

async function flaggedSubjects(kind: string): Promise<string[]> {
  return (await readFlags(ctx)).filter((flag) => flag.kind === kind).map((flag) => flag.subject_id);
}

function flagEmails(): readonly EmailMessage[] {
  return ctx.connections.email.sent;
}

/** The flag email handed over first. Every staff member is sent the same content. */
function firstEmail(): EmailMessage {
  const [email] = flagEmails();
  if (email === undefined) throw new Error('No flag email was handed over.');
  return email;
}

beforeAll(async () => {
  ctx = await createTestContext();
  offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
  await insertStartingTopics(ctx);
  staff = await insertStaff(ctx);
  secondStaff = await insertStaff(ctx);
  coach = await insertCoach(ctx);
  ({ founder } = await insertCompanyWithFounder(ctx));
});

afterAll(async () => {
  await ctx.db.close();
});

beforeEach(async () => {
  vi.mocked(lastDigestDueAt).mockReset().mockReturnValue(DIGEST_DUE_AT);
  vi.mocked(isoWeekOf).mockReset().mockReturnValue(DIGEST_WEEK);
  await startClean();
  vi.mocked(buildFlagEmail).mockClear();
});

/** A context that records every log line, whatever its level, beside the lines themselves. */
function withRecordedLog(base: AppContext): {
  readonly logged: AppContext;
  readonly lines: { level: string; event: string; fields: LogFields }[];
} {
  const lines: { level: string; event: string; fields: LogFields }[] = [];
  const record =
    (level: string) =>
    (event: string, fields: LogFields = {}): void =>
      void lines.push({ level, event, fields });
  const logger: Logger = { info: record('info'), warn: record('warn'), error: record('error') };
  return { logged: { ...base, logger }, lines };
}

describe('a blocker open for 30 days (I2)', () => {
  it('flags a blocker exactly when it has been open 30 days', async () => {
    const { blockerId } = await blockerPostedDaysAgo(30);

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({ ...NOTHING_FLAGGED, blockersFlagged: 1, emailsSent: 2 });
    expect(await readFlags(ctx)).toContainEqual({
      kind: 'blocker_open_too_long',
      subject_id: blockerId,
      sent_at: NOW,
    });
  });

  it('does not flag a blocker one second before 30 days', async () => {
    await blockerPostedDaysAgo(30 - ONE_SECOND_IN_DAYS);

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual(NOTHING_FLAGGED);
    expect(flagEmails()).toEqual([]);
  });

  it('sends no second flag on a second check', async () => {
    const { blockerId } = await blockerPostedDaysAgo(31);
    const first = await runFlagCheck(ctx);
    ctx.connections.email.clear();

    ctx.clock.advance(1);
    const second = await runFlagCheck(ctx);

    expect(first.blockersFlagged).toBe(1);
    expect(second).toEqual(NOTHING_FLAGGED);
    expect(flagEmails()).toEqual([]);
    expect(
      (await flaggedSubjects('blocker_open_too_long')).filter((id) => id === blockerId),
    ).toHaveLength(1);
  });

  it('flags a blocker kept with Only Volta too', async () => {
    const { blockerId } = await blockerPostedDaysAgo(45, { sharingChoice: 'volta_only' });

    const counts = await runFlagCheck(ctx);

    expect(counts.blockersFlagged).toBe(1);
    expect(await flaggedSubjects('blocker_open_too_long')).toContain(blockerId);
  });

  it('does not flag a blocker that was closed, however long it was open', async () => {
    const made = await blockerPostedDaysAgo(60);
    await closeBlocker(ctx, made.founder, made.blockerId, { at: addDays(NOW, -1) });

    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);
  });

  it('puts every blocker that is due in ONE email to each staff member, oldest first', async () => {
    await blockerPostedDaysAgo(31, { headline: 'Second oldest blocker' });
    await blockerPostedDaysAgo(90, { headline: 'Oldest blocker' });

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({ ...NOTHING_FLAGGED, blockersFlagged: 2, emailsSent: 2 });
    expect(flagEmails()).toHaveLength(2);
    const body = firstEmail().textBody;
    expect(body.indexOf('Oldest blocker')).toBeGreaterThan(-1);
    expect(body.indexOf('Oldest blocker')).toBeLessThan(body.indexOf('Second oldest blocker'));
  });
});

describe('what the flag email says and does not say', () => {
  it('names the headline, the topic and the days open, and links to the dashboard', async () => {
    await blockerPostedDaysAgo(33, {
      headline: 'Enterprise buyer has gone quiet',
      topicId: TEST_TOPICS.b2bEnterprise.id,
    });

    await runFlagCheck(ctx);

    const email = firstEmail();
    expect(email.subject).toBe('Founders Circle: 1 thing to know about');
    expect(email.textBody).toContain('Enterprise buyer has gone quiet');
    expect(email.textBody).toContain('Sales › B2B and enterprise sales');
    expect(email.textBody).toContain('open for 33 days');
    expect(email.textBody).toContain(`${ctx.config.appBaseUrl}/staff/dashboard`);
    expect(email.htmlBody).toContain('Enterprise buyer has gone quiet');
    expect(email.htmlBody).toContain(`href="${ctx.config.appBaseUrl}/staff/dashboard"`);
  });

  it('never carries who posted the blocker, their company, the original text or the wording', async () => {
    const made = await blockerPostedDaysAgo(40, {
      sharingChoice: 'without_name',
      originalText: ORIGINAL_TEXT,
      wording: WORDING,
      wouldHelp: 'an introduction to a procurement lead',
    });
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    await sendReply(ctx, helper, made.blockerId, 'We sent them a one-page summary.');

    await runFlagCheck(ctx);

    const everything = JSON.stringify(flagEmails());
    expect(everything).not.toContain(made.founder.fullName);
    expect(everything).not.toContain(made.company.name);
    expect(everything).not.toContain(made.founder.email);
    expect(everything).not.toContain(ORIGINAL_TEXT);
    expect(everything).not.toContain('Harbourline');
    expect(everything).not.toContain(WORDING);
    expect(everything).not.toContain('procurement lead');
    expect(everything).not.toContain('one-page summary');
    expect(everything).not.toContain(helper.fullName);
  });

  it('never carries the original text of a blocker kept with Only Volta', async () => {
    await blockerPostedDaysAgo(40, {
      sharingChoice: 'volta_only',
      originalText: ORIGINAL_TEXT,
      wording: WORDING,
    });

    await runFlagCheck(ctx);

    const everything = JSON.stringify(flagEmails());
    expect(flagEmails()).toHaveLength(2);
    expect(everything).not.toContain(ORIGINAL_TEXT);
    expect(everything).not.toContain(WORDING);
  });

  it('is a staff email: its own kind, the sender’s address, and no unsubscribe header or stop link', async () => {
    await blockerPostedDaysAgo(30);

    await runFlagCheck(ctx);

    const email = firstEmail();
    const recipient = [staff, secondStaff].find((person) => person.id === email.toPersonId);
    expect(email).toMatchObject({
      kind: 'staff_flag',
      toName: recipient?.fullName,
      toAddress: recipient?.email,
      fromAddress: ctx.config.emailFrom,
      headers: {},
    });
    expect(email.textBody).not.toMatch(/unsubscribe|stop these emails/i);
    expect(email.htmlBody).not.toMatch(/unsubscribe|stop these emails/i);
  });

  it('escapes what it puts into the HTML body', async () => {
    await blockerPostedDaysAgo(30, { headline: 'Margins <5% & falling' });

    await runFlagCheck(ctx);

    expect(firstEmail().htmlBody).toContain('Margins &lt;5% &amp; falling');
    expect(firstEmail().htmlBody).not.toContain('<5%');
  });
});

describe('who the flag email goes to (I2)', () => {
  it('goes to every person with the staff role, one email each, and never to a coach or a founder', async () => {
    await blockerPostedDaysAgo(30);

    const counts = await runFlagCheck(ctx);

    expect(counts).toMatchObject({ blockersFlagged: 1, emailsSent: 2, emailsFailed: 0 });
    const recipients = flagEmails().map((email) => email.toPersonId);
    expect([...recipients].sort()).toEqual([staff.id, secondStaff.id].sort());
    expect(recipients).not.toContain(coach.id);
    expect(recipients).not.toContain(founder.id);
    expect(flagEmails()[0]?.textBody).toBe(flagEmails()[1]?.textBody);
  });

  it('keeps the flag when one of two hand-overs fails: the staff member who got it was told', async () => {
    await blockerPostedDaysAgo(30);
    ctx.connections.email.failNext('sender_refused');

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({
      ...NOTHING_FLAGGED,
      blockersFlagged: 1,
      emailsSent: 1,
      emailsFailed: 1,
    });
    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);
  });

  it('builds the email once, however many staff members it goes to', async () => {
    await blockerPostedDaysAgo(30);

    const counts = await runFlagCheck(ctx);

    expect(counts.emailsSent).toBe(2);
    expect(buildFlagEmail).toHaveBeenCalledTimes(1);
  });

  it('logs the staff member a hand-over failed for, with a closed-set reason and never the sender’s own words', async () => {
    await blockerPostedDaysAgo(30, { headline: 'Payroll is at risk' });
    const { logged, lines } = withRecordedLog(ctx);
    ctx.connections.email.failNext(`mailbox of ${staff.email} is full`);

    const counts = await runFlagCheck(logged);

    expect(counts).toMatchObject({ blockersFlagged: 1, emailsSent: 1, emailsFailed: 1 });
    const [line, ...others] = lines.filter((each) => each.event.startsWith('staff.flag_email'));
    expect(others).toEqual([]);
    expect(line).toEqual({
      level: 'warn',
      event: 'staff.flag_email_not_sent',
      fields: { personId: expect.any(String), reason: 'failed' },
    });
    expect([staff.id, secondStaff.id]).toContain(line?.fields.personId);
    const everything = JSON.stringify(lines);
    expect(everything).not.toContain('mailbox');
    expect(everything).not.toContain(staff.email);
    expect(everything).not.toContain(staff.fullName);
    expect(everything).not.toContain('Payroll');
  });

  it('logs a staff member the sender knows no address for, and still tells the other one', async () => {
    await blockerPostedDaysAgo(30);
    const { logged, lines } = withRecordedLog({
      ...ctx,
      connections: {
        ...ctx.connections,
        email: {
          findRecipient: (personId) =>
            personId === secondStaff.id
              ? Promise.resolve(null)
              : ctx.connections.email.findRecipient(personId),
          send: (message) => ctx.connections.email.send(message),
        },
      },
    });

    const counts = await runFlagCheck(logged);

    expect(counts).toMatchObject({ blockersFlagged: 1, emailsSent: 1, emailsFailed: 1 });
    expect(flagEmails().map((email) => email.toPersonId)).toEqual([staff.id]);
    expect(lines.filter((each) => each.event.startsWith('staff.flag_email'))).toEqual([
      {
        level: 'warn',
        event: 'staff.flag_email_not_sent',
        fields: { personId: secondStaff.id, reason: 'no_address' },
      },
    ]);
  });
});

describe('a bug in building the flag email', () => {
  it('fails the run, and is not counted or logged as a hand-over that failed', async () => {
    await blockerPostedDaysAgo(30);
    const { logged, lines } = withRecordedLog(ctx);
    vi.mocked(buildFlagEmail).mockImplementationOnce(() => {
      throw new RangeError('a made-up bug in the layout');
    });

    await expect(runFlagCheck(logged)).rejects.toThrow(RangeError);

    expect(flagEmails()).toEqual([]);
    expect(lines.filter((each) => each.event.startsWith('staff.flag_email'))).toEqual([]);
  });
});

describe('a flag email that reached nobody', () => {
  it('gives its claim back when no person has the staff role, so a later run tells them', async () => {
    const lonely = await createTestContext();
    try {
      await insertStartingTopics(lonely);
      await recordDigestRun(lonely, { startedAt: DIGEST_DUE_AT, status: 'succeeded' });
      const made = await insertCompanyWithFounder(lonely);
      await postBlocker(lonely, made.founder, { at: addDays(NOW, -30) });

      const withNobody = await runFlagCheck(lonely);
      expect(withNobody).toEqual(NOTHING_FLAGGED);
      expect(await readFlags(lonely)).toEqual([]);

      await insertStaff(lonely);
      const withStaff = await runFlagCheck(lonely);
      expect(withStaff).toEqual({ ...NOTHING_FLAGGED, blockersFlagged: 1, emailsSent: 1 });
    } finally {
      await lonely.db.close();
    }
  });

  it('gives its claim back when the sender cannot be reached, and logs ids and kinds only', async () => {
    const { blockerId } = await blockerPostedDaysAgo(30, { headline: 'Payroll is at risk' });
    const lines: { event: string; fields: LogFields }[] = [];
    const logger: Logger = {
      info: () => undefined,
      warn: () => undefined,
      error: (event, fields = {}) => void lines.push({ event, fields }),
    };
    const unreachable: AppContext = {
      ...ctx,
      logger,
      connections: {
        ...ctx.connections,
        email: {
          findRecipient: (personId) => ctx.connections.email.findRecipient(personId),
          send: () => Promise.reject(new TypeError(`could not reach ${staff.email}`)),
        },
      },
    };

    const counts = await runFlagCheck(unreachable);

    expect(counts).toEqual({ ...NOTHING_FLAGGED, emailsFailed: 2 });
    expect(await flaggedSubjects('blocker_open_too_long')).not.toContain(blockerId);
    expect(lines[0]).toMatchObject({
      event: 'staff.flag_email_failed',
      fields: { errorKind: 'TypeError' },
    });
    const logged = JSON.stringify(lines);
    expect(logged).not.toContain(staff.email);
    expect(logged).not.toContain(staff.fullName);
    expect(logged).not.toContain('Payroll');

    const retried = await runFlagCheck(ctx);
    expect(retried.blockersFlagged).toBe(1);
  });
});

describe('new topics waiting for staff (spec 02 A4.11; 30 Nov)', () => {
  it('lists a new topic added since the last flag email, in the same email as a blocker', async () => {
    const topic = await addedTopic();
    await blockerPostedDaysAgo(30, { headline: 'Enterprise buyer has gone quiet' });

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({
      ...NOTHING_FLAGGED,
      blockersFlagged: 1,
      newTopicsFlagged: 1,
      emailsSent: 2,
    });
    expect(flagEmails()).toHaveLength(2);
    const email = firstEmail();
    expect(email.subject).toBe('Founders Circle: 2 things to know about');
    expect(email.textBody).toContain('New topics waiting for you');
    expect(email.textBody).toContain(`${topic.broadName} › ${topic.specificName}`);
    expect(email.textBody).toContain('Enterprise buyer has gone quiet');
    expect(await readFlags(ctx)).toContainEqual({
      kind: 'new_topic',
      subject_id: topic.id,
      sent_at: NOW,
    });
  });

  it('lists a new topic once: the next email does not repeat it', async () => {
    const first = await addedTopic();
    await runFlagCheck(ctx);
    ctx.connections.email.clear();

    ctx.clock.advance(1);
    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);

    const second = await addedTopic();
    await runFlagCheck(ctx);

    const body = firstEmail().textBody;
    expect(body).toContain(second.specificName);
    expect(body).not.toContain(first.specificName);
  });

  it('lists each new topic with the headline of the blocker it came from: the earliest under it (L5)', async () => {
    ctx.clock.set(addDays(NOW, -2));
    const first = await insertCompanyWithFounder(ctx);
    const posted = await postBlocker(ctx, first.founder, {
      newTopic: { broadName: 'Medical devices', specificName: 'Selling into the US' },
      headline: 'No US distributor will take our calls',
      sharingChoice: 'volta_only',
    });
    ctx.clock.set(addDays(NOW, -1));
    const second = await insertCompanyWithFounder(ctx);
    await postBlocker(ctx, second.founder, {
      topicId: posted.topicId,
      headline: 'A later blocker under the same topic',
    });
    ctx.clock.set(NOW);

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({ ...NOTHING_FLAGGED, newTopicsFlagged: 1, emailsSent: 2 });
    const email = firstEmail();
    expect(email.textBody).toContain(
      '- Medical devices › Selling into the US, from the blocker "No US distributor will take our calls"',
    );
    expect(email.htmlBody).toContain(
      'Medical devices › Selling into the US, from the blocker &quot;No US distributor will take our calls&quot;',
    );
    expect(email.textBody).not.toContain('A later blocker under the same topic');
  });

  it('never says who posted the blocker a new topic came from, nor anything else of its text (L5)', async () => {
    const made = await insertCompanyWithFounder(ctx);
    await postBlocker(ctx, made.founder, {
      newTopic: { broadName: 'Public sector', specificName: 'Tenders and public buyers' },
      headline: 'Public tender portal rejected our bid',
      sharingChoice: 'with_name',
      originalText: ORIGINAL_TEXT,
      wording: WORDING,
      wouldHelp: 'an introduction to a procurement lead',
    });

    await runFlagCheck(ctx);

    const everything = JSON.stringify(flagEmails());
    expect(everything).toContain('Public tender portal rejected our bid');
    expect(everything).not.toContain(made.founder.fullName);
    expect(everything).not.toContain(made.company.name);
    expect(everything).not.toContain(made.founder.email);
    expect(everything).not.toContain(ORIGINAL_TEXT);
    expect(everything).not.toContain(WORDING);
    expect(everything).not.toContain('procurement lead');
  });

  it('keeps the headline out of the record of flags and out of the log', async () => {
    const made = await insertCompanyWithFounder(ctx);
    const posted = await postBlocker(ctx, made.founder, {
      newTopic: { broadName: 'Marketplaces', specificName: 'Marketplace listings' },
      headline: 'Marketplace delisted our product',
    });
    const lines: { event: string; fields: LogFields }[] = [];
    const record = (event: string, fields: LogFields = {}): void =>
      void lines.push({ event, fields });
    const logged: AppContext = { ...ctx, logger: { info: record, warn: record, error: record } };

    await runFlagCheck(logged);

    expect(await readFlags(ctx)).toContainEqual({
      kind: 'new_topic',
      subject_id: posted.topicId,
      sent_at: NOW,
    });
    expect(JSON.stringify(await readFlags(ctx))).not.toContain('Marketplace delisted');
    expect(JSON.stringify(lines)).not.toContain('Marketplace delisted');
    expect(JSON.stringify(lines)).not.toContain('Marketplace listings');
  });

  it('lists a new topic that has no blocker under it by its name alone', async () => {
    const topic = await addedTopic();

    await runFlagCheck(ctx);

    expect(firstEmail().textBody).toContain(`- ${topic.broadName} › ${topic.specificName}\n`);
    expect(firstEmail().textBody).not.toContain('from the blocker');
  });

  it('does not list a topic that was merged away before staff were told: it waits no more (L5)', async () => {
    const made = await insertCompanyWithFounder(ctx);
    const posted = await postBlocker(ctx, made.founder, {
      newTopic: { broadName: aNewTopicName(), specificName: 'Merged before the email' },
    });
    await mergeTopic(ctx, staff, posted.topicId, TEST_TOPICS.firstCustomer.id);

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual(NOTHING_FLAGGED);
    expect(await flaggedSubjects('new_topic')).not.toContain(posted.topicId);
    expect(flagEmails()).toEqual([]);
  });

  it('lists a renamed topic under the name it has now, and not again after a later rename', async () => {
    const made = await insertCompanyWithFounder(ctx);
    const broadName = aNewTopicName();
    const posted = await postBlocker(ctx, made.founder, {
      newTopic: { broadName, specificName: 'Named by the founder' },
    });
    await renameTopic(ctx, staff, posted.topicId, { broadName, specificName: 'Named by staff' });

    await runFlagCheck(ctx);
    const body = firstEmail().textBody;
    ctx.connections.email.clear();
    await renameTopic(ctx, staff, posted.topicId, {
      broadName,
      specificName: 'Named by staff again',
    });

    expect(body).toContain(`${broadName} › Named by staff,`);
    expect(body).not.toContain('Named by the founder');
    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);
  });

  it('never lists a topic of the starting list', async () => {
    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual(NOTHING_FLAGGED);
    expect(await flaggedSubjects('new_topic')).not.toContain(TEST_TOPICS.firstCustomer.id);
  });

  it('does not list a new topic staff added to the main list before they were told', async () => {
    const topic = await addedTopic();
    await listEveryWaitingTopic(ctx, staff);

    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);
    expect(await flaggedSubjects('new_topic')).not.toContain(topic.id);
  });

  it('names a typed topic that is its own subtopic once', async () => {
    const made = await insertCompanyWithFounder(ctx);
    const name = `Hospital procurement ${aNewTopicName()}`;
    await postBlocker(ctx, made.founder, {
      newTopic: { broadName: name, specificName: name },
      headline: 'Tender closed before we heard of it',
    });

    await runFlagCheck(ctx);

    expect(firstEmail().textBody).toContain(
      `- ${name}, from the blocker "Tender closed before we heard of it"`,
    );
    expect(firstEmail().textBody).not.toContain(`${name} › `);
  });
});

describe('the subtopic pile (30 Nov)', () => {
  /** A subtopic a founder types under Sales, a topic of the main list: it waits in the pile. */
  async function subtopicInThePile(specificName: string): Promise<string> {
    const made = await insertCompanyWithFounder(ctx);
    const posted = await postBlocker(ctx, made.founder, {
      newTopic: { broadName: 'Sales', specificName },
      headline: `Blocker under ${specificName}`,
    });
    return posted.topicId;
  }

  it('counts the pile in one line of an email sent for something else, and never lists a subtopic', async () => {
    const first = await subtopicInThePile('Pilot to paid contract');
    const second = await subtopicInThePile('Reseller margins');
    await blockerPostedDaysAgo(30, { headline: 'Enterprise buyer has gone quiet' });

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({ ...NOTHING_FLAGGED, blockersFlagged: 1, emailsSent: 2 });
    const email = firstEmail();
    expect(email.subject).toBe('Founders Circle: 1 thing to know about');
    expect(email.textBody).toContain(
      'Subtopic pile\n- 2 new subtopics are in the pile on the dashboard.',
    );
    expect(email.textBody).not.toContain('Pilot to paid contract');
    expect(email.textBody).not.toContain('Reseller margins');
    expect(email.textBody).not.toContain('New topics waiting for you');
    const flagged = await flaggedSubjects('new_topic');
    expect(flagged).not.toContain(first);
    expect(flagged).not.toContain(second);
  });

  it('sends no email for the pile alone, so staff are not written to every day while it waits', async () => {
    await subtopicInThePile('Trade show leads');

    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);
    expect(flagEmails()).toEqual([]);
    expect(await readFlags(ctx)).not.toContainEqual(expect.objectContaining({ kind: 'new_topic' }));
  });

  it('counts the pile next to a new topic, which is listed by name', async () => {
    await subtopicInThePile('Channel partner fees');
    const topic = await addedTopic();

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({ ...NOTHING_FLAGGED, newTopicsFlagged: 1, emailsSent: 2 });
    const body = firstEmail().textBody;
    expect(body).toContain(`- ${topic.broadName} › ${topic.specificName}`);
    expect(body).toContain('- 1 new subtopic is in the pile on the dashboard.');
    expect(body).not.toContain('Channel partner fees');
  });
});

describe('a weekly digest that did not run (spec 07 A4.7)', () => {
  it('reports the digest that was last due when no run of it succeeded since, once', async () => {
    await startCleanWithoutDigestRun();

    const counts = await runFlagCheck(ctx);

    expect(counts).toEqual({ ...NOTHING_FLAGGED, digestsMissedFlagged: 1, emailsSent: 2 });
    expect(await flaggedSubjects('digest_missed')).toEqual([DIGEST_WEEK]);
    expect(firstEmail().textBody).toContain(`week ${DIGEST_WEEK}`);
    expect(firstEmail().textBody).toContain('17 Nov 2026');
    expect(vi.mocked(lastDigestDueAt)).toHaveBeenCalledWith(NOW);
    expect(vi.mocked(isoWeekOf)).toHaveBeenCalledWith(DIGEST_DUE_AT);

    ctx.connections.email.clear();
    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);
  });

  it('reports nothing when a run of the digest succeeded at or after the moment it was due', async () => {
    await startCleanWithoutDigestRun();
    await recordDigestRun(ctx, { startedAt: DIGEST_DUE_AT, status: 'succeeded' });

    expect(await runFlagCheck(ctx)).toEqual(NOTHING_FLAGGED);
  });

  it('still reports it when the only run since then failed and the last success was before it was due', async () => {
    await startCleanWithoutDigestRun();
    await recordDigestRun(ctx, { startedAt: addDays(DIGEST_DUE_AT, 1), status: 'failed' });
    await recordDigestRun(ctx, {
      startedAt: addDays(DIGEST_DUE_AT, -ONE_SECOND_IN_DAYS),
      status: 'succeeded',
    });

    expect((await runFlagCheck(ctx)).digestsMissedFlagged).toBe(1);
  });

  it('reports the next week’s missed digest as a new flag', async () => {
    await startCleanWithoutDigestRun();
    await runFlagCheck(ctx);
    ctx.connections.email.clear();

    ctx.clock.advance(7);
    vi.mocked(lastDigestDueAt).mockReturnValue(addDays(DIGEST_DUE_AT, 7));
    vi.mocked(isoWeekOf).mockReturnValue('2026-W48');
    const counts = await runFlagCheck(ctx);

    expect(counts.digestsMissedFlagged).toBe(1);
    expect(await flaggedSubjects('digest_missed')).toEqual([DIGEST_WEEK, '2026-W48']);
  });
});

describe('the off switch (I3)', () => {
  it('does nothing while the off switch is set: no flag, no email', async () => {
    await blockerPostedDaysAgo(30);
    await addedTopic();
    const flagsBefore = await readFlags(ctx);

    const counts = await runFlagCheck(offCtx);

    expect(counts).toEqual(NOTHING_FLAGGED);
    expect(await readFlags(ctx)).toEqual(flagsBefore);
    expect(flagEmails()).toEqual([]);
    expect(offCtx.connections.email.sent).toEqual([]);
  });
});
