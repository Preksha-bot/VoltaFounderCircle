/**
 * The weekly digest job against a real (in-memory) database: who is written to, what the email
 * holds, the one row per founder per week, and what happens when a hand-over fails (F8; spec 01
 * E-1 to E-3; spec 07 A3, A4.4, A4.5, D2, D5; ASSUMPTIONS H3, H5, H6, H9, G10, I3).
 *
 * The features the job gathers its facts from are replaced by the stand-ins of
 * `./digest-fixtures` (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3). Everything that is
 * the digest's own runs for real: the rows of `network.digests_sent`, the pilot list read through
 * `network.person_has_network`, the email connection's recording stand-in, the signed links.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppContext } from '@/app-context/types';
import type { EmailMessage } from '@/connections/types';
import { runAs } from '@/db/actor';
import { runWeeklyDigest } from '@/features/digest';
import type * as DigestRepository from '@/features/digest/repository';
import { releaseDigestClaim } from '@/features/digest/repository';
import { addDays } from '@/lib/clock';
import type { LogFields, Logger } from '@/lib/logger';
import { z } from 'zod';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStartingTopics,
  postBlocker,
  sendReply,
  type TestPerson,
} from '../../support/factories';

import {
  addAsk,
  addDidYouTalkDue,
  addHelpReceived,
  addOwnBlocker,
  addSharedBlocker,
  ALL_SWITCHES_ON,
  fakeNetwork,
  pathOfLink,
  resetFakeNetwork,
  segmentsOfEmailLink,
} from './digest-fixtures';

vi.mock('@/features/matching', async () => (await import('./digest-fixtures')).matchingModule());
vi.mock('@/features/help', async () => (await import('./digest-fixtures')).helpModule());
vi.mock('@/features/blockers', async () => (await import('./digest-fixtures')).blockersModule());
vi.mock('@/features/board', async () => (await import('./digest-fixtures')).boardModule());
vi.mock('@/features/settings', async () => (await import('./digest-fixtures')).settingsModule());
// The digest's own SQL runs for real. Removing a claimed row is wrapped, so that one test can
// make it fail the way a database that cannot be reached would.
vi.mock('@/features/digest/repository', async (importOriginal) => {
  const original = await importOriginal<typeof DigestRepository>();
  return { ...original, releaseDigestClaim: vi.fn(original.releaseDigestClaim) };
});

const NOW = new Date(TEST_NOW);
const THIS_WEEK = '2026-W47';
const EARLIER_THIS_WEEK = new Date('2026-11-18T10:00:00.000Z');

interface DigestRow {
  week: string;
  sent_at: Date;
  contents: Record<string, unknown>;
}

interface LoggedLine {
  readonly level: 'info' | 'warn' | 'error';
  readonly event: string;
  readonly fields: LogFields;
}

function recordingLogger(lines: LoggedLine[]): Logger {
  const record =
    (level: LoggedLine['level']): Logger['info'] =>
    (event, fields = {}) =>
      void lines.push({ level, event, fields });
  return { info: record('info'), warn: record('warn'), error: record('error') };
}

/** An error with a class name of its own, so a log line's `errorKind` says which one it was. */
class SenderUnreachableError extends Error {
  override readonly name = 'SenderUnreachableError';
}

class DatabaseGoneError extends Error {
  override readonly name = 'DatabaseGoneError';
}

