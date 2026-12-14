/**
 * The weekly summary for Volta against a real (in-memory) database: who it goes to, that it is
 * sent once a week, what it says, that its numbers are the dashboard's, and what it must never
 * carry (F14; connections C5, C6; ASSUMPTIONS I7: Preksha, 11 Dec; I3; spec 07 A3.12, A4.4,
 * A4.8; CONTRACTS, position 20).
 *
 * Nothing is replaced: the topics, matching and digest features are the real ones, so the week
 * is the real ISO week and the daily flag check runs beside the summary as it does in the app.
 * Made-up data only (privacy rule 8).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { AppContext } from '@/app-context/types';
import { createStandinOutbox } from '@/connections/email/standin-outbox';
import type { EmailMessage } from '@/connections/types';
import { runAs } from '@/db/actor';
import {
  getStaffDashboard,
  runFlagCheck,
  runStaffWeeklySummary,
  type StaffWeeklySummaryCounts,
} from '@/features/staff';
import { summariseDashboard } from '@/features/staff/dashboard-numbers';
import { addDays } from '@/lib/clock';
import type { LogFields, Logger } from '@/lib/logger';
import { outboxCopy } from '@/prototype/emails/copy';
import { getOutboxPage } from '@/prototype/emails/service';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  offerCall,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type PostBlockerOptions,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { readFlags } from './staff-fixtures';

/** A Monday, 13:00 UTC: the hour the job runs at. ISO week 2026-W48. */
const NOW = new Date('2026-11-23T13:00:00.000Z');
const WEEK = '2026-W48';
const ONE_SECOND_IN_DAYS = 1 / (24 * 60 * 60);
/** The one address in the app's settings: a shared mailbox, nobody the made-up OS knows. */
const SUMMARY_ADDRESS = 'programme-team@volta-staff.example';

const ORIGINAL_TEXT = 'Harbourline Foods has sat on our pilot contract since June.';
const WORDING = 'A large buyer has sat on our pilot contract for months.';
const WOULD_HELP = 'an introduction to a procurement lead';
const REPLY_TEXT = 'We sent their legal team a one-page summary. It moved in a week.';
const CALL_NOTE = 'Happy to walk you through how we handled the security review.';
const WHAT_HELPED = 'We split the grant into two smaller applications.';

const NOTHING_SENT: StaffWeeklySummaryCounts = {
  summariesSent: 0,
  blockersOpenTooLong: 0,
  newTopicsWaiting: 0,
  emailsSent: 0,
  emailsFailed: 0,
};

interface PostedTestBlocker {
  readonly blockerId: string;
  readonly topicId: string;
  readonly founder: TestPerson;
  readonly company: TestCompany;
}

/** A blocker of a new company, posted `daysAgo` days before the context's "now". */
async function blockerPostedDaysAgo(
  ctx: TestContext,
  daysAgo: number,
  options: PostBlockerOptions = {},
): Promise<PostedTestBlocker> {
  const made = await insertCompanyWithFounder(ctx);
  const posted = await postBlocker(ctx, made.founder, {
    ...options,
    at: addDays(ctx.clock.now(), -daysAgo),
  });
  return { ...posted, founder: made.founder, company: made.company };
}

/** Takes a blocker down as `person`, through the database's own function (B18). */
async function takeDown(ctx: TestContext, person: TestPerson, blockerId: string): Promise<void> {
  await runAs(ctx.db, { kind: 'person', personId: person.id }, (sql) =>
    sql.query(`select network.take_down_blocker($1::uuid, $2::timestamptz)`, [
      blockerId,
      ctx.clock.now().toISOString(),
    ]),
  );
}

/** Forgets that a week's summary was sent, and what was handed over, so a test starts clean. */
async function forgetSummaries(ctx: TestContext): Promise<void> {
  await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query(`delete from network.flags_sent where kind = 'weekly_summary'`),
  );
  ctx.connections.email.clear();
}

async function summaryClaims(ctx: AppContext): Promise<string[]> {
  return (await readFlags(ctx))
    .filter((flag) => flag.kind === 'weekly_summary')
    .map((flag) => flag.subject_id);
}

/** The one summary handed over. Every addressee is sent the same content. */
function firstEmail(ctx: TestContext): EmailMessage {
  const [email] = ctx.connections.email.sent;
  if (email === undefined) throw new Error('No summary email was handed over.');
  return email;
}

/** Reads the number a line of the email carries: "- Open blockers: 12" gives 12. */
function numberOnLine(textBody: string, label: string): number {
  const line = textBody.split('\n').find((each) => each.startsWith(`- ${label}: `));
  if (line === undefined) throw new Error(`The email has no line "${label}".`);
  return Number(line.slice(`- ${label}: `.length));
}