describe('the weekly digest job', () => {
  let ctx: TestContext;

  async function newFounder(): Promise<TestPerson> {
    return (await insertCompanyWithFounder(ctx)).founder;
  }

  function digestRowsOf(person: TestPerson): Promise<DigestRow[]> {
    return runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<DigestRow>(
        `select d.week, d.sent_at, d.contents from network.digests_sent d
         where d.person_id = $1 order by d.week`,
        [person.id],
      ),
    );
  }

  function emailsTo(person: TestPerson): EmailMessage[] {
    return ctx.connections.email.sent.filter((message) => message.toPersonId === person.id);
  }

  /** The one email a founder was sent, or a failed test. */
  function onlyEmailTo(person: TestPerson): EmailMessage {
    const [email, ...more] = emailsTo(person);
    if (email === undefined || more.length > 0) {
      throw new Error(`Expected one email to the founder, found ${emailsTo(person).length}.`);
    }
    return email;
  }

  /** A reply received this week on a blocker the founder posted: one line of part 1. */
  function giveAReply(asker: TestPerson, helper: TestPerson, headline?: string): string {
    const blockerId = addOwnBlocker(asker.id, { headline });
    addHelpReceived('reply', {
      blockerId,
      askerId: asker.id,
      helperId: helper.id,
      sentAt: EARLIER_THIS_WEEK,
    });
    return blockerId;
  }

  /** One fact in each of the four parts, all for the same founder. */
  function giveEveryPart(founder: TestPerson, other: TestPerson): void {
    giveAReply(founder, other);
    addAsk(founder.id, addSharedBlocker());
    fakeNetwork.help.thanks.push({
      kind: 'reply_helped',
      helperId: founder.id,
      blockerId: addSharedBlocker({ headline: 'Finding a first design partner' }),
      thankedAt: EARLIER_THIS_WEEK,
    });
    fakeNetwork.awaitingStatus.push({
      blockerId: addOwnBlocker(founder.id, { headline: 'Hiring a first engineer' }),
      founderId: founder.id,
      headline: 'Hiring a first engineer',
      postedAt: new Date('2026-10-06T14:00:00.000Z'),
    });
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  beforeEach(() => {
    resetFakeNetwork();
    ctx.clock.set(NOW);
    ctx.connections.email.clear();
    vi.mocked(releaseDigestClaim).mockClear();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('nothing to say', () => {
    it('sends nothing and writes no row in a week with no facts at all', async () => {
      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ foundersConsidered: 0, digestsSent: 0, nothingToSay: 0 });
      expect(ctx.connections.email.sent).toEqual([]);
    });

    it('sends nothing and writes no row to a founder whose only news cannot be told', async () => {
      const asker = await newFounder();
      const helper = await newFounder();
      // A reply on a blocker that has closed since: its conversations are no longer shown.
      const blockerId = addOwnBlocker(asker.id, { isOpen: false });
      addHelpReceived('reply', {
        blockerId,
        askerId: asker.id,
        helperId: helper.id,
        sentAt: EARLIER_THIS_WEEK,
      });

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ foundersConsidered: 1, nothingToSay: 1, digestsSent: 0 });
      expect(ctx.connections.email.sent).toEqual([]);
      expect(await digestRowsOf(asker)).toEqual([]);
    });
  });

  describe('one email, with everything that applies', () => {
    it('hands one email to the email connection, in text and in HTML, with every part', async () => {
      const founder = await newFounder();
      const other = await newFounder();
      giveEveryPart(founder, other);

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ foundersConsidered: 1, digestsSent: 1, failed: 0 });
      const email = onlyEmailTo(founder);
      expect(email).toMatchObject({
        kind: 'weekly_digest',
        toPersonId: founder.id,
        toName: founder.fullName,
        toAddress: founder.email,
        fromAddress: ctx.config.emailFrom,
        subject: 'Your week in the Founders Circle',
      });
      for (const line of [
        "A founder is stuck on something you've been through",
        'Enterprise buyer has gone quiet after a pilot',
        'Asked by: a founder (name not shared)',
        'Why you: you marked "B2B and enterprise sales" solved in March.',
        'On your blockers',
        '1 reply on "Pricing for a multi-site customer"',
        'Still waiting for a status: "Hiring a first engineer" (since Oct)',
        'On help you gave',
        'Your reply on "Finding a first design partner" helped. Thank you.',
      ]) {
        expect(email.textBody).toContain(line);
      }
      expect(email.htmlBody).toContain('<h1>Your week in the Founders Circle</h1>');
      expect(email.htmlBody).toContain('1 reply on &quot;Pricing for a multi-site customer&quot;');
    });

    it('ends every email with the stop link, the settings link, who sent it and the postal address', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());

      await runWeeklyDigest(ctx);

      const { textBody } = onlyEmailTo(founder);
      expect(pathOfLink(textBody, 'Stop these emails')).toMatch(/^\/email\/stop\/[^/]+$/);
      expect(pathOfLink(textBody, "Choose what's in this email")).toBe('/settings#founder-network');
      expect(textBody).toContain(ctx.config.emailFrom);
      expect(textBody.trimEnd().endsWith(ctx.config.postalAddress)).toBe(true);
    });

    it('carries the two one-click unsubscribe headers, pointing at the stop link of that founder', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());

      await runWeeklyDigest(ctx);

      const email = onlyEmailTo(founder);
      const stopPath = pathOfLink(email.textBody, 'Stop these emails');
      expect(email.headers).toEqual({
        'List-Unsubscribe': `<${ctx.config.appBaseUrl}${stopPath}/one-click>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      });
    });

    it('writes one row for the founder and the week, holding ids and counts only', async () => {
      const founder = await newFounder();
      const blockerId = giveAReply(founder, await newFounder());

      await runWeeklyDigest(ctx);

      const rows = await digestRowsOf(founder);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ week: THIS_WEEK, sent_at: NOW });
      expect(rows[0]?.contents).toMatchObject({
        helpReceived: { blockerIds: [blockerId], replyCount: 1, callOfferCount: 0 },
      });
      expect(JSON.stringify(rows[0]?.contents)).not.toContain('Pricing');
    });

    it('plans the asks of the week once, before it gathers, and reports their counts', async () => {
      fakeNetwork.asksRecorded = { blockersConsidered: 4, blockersAsked: 2, asksSent: 2 };

      const counts = await runWeeklyDigest(ctx);

      expect(fakeNetwork.calls.recordAsksForWeek).toBe(1);
      expect(fakeNetwork.calls.listAsksForDigestWeeks).toEqual([THIS_WEEK]);
      expect(counts).toMatchObject({ blockersConsidered: 4, blockersAsked: 2, asksSent: 2 });
    });

    it('asks for help facts no older than 35 days', async () => {
      await runWeeklyDigest(ctx);

      expect(fakeNetwork.calls.collectHelpDigestFactsSince).toEqual([addDays(NOW, -35)]);
    });
  });

  describe('the links', () => {
    it('links each item to the exact page it is about, with no query string', async () => {
      const founder = await newFounder();
      const other = await newFounder();
      const ownBlockerId = giveAReply(founder, other);
      const sharedBlockerId = addSharedBlocker();
      addAsk(founder.id, sharedBlockerId);

      await runWeeklyDigest(ctx);

      const { textBody } = onlyEmailTo(founder);
      expect(pathOfLink(textBody, 'I can help')).toBe(`/network/board/${sharedBlockerId}`);
      expect(pathOfLink(textBody, 'Read it')).toBe(`/network/blockers/${ownBlockerId}`);
      const links = textBody.match(/https?:\/\/\S+/g) ?? [];
      for (const link of links) {
        expect(link.startsWith(`${ctx.config.appBaseUrl}/`)).toBe(true);
        expect(link).not.toContain('?');
      }
    });

    it('signs "Not this time" for that helper and that ask, for 14 days from sending', async () => {
      const helper = await newFounder();
      const askId = addAsk(helper.id, addSharedBlocker());

      await runWeeklyDigest(ctx);

      const { action, token } = segmentsOfEmailLink(
        pathOfLink(onlyEmailTo(helper).textBody, 'Not this time'),
      );
      expect(action).toBe('not_this_time');
      const lastMoment = new Date(addDays(NOW, 14).getTime() - 1000);
      expect(ctx.linkSigner.verify(token, z.unknown(), lastMoment)).toEqual({
        ok: true,
        payload: { purpose: 'email_link', action: 'not_this_time', personId: helper.id, askId },
      });
      expect(ctx.linkSigner.verify(token, z.unknown(), addDays(NOW, 14))).toEqual({
        ok: false,
        reason: 'expired',
      });
    });

    it('signs "Stop these emails" for that founder, for 90 days', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());

      await runWeeklyDigest(ctx);

      const { action, token } = segmentsOfEmailLink(
        pathOfLink(onlyEmailTo(founder).textBody, 'Stop these emails'),
      );
      expect(action).toBe('stop');
      const lastMoment = new Date(addDays(NOW, 90).getTime() - 1000);
      expect(ctx.linkSigner.verify(token, z.unknown(), lastMoment)).toEqual({
        ok: true,
        payload: { purpose: 'email_link', action: 'stop', personId: founder.id },
      });
      expect(ctx.linkSigner.verify(token, z.unknown(), addDays(NOW, 90))).toMatchObject({
        ok: false,
      });
    });

    it('signs one "Did you and … talk?" link for each of the four answers', async () => {
      const asker = await newFounder();
      const helper = await newFounder();
      const offerId = addDidYouTalkDue({
        blockerId: addOwnBlocker(asker.id),
        askerId: asker.id,
        helperId: helper.id,
        helperFirstName: 'unused',
        bookingTappedAt: EARLIER_THIS_WEEK,
      });

      await runWeeklyDigest(ctx);

      const { textBody } = onlyEmailTo(asker);
      const [helperFirstName] = helper.fullName.split(' ');
      expect(textBody).toContain(`Did you and ${helperFirstName} talk?`);
      const answers = [
        ['Yes, it helped', 'yes_it_helped'],
        ['Yes', 'yes'],
        ['Not yet', 'not_yet'],
        ["It didn't happen", 'did_not_happen'],
      ] as const;
      for (const [label, answer] of answers) {
        const { action, token } = segmentsOfEmailLink(pathOfLink(textBody, label));
        expect(action).toBe('did_you_talk');
        expect(ctx.linkSigner.verify(token, z.unknown(), NOW)).toEqual({
          ok: true,
          payload: {
            purpose: 'email_link',
            action: 'did_you_talk',
            personId: asker.id,
            offerId,
            answer,
          },
        });
      }
    });
  });

  describe('one email a week', () => {
    it('sends nothing more in a second run in the same week', async () => {
      const founder = await newFounder();
      giveEveryPart(founder, await newFounder());

      const first = await runWeeklyDigest(ctx);
      const second = await runWeeklyDigest(ctx);

      expect(first).toMatchObject({ digestsSent: 1, alreadySent: 0 });
      expect(second).toMatchObject({ digestsSent: 0, alreadySent: 1, failed: 0 });
      expect(emailsTo(founder)).toHaveLength(1);
      expect(await digestRowsOf(founder)).toHaveLength(1);
    });

    it('takes the database refusing a second row as "already sent"', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      // Another run claims this founder's week between this run's reading and its own claim.
      fakeNetwork.whenPreferencesAreRead = async () => {
        await runAs(ctx.db, { kind: 'service' }, (sql) =>
          sql.query(
            `insert into network.digests_sent (person_id, week, contents, sent_at)
             values ($1, $2, '{}'::jsonb, $3)`,
            [founder.id, THIS_WEEK, NOW.toISOString()],
          ),
        );
      };

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 0, alreadySent: 1, failed: 0 });
      expect(emailsTo(founder)).toEqual([]);
      expect(await digestRowsOf(founder)).toHaveLength(1);
    });

    it('says the next week only what happened after the last email', async () => {
      const founder = await newFounder();
      const helper = await newFounder();
      const blockerId = giveAReply(founder, helper);
      await runWeeklyDigest(ctx);
      ctx.connections.email.clear();

      // A week on: the same reply is still among the facts, and a call offer has arrived since.
      ctx.clock.advance(7);
      addHelpReceived('call_offer', {
        blockerId,
        askerId: founder.id,
        helperId: helper.id,
        sentAt: addDays(NOW, 2),
      });
      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 1 });
      const { textBody } = onlyEmailTo(founder);
      expect(textBody).toContain('1 call offer on "Pricing for a multi-site customer"');
      expect(textBody).not.toContain('1 reply on');
      expect((await digestRowsOf(founder)).map((row) => row.week)).toEqual([THIS_WEEK, '2026-W48']);
    });

    it('sends nothing the next week when nothing new happened, and writes no row for it', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      await runWeeklyDigest(ctx);
      ctx.connections.email.clear();

      ctx.clock.advance(7);
      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 0, nothingToSay: 1 });
      expect(emailsTo(founder)).toEqual([]);
      expect(await digestRowsOf(founder)).toHaveLength(1);
    });
  });

  describe('the switches', () => {
    const parts = [
      ['replies', 'isRepliesPartOn', '1 reply on'],
      ['asks', 'isAsksPartOn', "A founder is stuck on something you've been through"],
      ['thank-yous', 'isThanksPartOn', 'On help you gave'],
      ['status', 'isStatusPartOn', 'Still waiting for a status'],
    ] as const;

    it.each(parts)('leaves the %s part out when its switch is off', async (_part, name, line) => {
      const founder = await newFounder();
      giveEveryPart(founder, await newFounder());
      fakeNetwork.switches.set(founder.id, { ...ALL_SWITCHES_ON, [name]: false });

      await runWeeklyDigest(ctx);

      const { textBody } = onlyEmailTo(founder);
      expect(textBody).not.toContain(line);
      for (const [, , otherLine] of parts.filter(([, otherName]) => otherName !== name)) {
        expect(textBody).toContain(otherLine);
      }
    });

    it('sends nothing, and writes no row, when every part that had something is switched off', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      fakeNetwork.switches.set(founder.id, { ...ALL_SWITCHES_ON, isRepliesPartOn: false });

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 0, nothingToSay: 1 });
      expect(emailsTo(founder)).toEqual([]);
      expect(await digestRowsOf(founder)).toEqual([]);
    });

    it('sends nothing, and writes no row, when the whole email is switched off', async () => {
      const founder = await newFounder();
      giveEveryPart(founder, await newFounder());
      fakeNetwork.switches.set(founder.id, { ...ALL_SWITCHES_ON, isDigestOn: false });

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 0, switchedOff: 1 });
      expect(emailsTo(founder)).toEqual([]);
      expect(await digestRowsOf(founder)).toEqual([]);
    });

    it('reads the switches in each run, so a change applies to the very next one', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      fakeNetwork.switches.set(founder.id, { ...ALL_SWITCHES_ON, isDigestOn: false });
      await runWeeklyDigest(ctx);

      fakeNetwork.switches.set(founder.id, ALL_SWITCHES_ON);
      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 1 });
      expect(emailsTo(founder)).toHaveLength(1);
      expect(fakeNetwork.calls.preferencesAskedFor).toEqual([[founder.id], [founder.id]]);
    });
  });

  describe('who is left out', () => {
    it('does nothing at all while the off switch is set', async () => {
      const offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
      const founder = await newFounder();
      giveEveryPart(founder, await newFounder());

      const counts = await runWeeklyDigest(offCtx);

      expect(Object.values(counts).every((count) => count === 0)).toBe(true);
      expect(fakeNetwork.calls.recordAsksForWeek).toBe(0);
      expect(offCtx.connections.email.sent).toEqual([]);
      expect(await digestRowsOf(founder)).toEqual([]);
    });

    it('sends nothing to a founder who is not on the pilot list', async () => {
      const company = await insertCompany(ctx);
      const founder = await insertFounder(ctx, company, { onPilotList: false });
      giveEveryPart(founder, await newFounder());

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 0, switchedOff: 1 });
      expect(emailsTo(founder)).toEqual([]);
      expect(await digestRowsOf(founder)).toEqual([]);
    });

    it('never writes to a co-founder about a blocker their co-founder posted', async () => {
      const company = await insertCompany(ctx);
      const poster = await insertFounder(ctx, company);
      const coFounder = await insertFounder(ctx, company);
      giveAReply(poster, await newFounder());

      await runWeeklyDigest(ctx);

      expect(emailsTo(poster)).toHaveLength(1);
      expect(emailsTo(coFounder)).toEqual([]);
    });
  });

  describe('a hand-over that fails', () => {
    /** The test context with another email sender in place of the recording one. */
    function withEmail(email: AppContext['connections']['email']): AppContext {
      return { ...ctx, connections: { ...ctx.connections, email } };
    }

    it('removes the claimed row when the sender refuses, so the next run sends', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      ctx.connections.email.failNext('mailbox_full');

      const failed = await runWeeklyDigest(ctx);

      expect(failed).toMatchObject({ digestsSent: 0, failed: 1 });
      expect(await digestRowsOf(founder)).toEqual([]);

      const retried = await runWeeklyDigest(ctx);

      expect(retried).toMatchObject({ digestsSent: 1, failed: 0, alreadySent: 0 });
      expect(emailsTo(founder)).toHaveLength(1);
      expect(await digestRowsOf(founder)).toHaveLength(1);
    });

    it('removes the claimed row when the sender cannot be reached, and still writes to the others', async () => {
      const unlucky = await newFounder();
      const lucky = await newFounder();
      const helper = await newFounder();
      giveAReply(unlucky, helper);
      giveAReply(lucky, helper);
      const recording = ctx.connections.email;
      const flaky = withEmail({
        findRecipient: (personId) => recording.findRecipient(personId),
        send: (message) =>
          message.toPersonId === unlucky.id
            ? Promise.reject(new Error('The sender cannot be reached.'))
            : recording.send(message),
      });

      const counts = await runWeeklyDigest(flaky);

      expect(counts).toMatchObject({ foundersConsidered: 2, digestsSent: 1, failed: 1 });
      expect(emailsTo(lucky)).toHaveLength(1);
      expect(await digestRowsOf(unlucky)).toEqual([]);
      expect(await digestRowsOf(lucky)).toHaveLength(1);
    });

    it('counts a founder the sender knows no address for as failed, and keeps no row', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      const recording = ctx.connections.email;
      const addressless = withEmail({
        findRecipient: () => Promise.resolve(null),
        send: (message) => recording.send(message),
      });

      const counts = await runWeeklyDigest(addressless);

      expect(counts).toMatchObject({ digestsSent: 0, failed: 1 });
      expect(ctx.connections.email.sent).toEqual([]);
      expect(await digestRowsOf(founder)).toEqual([]);
    });

    it('looks the address up before it claims the week, so a founder with no address costs no row written and removed', async () => {
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      const rowsWhenTheAddressWasAsked: DigestRow[][] = [];
      const addressless = withEmail({
        findRecipient: async () => {
          rowsWhenTheAddressWasAsked.push(await digestRowsOf(founder));
          return null;
        },
        send: (message) => ctx.connections.email.send(message),
      });

      await runWeeklyDigest(addressless);

      expect(rowsWhenTheAddressWasAsked).toEqual([[]]);
      expect(vi.mocked(releaseDigestClaim)).not.toHaveBeenCalled();
      expect(await digestRowsOf(founder)).toEqual([]);
    });

    it('removes the claimed row once, whether the sender refused or could not be reached', async () => {
      const refusedFounder = await newFounder();
      const unreachedFounder = await newFounder();
      const helper = await newFounder();
      giveAReply(refusedFounder, helper);
      giveAReply(unreachedFounder, helper);
      const failing = withEmail({
        findRecipient: (personId) => ctx.connections.email.findRecipient(personId),
        send: (message) =>
          message.toPersonId === refusedFounder.id
            ? Promise.resolve({ status: 'failed', reason: 'mailbox_full' })
            : Promise.reject(new SenderUnreachableError('The sender cannot be reached.')),
      });

      const counts = await runWeeklyDigest(failing);

      expect(counts).toMatchObject({ digestsSent: 0, failed: 2 });
      expect(vi.mocked(releaseDigestClaim)).toHaveBeenCalledTimes(2);
      expect(await digestRowsOf(refusedFounder)).toEqual([]);
      expect(await digestRowsOf(unreachedFounder)).toEqual([]);
    });

    it('counts the founder as failed and logs it when the claimed row cannot be removed after a refusal', async () => {
      const lines: LoggedLine[] = [];
      const loud: TestContext = { ...ctx, logger: recordingLogger(lines) };
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      ctx.connections.email.failNext('mailbox_full');
      vi.mocked(releaseDigestClaim).mockRejectedValueOnce(
        new DatabaseGoneError(`could not delete the row of ${founder.email}`),
      );

      const counts = await runWeeklyDigest(loud);

      expect(counts).toMatchObject({ digestsSent: 0, failed: 1 });
      expect(lines.filter((line) => line.event === 'digest.claim_not_released')).toEqual([
        {
          level: 'error',
          event: 'digest.claim_not_released',
          fields: { personId: founder.id, errorKind: 'DatabaseGoneError' },
        },
      ]);
      expect(JSON.stringify(lines)).not.toContain(founder.email);
    });

    it('reports the failure of the sender, not of the clean-up, when the claimed row cannot be removed either', async () => {
      const lines: LoggedLine[] = [];
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      const unreachable: AppContext = {
        ...withEmail({
          findRecipient: (personId) => ctx.connections.email.findRecipient(personId),
          send: () => Promise.reject(new SenderUnreachableError('The sender cannot be reached.')),
        }),
        logger: recordingLogger(lines),
      };
      vi.mocked(releaseDigestClaim).mockRejectedValueOnce(new DatabaseGoneError('gone'));

      const counts = await runWeeklyDigest(unreachable);

      expect(counts).toMatchObject({ digestsSent: 0, failed: 1 });
      expect(lines.find((line) => line.event === 'digest.recipient_failed')).toMatchObject({
        level: 'error',
        fields: { personId: founder.id, errorKind: 'SenderUnreachableError' },
      });
      expect(lines.find((line) => line.event === 'digest.claim_not_released')).toMatchObject({
        fields: { personId: founder.id, errorKind: 'DatabaseGoneError' },
      });
    });
  });

  describe('the end of a run in which a hand-over failed', () => {
    it('logs one warning with the week and the counts', async () => {
      const lines: LoggedLine[] = [];
      const loud: TestContext = { ...ctx, logger: recordingLogger(lines) };
      const unlucky = await newFounder();
      const lucky = await newFounder();
      const helper = await newFounder();
      giveAReply(unlucky, helper);
      giveAReply(lucky, helper);
      ctx.connections.email.failNext('mailbox_full');

      const counts = await runWeeklyDigest(loud);

      expect(counts).toMatchObject({ foundersConsidered: 2, digestsSent: 1, failed: 1 });
      expect(lines.filter((line) => line.event === 'digest.run_finished')).toEqual([
        { level: 'warn', event: 'digest.run_finished', fields: { week: THIS_WEEK, ...counts } },
      ]);
    });

    it('logs no such warning for a run in which nothing failed', async () => {
      const lines: LoggedLine[] = [];
      const loud: TestContext = { ...ctx, logger: recordingLogger(lines) };
      giveAReply(await newFounder(), await newFounder());

      const counts = await runWeeklyDigest(loud);

      expect(counts).toMatchObject({ digestsSent: 1, failed: 0 });
      expect(lines.filter((line) => line.event === 'digest.run_finished')).toEqual([]);
    });
  });

  describe('"Did you and … talk?"', () => {
    async function giveADueQuestion(): Promise<{ asker: TestPerson; offerId: string }> {
      const asker = await newFounder();
      const helper = await newFounder();
      const offerId = addDidYouTalkDue({
        blockerId: addOwnBlocker(asker.id),
        askerId: asker.id,
        helperId: helper.id,
        helperFirstName: 'unused',
        bookingTappedAt: EARLIER_THIS_WEEK,
      });
      return { asker, offerId };
    }

    it('counts the question as asked once the email that carried it was handed over', async () => {
      const { offerId } = await giveADueQuestion();

      await runWeeklyDigest(ctx);

      expect(fakeNetwork.calls.recordDidYouTalkAsked).toEqual([[offerId]]);
    });

    it('does not count the question as asked when the hand-over failed', async () => {
      await giveADueQuestion();
      ctx.connections.email.failNext();

      await runWeeklyDigest(ctx);

      expect(fakeNetwork.calls.recordDidYouTalkAsked).toEqual([]);
    });

    it('still counts the email as sent when counting the question fails afterwards', async () => {
      const { asker } = await giveADueQuestion();
      fakeNetwork.recordDidYouTalkAskedFailure = new Error('The count could not be saved.');

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 1, failed: 0 });
      expect(await digestRowsOf(asker)).toHaveLength(1);
    });

    it('leaves the question out when the replies part is switched off, and counts nothing', async () => {
      const { asker } = await giveADueQuestion();
      fakeNetwork.switches.set(asker.id, { ...ALL_SWITCHES_ON, isRepliesPartOn: false });

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 0, nothingToSay: 1 });
      expect(fakeNetwork.calls.recordDidYouTalkAsked).toEqual([]);
    });
  });

  describe('what an email never holds', () => {
    const ORIGINAL_TEXT =
      'Northwind Grocers has sat on our bid since June. Dana there went silent.';
    const REPLY_TEXT = 'We sent their procurement lead a one-page summary and it moved in a week.';

    it("never holds a reply's words, a blocker's original text or the name of a founder who shared without one", async () => {
      const { company: askerCompany, founder: asker } = await insertCompanyWithFounder(ctx);
      const helper = await newFounder();
      const secondHelper = await newFounder();
      // The real rows, as the app would have saved them: shared without a name, with a reply.
      const { blockerId } = await postBlocker(ctx, asker, {
        sharingChoice: 'without_name',
        originalText: ORIGINAL_TEXT,
        headline: 'Enterprise buyer has gone quiet',
      });
      await sendReply(ctx, helper, blockerId, REPLY_TEXT);
      // What the other features report about them: part 1 for the asker; parts 2 and 3 for the
      // helpers, who are told about the blocker as its shared row shows it.
      addOwnBlocker(asker.id, { blockerId, headline: 'Enterprise buyer has gone quiet' });
      addHelpReceived('reply', {
        blockerId,
        askerId: asker.id,
        helperId: helper.id,
        sentAt: EARLIER_THIS_WEEK,
      });
      addSharedBlocker({ blockerId, headline: 'Enterprise buyer has gone quiet' });
      addAsk(secondHelper.id, blockerId);
      fakeNetwork.help.thanks.push({
        kind: 'reply_helped',
        helperId: helper.id,
        blockerId,
        thankedAt: EARLIER_THIS_WEEK,
      });
      fakeNetwork.help.askersRevealed.push({
        helperId: helper.id,
        blockerId,
        askerId: asker.id,
        revealedAt: EARLIER_THIS_WEEK,
      });

      const counts = await runWeeklyDigest(ctx);

      expect(counts).toMatchObject({ digestsSent: 3 });
      const everyEmail = ctx.connections.email.sent;
      for (const email of everyEmail) {
        const written = [
          email.subject,
          email.textBody,
          email.htmlBody,
          ...Object.values(email.headers),
        ].join('\n');
        expect(written).not.toContain(REPLY_TEXT);
        expect(written).not.toContain('one-page summary');
        expect(written).not.toContain(ORIGINAL_TEXT);
        expect(written).not.toContain('Northwind');
      }
      const [askerFirstName = ''] = asker.fullName.split(' ');
      for (const email of [onlyEmailTo(helper), onlyEmailTo(secondHelper)]) {
        const written = [email.subject, email.textBody, email.htmlBody].join('\n');
        expect(written).not.toContain(asker.fullName);
        expect(written).not.toContain(askerFirstName);
        expect(written).not.toContain(askerCompany.name);
        expect(written).not.toContain(asker.email);
        expect(written).not.toContain(asker.id);
      }
      expect(onlyEmailTo(secondHelper).textBody).toContain('Asked by: a founder (name not shared)');
      expect(onlyEmailTo(helper).textBody).toContain(
        'The founder you helped on "Enterprise buyer has gone quiet" wants to talk.',
      );
    });

    it('logs ids, counts and reason tokens only: never a name, an address, a headline or a link', async () => {
      const lines: LoggedLine[] = [];
      const loud: TestContext = { ...ctx, logger: recordingLogger(lines) };
      const founder = await newFounder();
      giveAReply(founder, await newFounder(), 'A headline that must stay out of the log');
      ctx.connections.email.failNext('mailbox_full');

      await runWeeklyDigest(loud);

      expect(lines.length).toBeGreaterThan(0);
      const written = JSON.stringify(lines);
      expect(written).toContain(founder.id);
      for (const forbidden of [founder.fullName, founder.email, 'A headline', '/email/', 'v1.']) {
        expect(written).not.toContain(forbidden);
      }
    });

    it('logs a refusal by the sender as the closed-set result, never as the sender’s own words, which may quote the address', async () => {
      const lines: LoggedLine[] = [];
      const loud: TestContext = { ...ctx, logger: recordingLogger(lines) };
      const founder = await newFounder();
      giveAReply(founder, await newFounder());
      ctx.connections.email.failNext(
        `550 5.1.1 <${founder.email}>: mailbox of ${founder.fullName} is full`,
      );

      await runWeeklyDigest(loud);

      expect(lines.filter((line) => line.event === 'digest.hand_over_refused')).toEqual([
        {
          level: 'warn',
          event: 'digest.hand_over_refused',
          fields: { personId: founder.id, status: 'failed' },
        },
      ]);
      const written = JSON.stringify(lines);
      for (const forbidden of [founder.email, founder.fullName, '550', 'mailbox']) {
        expect(written).not.toContain(forbidden);
      }
    });
  });
});