/** The lines under one heading of the plain-text body, up to the next blank line. */
function partOf(textBody: string, heading: string): string[] {
  const lines = textBody.split('\n');
  const start = lines.indexOf(heading);
  if (start === -1) throw new Error(`The email has no part "${heading}".`);
  const end = lines.indexOf('', start);
  return lines.slice(start + 1, end === -1 ? undefined : end);
}

describe('who the weekly summary goes to, and how often (I7)', () => {
  let ctx: TestContext;
  let settingsCtx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let secondStaff: TestPerson;
  let coach: TestPerson;
  let founder: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext({ now: NOW });
    settingsCtx = await createTestContext({
      db: ctx.db,
      now: NOW,
      config: { staffSummaryEmail: SUMMARY_ADDRESS },
    });
    offCtx = await createTestContext({ db: ctx.db, now: NOW, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    secondStaff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
    ({ founder } = await blockerPostedDaysAgo(ctx, 40, { headline: 'Payroll is at risk' }));
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  beforeEach(async () => {
    ctx.clock.set(NOW);
    settingsCtx.clock.set(NOW);
    await forgetSummaries(ctx);
    settingsCtx.connections.email.clear();
  });

  describe('the one address in the settings', () => {
    it('sends ONE email, to that address and to no person, and none to staff', async () => {
      const counts = await runStaffWeeklySummary(settingsCtx);

      expect(counts).toEqual({
        summariesSent: 1,
        blockersOpenTooLong: 1,
        newTopicsWaiting: 0,
        emailsSent: 1,
        emailsFailed: 0,
      });
      expect(settingsCtx.connections.email.sent).toHaveLength(1);
      expect(firstEmail(settingsCtx)).toMatchObject({
        kind: 'staff_weekly_summary',
        toPersonId: null,
        toName: null,
        toAddress: SUMMARY_ADDRESS,
        fromAddress: settingsCtx.config.emailFrom,
        headers: {},
      });
    });

    it('gives the claim back when the hand-over fails, and never logs the address', async () => {
      const lines: { event: string; fields: LogFields }[] = [];
      const record = (event: string, fields: LogFields = {}): void =>
        void lines.push({ event, fields });
      const unreachable: AppContext = {
        ...settingsCtx,
        logger: { info: record, warn: record, error: record },
        connections: {
          ...settingsCtx.connections,
          email: {
            findRecipient: () => Promise.resolve(null),
            send: () => Promise.reject(new TypeError(`could not reach ${SUMMARY_ADDRESS}`)),
          },
        },
      };

      const counts = await runStaffWeeklySummary(unreachable);

      expect(counts).toEqual({ ...NOTHING_SENT, emailsFailed: 1 });
      expect(await summaryClaims(ctx)).toEqual([]);
      expect(lines).toEqual([
        {
          event: 'staff.weekly_summary_email_failed',
          fields: { addressee: 'settings_address', personId: null, errorKind: 'TypeError' },
        },
      ]);
      expect(JSON.stringify(lines)).not.toContain(SUMMARY_ADDRESS);

      expect((await runStaffWeeklySummary(settingsCtx)).summariesSent).toBe(1);
    });

    it('is kept by the outbox with no person and no name, and shown under its own kind', async () => {
      const outbox = createStandinOutbox(ctx.db);
      await outbox.clearOutbox();
      const withOutbox: AppContext = {
        ...settingsCtx,
        connections: { ...settingsCtx.connections, email: outbox },
      };

      await runStaffWeeklySummary(withOutbox);

      const kept = await outbox.listOutbox({ kind: 'staff_weekly_summary' });
      expect(kept).toHaveLength(1);
      expect(kept[0]).toMatchObject({ toPersonId: null, toName: null, toAddress: SUMMARY_ADDRESS });
      const page = await getOutboxPage(outbox, { openEmailId: kept[0]?.id ?? null });
      expect(page.emails).toMatchObject([
        { kind: 'staff_weekly_summary', toName: null, toAddress: SUMMARY_ADDRESS, isOpen: true },
      ]);
      expect(page.opened).toMatchObject({
        kind: 'open',
        email: { links: [`${ctx.config.appBaseUrl}/staff/dashboard`] },
      });
      expect(outboxCopy.kindLabel('staff_weekly_summary')).toBe('Weekly summary to Volta staff');
      expect(outboxCopy.recipient(null, SUMMARY_ADDRESS)).toBe(SUMMARY_ADDRESS);
      await outbox.clearOutbox();
    });
  });

  describe('when no address is set', () => {
    it('goes to every person with the staff role, one email each, and never to a coach or a founder', async () => {
      const counts = await runStaffWeeklySummary(ctx);

      expect(counts).toMatchObject({ summariesSent: 1, emailsSent: 2, emailsFailed: 0 });
      const emails = ctx.connections.email.sent;
      const recipients = emails.map((email) => email.toPersonId);
      expect([...recipients].sort()).toEqual([staff.id, secondStaff.id].sort());
      expect(recipients).not.toContain(coach.id);
      expect(recipients).not.toContain(founder.id);
      expect(emails.map((email) => email.toAddress)).not.toContain(coach.email);
      expect(emails[0]?.textBody).toBe(emails[1]?.textBody);
      const toStaff = emails.find((email) => email.toPersonId === staff.id);
      expect(toStaff).toMatchObject({
        kind: 'staff_weekly_summary',
        toName: staff.fullName,
        toAddress: staff.email,
        fromAddress: ctx.config.emailFrom,
        headers: {},
      });
    });

    it('keeps the claim when one of two hand-overs fails: the staff member who got it was told', async () => {
      ctx.connections.email.failNext('sender_refused');

      const counts = await runStaffWeeklySummary(ctx);

      expect(counts).toMatchObject({ summariesSent: 1, emailsSent: 1, emailsFailed: 1 });
      expect(await summaryClaims(ctx)).toEqual([WEEK]);
      expect(await runStaffWeeklySummary(ctx)).toEqual(NOTHING_SENT);
    });

    it('logs the staff member a hand-over failed for, with a closed-set reason and never the sender’s own words', async () => {
      const lines: { event: string; fields: LogFields }[] = [];
      const record = (event: string, fields: LogFields = {}): void =>
        void lines.push({ event, fields });
      const logged: AppContext = { ...ctx, logger: { info: record, warn: record, error: record } };
      ctx.connections.email.failNext(`mailbox of ${staff.email} is full`);

      const counts = await runStaffWeeklySummary(logged);

      expect(counts).toMatchObject({ summariesSent: 1, emailsSent: 1, emailsFailed: 1 });
      const [line, ...others] = lines.filter((each) => each.event.includes('summary_email'));
      expect(others).toEqual([]);
      expect(line).toEqual({
        event: 'staff.summary_email_not_sent',
        fields: { addressee: 'staff_member', personId: expect.any(String), reason: 'failed' },
      });
      expect([staff.id, secondStaff.id]).toContain(line?.fields.personId);
      const everything = JSON.stringify(lines);
      expect(everything).not.toContain('mailbox');
      expect(everything).not.toContain(staff.email);
      expect(everything).not.toContain(staff.fullName);
    });

    it('logs a staff member the sender knows no address for, and still sends to the other one', async () => {
      const lines: { event: string; fields: LogFields }[] = [];
      const record = (event: string, fields: LogFields = {}): void =>
        void lines.push({ event, fields });
      const withoutAddress: AppContext = {
        ...ctx,
        logger: { info: record, warn: record, error: record },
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
      };

      const counts = await runStaffWeeklySummary(withoutAddress);

      expect(counts).toMatchObject({ summariesSent: 1, emailsSent: 1, emailsFailed: 1 });
      expect(ctx.connections.email.sent.map((email) => email.toPersonId)).toEqual([staff.id]);
      expect(lines.filter((each) => each.event.includes('summary_email'))).toEqual([
        {
          event: 'staff.summary_email_not_sent',
          fields: { addressee: 'staff_member', personId: secondStaff.id, reason: 'no_address' },
        },
      ]);
    });

    it('gives its claim back when the sender cannot be reached, and logs ids and kinds only', async () => {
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

      const counts = await runStaffWeeklySummary(unreachable);

      expect(counts).toEqual({ ...NOTHING_SENT, emailsFailed: 2 });
      expect(await summaryClaims(ctx)).toEqual([]);
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatchObject({
        event: 'staff.weekly_summary_email_failed',
        fields: { addressee: 'staff_member', errorKind: 'TypeError' },
      });
      const logged = JSON.stringify(lines);
      expect(logged).not.toContain(staff.email);
      expect(logged).not.toContain(staff.fullName);
      expect(logged).not.toContain('Payroll');

      const retried = await runStaffWeeklySummary(ctx);
      expect(retried).toMatchObject({ summariesSent: 1, emailsSent: 2 });
    });

    it('gives its claim back when no person has the staff role, so a later run in the week sends it', async () => {
      const lonely = await createTestContext({ now: NOW });
      try {
        await insertStartingTopics(lonely);
        await insertCoach(lonely);
        await blockerPostedDaysAgo(lonely, 30);

        expect(await runStaffWeeklySummary(lonely)).toEqual(NOTHING_SENT);
        expect(await readFlags(lonely)).toEqual([]);
        expect(lonely.connections.email.sent).toEqual([]);

        const newStaff = await insertStaff(lonely);
        lonely.clock.advance(1);
        const withStaff = await runStaffWeeklySummary(lonely);
        expect(withStaff).toEqual({
          summariesSent: 1,
          blockersOpenTooLong: 1,
          newTopicsWaiting: 0,
          emailsSent: 1,
          emailsFailed: 0,
        });
        expect(lonely.connections.email.sent.map((email) => email.toPersonId)).toEqual([
          newStaff.id,
        ]);
      } finally {
        await lonely.db.close();
      }
    });
  });

  describe('once a week', () => {
    it('claims the ISO week with one row that holds no word of the email', async () => {
      await runStaffWeeklySummary(ctx);

      expect((await readFlags(ctx)).filter((flag) => flag.kind === 'weekly_summary')).toEqual([
        { kind: 'weekly_summary', subject_id: WEEK, sent_at: NOW },
      ]);
      expect(JSON.stringify(await readFlags(ctx))).not.toContain('Payroll');
    });

    it('sends nothing on a second run in the same ISO week, up to its last second', async () => {
      const first = await runStaffWeeklySummary(ctx);
      ctx.connections.email.clear();

      const sameMoment = await runStaffWeeklySummary(ctx);
      ctx.clock.set('2026-11-29T23:59:59.000Z');
      const sundayNight = await runStaffWeeklySummary(ctx);

      expect(first.summariesSent).toBe(1);
      expect(sameMoment).toEqual(NOTHING_SENT);
      expect(sundayNight).toEqual(NOTHING_SENT);
      expect(ctx.connections.email.sent).toEqual([]);
      expect(await summaryClaims(ctx)).toEqual([WEEK]);
    });

    it('sends the next summary from the first second of the next ISO week', async () => {
      await runStaffWeeklySummary(ctx);
      ctx.connections.email.clear();

      ctx.clock.set('2026-11-30T00:00:00.000Z');
      const nextWeek = await runStaffWeeklySummary(ctx);

      expect(nextWeek).toMatchObject({ summariesSent: 1, emailsSent: 2 });
      expect(await summaryClaims(ctx)).toEqual([WEEK, '2026-W49']);
    });

    it('sends one summary when two runs start at once', async () => {
      const both = await Promise.all([runStaffWeeklySummary(ctx), runStaffWeeklySummary(ctx)]);

      expect(both.map((counts) => counts.summariesSent).sort()).toEqual([0, 1]);
      expect(ctx.connections.email.sent).toHaveLength(2);
      expect(await summaryClaims(ctx)).toEqual([WEEK]);
    });

    it('is kept to one row a week by the database itself (migration 0022)', async () => {
      await runStaffWeeklySummary(ctx);
      const claimAgain = runAs(ctx.db, { kind: 'service' }, (sql) =>
        sql.query(
          `insert into network.flags_sent (kind, subject_id, sent_at)
           values ('weekly_summary', $1, $2)`,
          [WEEK, NOW.toISOString()],
        ),
      );

      await expect(claimAgain).rejects.toThrow(/flags_sent_one_per_kind_and_subject/);
    });

    it('does not count a week sent to the settings address again for staff', async () => {
      await runStaffWeeklySummary(settingsCtx);

      expect(await runStaffWeeklySummary(ctx)).toEqual(NOTHING_SENT);
      expect(ctx.connections.email.sent).toEqual([]);
    });
  });

  describe('the off switch (I3)', () => {
    it('does nothing while the off switch is set: no claim, no email', async () => {
      const counts = await runStaffWeeklySummary(offCtx);

      expect(counts).toEqual(NOTHING_SENT);
      expect(await summaryClaims(ctx)).toEqual([]);
      expect(offCtx.connections.email.sent).toEqual([]);
      expect(ctx.connections.email.sent).toEqual([]);
    });
  });
});

describe('what the weekly summary says (I7)', () => {
  let ctx: TestContext;
  let staff: TestPerson;
  let asker: TestPerson;
  let askerCompany: TestCompany;
  let helper: TestPerson;
  let helperCompany: TestCompany;

  /**
   * A made-up programme, as it stands on the Monday of the run:
   * - open 45 days, shared with a name, with a reply (3 days ago) and a call offer (2 days ago);
   * - open 31 days, kept with Only Volta;
   * - open 12 days under a subtopic its founder typed under Sales (the pile), no help;
   * - open 2 days under a new topic its founder typed, no help;
   * - closed yesterday as "Solved with a founder's help" (replied to 15 days ago);
   * - closed 9 days ago as "No longer a priority";
   * - posted 3 days ago and taken down by its founder yesterday.
   */
  async function buildProgramme(): Promise<void> {
    staff = await insertStaff(ctx);
    await insertCoach(ctx);
    askerCompany = await insertCompany(ctx, { name: 'Brightwater Robotics' });
    asker = await insertFounder(ctx, askerCompany, { fullName: 'Mei Tanaka' });
    helperCompany = await insertCompany(ctx, { name: 'Tidewrack Labs' });
    helper = await insertFounder(ctx, helperCompany, { fullName: 'Sam Oduya' });

    const { blockerId: oldSharedBlockerId } = await postBlocker(ctx, asker, {
      at: addDays(NOW, -45),
      sharingChoice: 'with_name',
      topicId: TEST_TOPICS.b2bEnterprise.id,
      headline: 'Enterprise buyer has gone quiet',
      originalText: ORIGINAL_TEXT,
      wording: WORDING,
      wouldHelp: WOULD_HELP,
    });
    await blockerPostedDaysAgo(ctx, 31, {
      sharingChoice: 'volta_only',
      topicId: TEST_TOPICS.cashflow.id,
      headline: 'Payroll is at risk next month',
    });
    await blockerPostedDaysAgo(ctx, 12, {
      newTopic: { broadName: 'Sales', specificName: 'Pilot to paid contract' },
      headline: 'Pilot customer will not sign',
    });
    await blockerPostedDaysAgo(ctx, 2, {
      newTopic: { broadName: 'Medical devices', specificName: 'Selling into the US' },
      headline: 'No US distributor will take our calls',
    });
    const solved = await blockerPostedDaysAgo(ctx, 20, {
      topicId: TEST_TOPICS.grants.id,
      headline: 'Grant application was turned down',
    });
    const dropped = await blockerPostedDaysAgo(ctx, 10, {
      headline: 'Landing page does not convert',
    });
    const takenDown = await blockerPostedDaysAgo(ctx, 3, { headline: 'Posted by mistake' });

    ctx.clock.set(addDays(NOW, -15));
    await sendReply(ctx, helper, solved.blockerId, 'Split it into two smaller applications.');
    ctx.clock.set(addDays(NOW, -9));
    await closeBlocker(ctx, dropped.founder, dropped.blockerId, { status: 'no_longer_priority' });
    ctx.clock.set(addDays(NOW, -3));
    await sendReply(ctx, helper, oldSharedBlockerId, REPLY_TEXT);
    ctx.clock.set(addDays(NOW, -2));
    await offerCall(ctx, helper, oldSharedBlockerId, { note: CALL_NOTE });
    ctx.clock.set(addDays(NOW, -1));
    await closeBlocker(ctx, solved.founder, solved.blockerId, {
      status: 'solved_with_help',
      helpedByPersonId: helper.id,
      whatHelped: WHAT_HELPED,
      shareWhatHelped: true,
    });
    await takeDown(ctx, takenDown.founder, takenDown.blockerId);
    ctx.clock.set(NOW);
  }

  beforeAll(async () => {
    ctx = await createTestContext({ now: NOW });
    await insertStartingTopics(ctx);
    await buildProgramme();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  beforeEach(async () => {
    ctx.clock.set(NOW);
    await forgetSummaries(ctx);
  });

  it('writes the whole summary: what needs attention, the last 7 days, the numbers, the new topics, the link', async () => {
    const counts = await runStaffWeeklySummary(ctx);

    expect(counts).toEqual({
      summariesSent: 1,
      blockersOpenTooLong: 2,
      newTopicsWaiting: 1,
      emailsSent: 1,
      emailsFailed: 0,
    });
    const email = firstEmail(ctx);
    expect(email.subject).toBe('Founders Circle: weekly summary, 23 Nov 2026');
    expect(email.textBody).toBe(
      [
        'This is the weekly summary of the Founders Circle for Volta staff, as of 23 Nov 2026.',
        '',
        'Needs attention: open 30 days or more',
        '- Enterprise buyer has gone quiet (Sales › B2B and enterprise sales), open for 45 days',
        '- Payroll is at risk next month (Funding and fundraising › Cash flow and runway), open for 31 days',
        '',
        'The last 7 days',
        '- Blockers posted: 2',
        '- Closed as Solved: 0',
        "- Closed as Solved with a founder's help: 1",
        '- Closed as No longer a priority: 0',
        '- Blockers taken down: 1',
        '- Replies sent: 1',
        '- Call offers sent: 1',
        '',
        'Where things stand',
        '- Open blockers: 4',
        '- Open 30 days or more: 2',
        '- Shared, no reply or call offer yet: 2',
        '- Closed blockers: 2',
        '- Closed as Solved: 0',
        "- Closed as Solved with a founder's help: 1",
        '- Closed as No longer a priority: 1',
        '',
        'New topics waiting',
        '- Medical devices › Selling into the US, from the blocker "No US distributor will take our calls"',
        '1 new subtopic is in the pile on the dashboard.',
        '',
        `Open the staff dashboard: ${ctx.config.appBaseUrl}/staff/dashboard`,
      ].join('\n'),
    );
  });

  it('links to the staff dashboard: a labelled link in the HTML, the bare address in the text', async () => {
    await runStaffWeeklySummary(ctx);

    const { textBody, htmlBody } = firstEmail(ctx);
    const dashboardUrl = `${ctx.config.appBaseUrl}/staff/dashboard`;
    expect(textBody.endsWith(`Open the staff dashboard: ${dashboardUrl}`)).toBe(true);
    expect(htmlBody).toContain(`<a href="${dashboardUrl}">Open the staff dashboard</a>`);
    expect(htmlBody.match(/<a /g)).toHaveLength(1);
    expect(htmlBody).toContain(
      '<li>Enterprise buyer has gone quiet (Sales › B2B and enterprise sales), open for 45 days</li>',
    );
  });

  it('shows the numbers the dashboard shows at the same moment', async () => {
    const view = await getStaffDashboard(await personContext(ctx, staff.id));
    const tiles = summariseDashboard(view).blockersByCategory;

    await runStaffWeeklySummary(ctx);

    const { textBody } = firstEmail(ctx);
    const standing = partOf(textBody, 'Where things stand').join('\n');
    expect(numberOnLine(standing, 'Open blockers')).toBe(view.totals.openBlockers);
    expect(numberOnLine(standing, 'Open 30 days or more')).toBe(view.totals.openTooLong);
    expect(numberOnLine(standing, 'Shared, no reply or call offer yet')).toBe(
      view.totals.openWithoutHelp,
    );
    expect(numberOnLine(standing, 'Closed blockers')).toBe(view.totals.closedBlockers);
    expect(numberOnLine(standing, 'Closed as Solved')).toBe(tiles.solved);
    expect(numberOnLine(standing, "Closed as Solved with a founder's help")).toBe(
      view.totals.closedWithFoundersHelp,
    );
    expect(numberOnLine(standing, 'Closed as No longer a priority')).toBe(tiles.no_longer_priority);
    expect(numberOnLine(standing, 'Open blockers')).toBe(tiles.open);
    expect(numberOnLine(standing, 'Open 30 days or more')).toBe(tiles.open_too_long);
    expect(numberOnLine(standing, 'Shared, no reply or call offer yet')).toBe(
      tiles.open_without_help,
    );
    expect(numberOnLine(standing, 'Closed blockers')).toBe(tiles.closed);
    // The blockers it lists are the dashboard's rows marked "30 days or more", oldest first.
    const listed = partOf(textBody, 'Needs attention: open 30 days or more');
    const openTooLong = view.blockers
      .filter((row) => row.isOpenTooLong)
      .sort((first, second) => first.postedAt.getTime() - second.postedAt.getTime());
    expect(listed).toHaveLength(view.totals.openTooLong);
    expect(listed).toEqual(
      openTooLong.map((row) => expect.stringContaining(`- ${row.headline} (`) as unknown),
    );
    expect(listed.map((line) => Number(/open for (\d+) days$/.exec(line)?.[1]))).toEqual(
      openTooLong.map((row) => row.daysOpen),
    );
  });

  it('never carries who posted a blocker, a company, the original text, the wording, or a word of a reply or a call offer', async () => {
    await runStaffWeeklySummary(ctx);

    const everything = JSON.stringify(ctx.connections.email.sent);
    expect(everything).toContain('Enterprise buyer has gone quiet');
    for (const forbidden of [
      asker.fullName,
      'Tanaka',
      asker.email,
      askerCompany.name,
      'Brightwater',
      helper.fullName,
      'Oduya',
      helper.email,
      helperCompany.name,
      ORIGINAL_TEXT,
      'Harbourline',
      WORDING,
      WOULD_HELP,
      REPLY_TEXT,
      'one-page summary',
      CALL_NOTE,
      'security review',
      WHAT_HELPED,
      'two smaller applications',
      'Tue 2 pm',
      'https://video.example/room',
    ]) {
      expect(everything).not.toContain(forbidden);
    }
  });

  it('is a staff email: no footer, no stop link, no unsubscribe header, and no word about a prototype', async () => {
    await runStaffWeeklySummary(ctx);

    const email = firstEmail(ctx);
    expect(email.headers).toEqual({});
    expect(`${email.subject}${email.textBody}${email.htmlBody}`).not.toMatch(
      /unsubscribe|stop these emails|prototype|stand-in/i,
    );
  });

  it('logs and records counts only: no headline and no topic name', async () => {
    const lines: { event: string; fields: LogFields }[] = [];
    const record = (event: string, fields: LogFields = {}): void =>
      void lines.push({ event, fields });
    const logged: AppContext = { ...ctx, logger: { info: record, warn: record, error: record } };

    const counts = await runStaffWeeklySummary(logged);

    const kept = JSON.stringify([lines, counts, await readFlags(ctx)]);
    expect(kept).not.toContain('Enterprise buyer');
    expect(kept).not.toContain('Medical devices');
    expect(Object.values(counts).every((value) => typeof value === 'number')).toBe(true);
  });

  it('lists a blocker again that the daily flag email already told staff about: it is a round-up', async () => {
    await runFlagCheck(ctx);
    ctx.connections.email.clear();
    expect((await runFlagCheck(ctx)).blockersFlagged).toBe(0);

    await runStaffWeeklySummary(ctx);

    const { textBody } = firstEmail(ctx);
    expect(textBody).toContain('- Enterprise buyer has gone quiet (');
    expect(textBody).toContain('- Payroll is at risk next month (');
    expect(textBody).toContain(
      '- Medical devices › Selling into the US, from the blocker "No US distributor will take our calls"',
    );
  });

  it('leaves the daily flag email as it was: the summary claims no flag of its own kind', async () => {
    const lonely = await createTestContext({ now: NOW });
    try {
      await insertStartingTopics(lonely);
      await insertStaff(lonely);
      await blockerPostedDaysAgo(lonely, 30, { headline: 'Flagged after the summary' });

      await runStaffWeeklySummary(lonely);
      lonely.connections.email.clear();
      const flagged = await runFlagCheck(lonely);

      expect(flagged.blockersFlagged).toBe(1);
      expect(lonely.connections.email.sent.map((email) => email.kind)).toEqual(['staff_flag']);
      expect(lonely.connections.email.sent[0]?.textBody).toContain('Flagged after the summary');
    } finally {
      await lonely.db.close();
    }
  });
});

describe('the edges of what the weekly summary counts (I7)', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ now: NOW });
    await insertStartingTopics(ctx);
    await insertStaff(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  async function summaryText(): Promise<string> {
    await runStaffWeeklySummary(ctx);
    return firstEmail(ctx).textBody;
  }

  it('says so in one plain line for every part when there is nothing to say', async () => {
    expect(await summaryText()).toBe(
      [
        'This is the weekly summary of the Founders Circle for Volta staff, as of 23 Nov 2026.',
        '',
        'Needs attention: open 30 days or more',
        'No blocker has been open 30 days or more.',
        '',
        'The last 7 days',
        'Nothing was posted, closed or taken down in the last 7 days, and no reply or call offer was sent.',
        '',
        'Where things stand',
        'There is no blocker in the Founders Circle now.',
        '',
        'New topics waiting',
        'No new topic is waiting.',
        'No subtopic is waiting in the pile.',
        '',
        `Open the staff dashboard: ${ctx.config.appBaseUrl}/staff/dashboard`,
      ].join('\n'),
    );
  });

  it('lists a blocker exactly when it has been open 30 days, and not one second before', async () => {
    await blockerPostedDaysAgo(ctx, 30, { headline: 'Open for 30 days exactly' });
    await blockerPostedDaysAgo(ctx, 30 - ONE_SECOND_IN_DAYS, { headline: 'One second short' });

    const body = await summaryText();

    expect(partOf(body, 'Needs attention: open 30 days or more')).toEqual([
      '- Open for 30 days exactly (Sales › First paying customer), open for 30 days',
    ]);
    expect(numberOnLine(body, 'Open 30 days or more')).toBe(1);
  });

  it('never lists a closed blocker as needing attention, however long it was open', async () => {
    const made = await blockerPostedDaysAgo(ctx, 60);
    await closeBlocker(ctx, made.founder, made.blockerId, { at: addDays(NOW, -1) });

    const body = await summaryText();

    expect(partOf(body, 'Needs attention: open 30 days or more')).toEqual([
      'No blocker has been open 30 days or more.',
    ]);
    expect(numberOnLine(body, 'Closed as Solved')).toBe(1);
  });

  it('lists the first 20 blockers, oldest first, and says how many more are on the dashboard', async () => {
    for (let index = 0; index < 22; index += 1) {
      await blockerPostedDaysAgo(ctx, 60 - index, { headline: `Old blocker ${index + 1}` });
    }

    const body = await summaryText();

    const part = partOf(body, 'Needs attention: open 30 days or more');
    expect(part).toHaveLength(21);
    expect(part[0]).toBe('- Old blocker 1 (Sales › First paying customer), open for 60 days');
    expect(part[19]).toBe('- Old blocker 20 (Sales › First paying customer), open for 41 days');
    expect(part[20]).toBe('2 more are on the dashboard.');
    expect(body).not.toContain('Old blocker 21 ');
    expect(numberOnLine(body, 'Open 30 days or more')).toBe(22);
  });

  it('counts the last 7 days from the run: after 7 days ago, up to now', async () => {
    await blockerPostedDaysAgo(ctx, 7, { headline: 'Posted 7 days ago to the second' });
    await blockerPostedDaysAgo(ctx, 7 - ONE_SECOND_IN_DAYS, { headline: 'One second inside' });
    await blockerPostedDaysAgo(ctx, 0, { headline: 'Posted this moment' });
    const closedInside = await blockerPostedDaysAgo(ctx, 20);
    await closeBlocker(ctx, closedInside.founder, closedInside.blockerId, {
      status: 'no_longer_priority',
      at: addDays(NOW, -6),
    });
    const closedBefore = await blockerPostedDaysAgo(ctx, 20);
    await closeBlocker(ctx, closedBefore.founder, closedBefore.blockerId, {
      at: addDays(NOW, -8),
    });

    const part = partOf(await summaryText(), 'The last 7 days');

    expect(part).toEqual([
      '- Blockers posted: 2',
      '- Closed as Solved: 0',
      "- Closed as Solved with a founder's help: 0",
      '- Closed as No longer a priority: 1',
      '- Blockers taken down: 0',
      '- Replies sent: 0',
      '- Call offers sent: 0',
    ]);
  });

  it('counts a blocker posted and taken down in the last 7 days as both, and one taken down by staff too', async () => {
    const staff = await insertStaff(ctx);
    const quick = await blockerPostedDaysAgo(ctx, 2);
    const old = await blockerPostedDaysAgo(ctx, 50);
    ctx.clock.set(addDays(NOW, -1));
    await takeDown(ctx, quick.founder, quick.blockerId);
    await takeDown(ctx, staff, old.blockerId);
    ctx.clock.set(NOW);

    const body = await summaryText();

    expect(partOf(body, 'The last 7 days').slice(0, 5)).toEqual([
      '- Blockers posted: 1',
      '- Closed as Solved: 0',
      "- Closed as Solved with a founder's help: 0",
      '- Closed as No longer a priority: 0',
      '- Blockers taken down: 2',
    ]);
    expect(partOf(body, 'Where things stand')).toEqual([
      'There is no blocker in the Founders Circle now.',
    ]);
  });

  it('lists every new topic waiting, oldest first, and counts the pile without naming a subtopic', async () => {
    ctx.clock.set(addDays(NOW, -3));
    await blockerPostedDaysAgo(ctx, 0, {
      newTopic: { broadName: 'Public sector', specificName: 'Tenders and public buyers' },
      headline: 'Public tender portal rejected our bid',
    });
    ctx.clock.set(addDays(NOW, -1));
    const name = 'Hospital procurement';
    await blockerPostedDaysAgo(ctx, 0, {
      newTopic: { broadName: name, specificName: name },
      headline: 'Tender closed before we heard of it',
    });
    await blockerPostedDaysAgo(ctx, 0, {
      newTopic: { broadName: 'Sales', specificName: 'Reseller margins' },
    });
    await blockerPostedDaysAgo(ctx, 0, {
      newTopic: { broadName: 'Talent and team', specificName: 'Contractor agreements' },
    });
    ctx.clock.set(NOW);

    const body = await summaryText();

    expect(partOf(body, 'New topics waiting')).toEqual([
      '- Public sector › Tenders and public buyers, from the blocker "Public tender portal rejected our bid"',
      '- Hospital procurement, from the blocker "Tender closed before we heard of it"',
      '2 new subtopics are in the pile on the dashboard.',
    ]);
    expect(body).not.toContain('Reseller margins');
    expect(body).not.toContain('Contractor agreements');
  });
});
