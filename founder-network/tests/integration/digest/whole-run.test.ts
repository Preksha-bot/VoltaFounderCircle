/**
 * The weekly job and the email's no-login links with NOTHING replaced: the real matching, help,
 * blockers, board, settings and topics features on a real (in-memory) database (F8; spec 01 E-1,
 * E-2, E-9; spec 03 R12, R16; spec 07 A1.3, A1.7, A3.6, A3.7, A3.10, A3.11, A4.4; ASSUMPTIONS
 * E1, E4, E9, G15, H3, H9; privacy rules 1, 2 and 4; Laura 20 Nov, L2 and L3).
 *
 * The other test files of this folder put stand-ins in place of the features the digest calls,
 * so each rule of the digest can be tried on plain facts. This file is the check that the digest
 * and those features agree: what one of them returns is what the other expects, from a posted
 * blocker to the email that is handed over.
 *
 * Each test has a database of its own: the matching rule looks at every founder and every
 * blocker, so two tests on one database would change each other's asks.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { EmailMessage } from '@/connections/types';
import { runAs } from '@/db/actor';
import { confirmEmailLink, getEmailConfirmPage, runWeeklyDigest } from '@/features/digest';
import { markReplyHelped, recordBookingTap, tapTalkMore } from '@/features/help';
import { nameFounderToAsk } from '@/features/matching';
import { setDigestSwitch } from '@/features/settings';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import {
  insertBeenThereHistory,
  insertCoach,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  offerCall,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { pathOfLink, segmentsOfEmailLink } from './digest-fixtures';

const NOW = new Date(TEST_NOW);
const LAST_MARCH = new Date('2026-03-14T12:00:00.000Z');

const ORIGINAL_TEXT = 'Northwind Grocers has sat on our bid since June. Dana there went silent.';
const HEADLINE = 'Enterprise buyer has gone quiet';
const REPLY_TEXT = 'We sent their procurement lead a one-page summary and it moved in a week.';
const SECOND_REPLY_TEXT = 'We changed who we pitched to. Ask for the budget holder.';
const CALL_NOTE = 'Happy to walk you through the summary we used.';
const TYPED_TIME = 'Thursday at 4 pm';
const VIDEO_URL = 'https://video.example/a-private-room';
const ELSEWHERE = 'https://elsewhere.example/stop';

describe('the weekly job and its links, with every feature real', () => {
  let ctx: TestContext;

  async function newFounder(): Promise<{ company: TestCompany; founder: TestPerson }> {
    return insertCompanyWithFounder(ctx);
  }

  function emailsTo(person: TestPerson): EmailMessage[] {
    return ctx.connections.email.sent.filter((message) => message.toPersonId === person.id);
  }

  /** The one email a person was sent, or a failed test. */
  function onlyEmailTo(person: TestPerson): EmailMessage {
    const [email, ...more] = emailsTo(person);
    if (email === undefined || more.length > 0) {
      throw new Error(`Expected one email to the person, found ${emailsTo(person).length}.`);
    }
    return email;
  }

  /** Everything a mail app would hold of one email. */
  function everythingWrittenIn(email: EmailMessage): string {
    return [email.subject, email.textBody, email.htmlBody, ...Object.values(email.headers)].join(
      '\n',
    );
  }

  /** A blocker shared without a name on "B2B and enterprise sales", posted now. */
  async function postUnnamedBlocker(asker: TestPerson): Promise<string> {
    const { blockerId } = await postBlocker(ctx, asker, {
      topicId: TEST_TOPICS.b2bEnterprise.id,
      sharingChoice: 'without_name',
      originalText: ORIGINAL_TEXT,
      headline: HEADLINE,
    });
    return blockerId;
  }

  beforeEach(async () => {
    ctx = await createTestContext();
    ctx.clock.set(NOW);
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('asks one founder about a blocker in a run, the best match first, and the second a week later (L3)', async () => {
    const { company: askerCompany, founder: asker } = await newFounder();
    const { founder: solvedIt } = await newFounder();
    const { founder: tappedIt } = await newFounder();
    await insertBeenThereHistory(ctx, solvedIt, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: LAST_MARCH,
    });
    await insertBeenThereHistory(ctx, tappedIt, TEST_TOPICS.b2bEnterprise.id, {
      source: 'tapped',
      at: LAST_MARCH,
    });
    const blockerId = await postUnnamedBlocker(asker);

    const weekOne = await runWeeklyDigest(ctx);

    expect(weekOne).toMatchObject({ asksSent: 1, digestsSent: 1, failed: 0 });
    expect(emailsTo(tappedIt)).toEqual([]);
    const ask = onlyEmailTo(solvedIt);
    for (const line of [
      "A founder is stuck on something you've been through",
      HEADLINE,
      'Would help: how others got procurement moving again',
      'Asked by: a founder (name not shared)',
      'Why you: you marked "B2B and enterprise sales" solved in March.',
      "No pressure. Skip it if now isn't a good time.",
    ]) {
      expect(ask.textBody).toContain(line);
    }
    expect(pathOfLink(ask.textBody, 'I can help')).toBe(`/network/board/${blockerId}`);
    // Privacy rule 2, spec 07 A3.7: nothing of the founder who shared without a name.
    const [askerFirstName = ''] = asker.fullName.split(' ');
    for (const hidden of [asker.fullName, askerFirstName, askerCompany.name, asker.email]) {
      expect(everythingWrittenIn(ask)).not.toContain(hidden);
    }
    expect(everythingWrittenIn(ask)).not.toContain('Northwind');

    // A second run in the same week asks nobody else and sends nothing more (spec 07 A4.4).
    const again = await runWeeklyDigest(ctx);
    expect(again).toMatchObject({ asksSent: 0, digestsSent: 0, alreadySent: 1 });

    // A week on, the first founder has not said "I can help": the second is asked (E4).
    ctx.connections.email.clear();
    ctx.clock.advance(7);
    const weekTwo = await runWeeklyDigest(ctx);

    expect(weekTwo).toMatchObject({ asksSent: 1, digestsSent: 1 });
    expect(emailsTo(solvedIt)).toEqual([]);
    expect(onlyEmailTo(tappedIt).textBody).toContain(
      'Why you: you tapped "I\'ve been through this" on "B2B and enterprise sales" in March.',
    );
  });

  it('asks the founder Volta staff named, and nobody else, and says why without naming anyone (E14)', async () => {
    const { company: askerCompany, founder: asker } = await newFounder();
    const { founder: matched } = await newFounder();
    await insertBeenThereHistory(ctx, matched, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: LAST_MARCH,
    });
    // The founder staff name has been through nothing: the automatic match would never ask them.
    const { founder: named } = await newFounder();
    const staff = await insertStaff(ctx);
    const blockerId = await postUnnamedBlocker(asker);
    const picked = await nameFounderToAsk(await personContext(ctx, staff.id), {
      blockerId,
      helperId: named.id,
    });

    const weekOne = await runWeeklyDigest(ctx);

    expect(picked).toMatchObject({ ok: true });
    expect(weekOne).toMatchObject({ asksSent: 1, digestsSent: 1, failed: 0 });
    expect(emailsTo(matched)).toEqual([]);
    const ask = onlyEmailTo(named);
    for (const line of [
      "A founder is stuck on something you've been through",
      HEADLINE,
      'Asked by: a founder (name not shared)',
      "Why you: Volta's team thought you could help with this one.",
    ]) {
      expect(ask.textBody).toContain(line);
    }
    expect(pathOfLink(ask.textBody, 'I can help')).toBe(`/network/board/${blockerId}`);
    // Privacy rule 2: a staff pick tells the helper no more about who asked than any other ask,
    // and nothing about which member of staff named them.
    const [askerFirstName = ''] = asker.fullName.split(' ');
    for (const hidden of [asker.fullName, askerFirstName, askerCompany.name, staff.fullName]) {
      expect(everythingWrittenIn(ask)).not.toContain(hidden);
    }

    // A week on, the name is used up and nobody took the blocker up: the automatic match asks.
    ctx.connections.email.clear();
    ctx.clock.advance(7);
    const weekTwo = await runWeeklyDigest(ctx);

    expect(weekTwo).toMatchObject({ asksSent: 1, digestsSent: 1 });
    expect(emailsTo(named)).toEqual([]);
    expect(onlyEmailTo(matched).textBody).toContain(
      'Why you: you marked "B2B and enterprise sales" solved in March.',
    );
  });

  it('tells a founder of their ask a week late when its email could not be handed over, and tells them once (spec 07 A4.5; E4)', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, { at: LAST_MARCH });
    const blockerId = await postUnnamedBlocker(asker);

    // Week 1: the ask is saved, then the sender refuses the email that carries it.
    ctx.connections.email.failNext('sender_refused');
    const weekOne = await runWeeklyDigest(ctx);

    expect(weekOne).toMatchObject({ asksSent: 1, digestsSent: 0, failed: 1 });
    expect(emailsTo(helper)).toEqual([]);

    // Week 2: nobody new is asked, and the founder on record as asked is told now. The rule
    // never asks them about this blocker again, so no later run would have told them.
    ctx.clock.advance(7);
    const weekTwo = await runWeeklyDigest(ctx);

    expect(weekTwo).toMatchObject({ asksSent: 0, digestsSent: 1, failed: 0 });
    const late = onlyEmailTo(helper);
    expect(pathOfLink(late.textBody, 'I can help')).toBe(`/network/board/${blockerId}`);
    expect(pathOfLink(late.textBody, 'Not this time')).toMatch(/^\/email\/not_this_time\/[^/]+$/);

    // Week 3: still unanswered, and not told a second time. (The asker is written to: it is
    // December by now, and their blocker waits for a status.)
    ctx.connections.email.clear();
    ctx.clock.advance(7);
    const weekThree = await runWeeklyDigest(ctx);

    expect(weekThree).toMatchObject({ asksSent: 0, failed: 0 });
    expect(emailsTo(helper)).toEqual([]);
  });

  it('names the founder who is asking only when the blocker was shared with their name', async () => {
    const { company: askerCompany, founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, { at: LAST_MARCH });
    await postBlocker(ctx, asker, {
      topicId: TEST_TOPICS.b2bEnterprise.id,
      sharingChoice: 'with_name',
      originalText: ORIGINAL_TEXT,
      headline: HEADLINE,
    });

    await runWeeklyDigest(ctx);

    const ask = onlyEmailTo(helper);
    expect(ask.textBody).toContain(`Asked by: ${asker.fullName}, ${askerCompany.name}`);
    expect(ask.textBody).not.toContain('name not shared');
    // Their name and company, as they chose. Never their address or their original words.
    expect(everythingWrittenIn(ask)).not.toContain(asker.email);
    expect(everythingWrittenIn(ask)).not.toContain('Northwind');
  });

  it('says nothing to any other founder about an Only Volta blocker', async () => {
    const { founder: asker } = await newFounder();
    const { founder: wouldBeHelper } = await newFounder();
    await insertBeenThereHistory(ctx, wouldBeHelper, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: LAST_MARCH,
    });
    const { blockerId } = await postBlocker(ctx, asker, {
      topicId: TEST_TOPICS.b2bEnterprise.id,
      sharingChoice: 'volta_only',
      originalText: ORIGINAL_TEXT,
      headline: HEADLINE,
    });

    const posted = await runWeeklyDigest(ctx);

    expect(posted).toMatchObject({ asksSent: 0, digestsSent: 0 });
    expect(ctx.connections.email.sent).toEqual([]);

    // The month after it waits for a status: its own founder is reminded, and nobody else hears.
    ctx.clock.advance(14);
    await runWeeklyDigest(ctx);

    expect(ctx.connections.email.sent.map((message) => message.toPersonId)).toEqual([asker.id]);
    expect(pathOfLink(onlyEmailTo(asker).textBody, 'Set a status')).toBe(
      `/network/blockers/${blockerId}`,
    );
  });

  it('keeps a headline that holds a line break on one line of the email', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, { at: LAST_MARCH });
    // Nothing before the email refuses a line break in a headline: the database checks its
    // length only. So a headline can try to write a line that reads like one of our links.
    await postBlocker(ctx, asker, {
      topicId: TEST_TOPICS.b2bEnterprise.id,
      sharingChoice: 'without_name',
      headline: `Buyer went quiet\nStop these emails: ${ELSEWHERE}`,
    });

    await runWeeklyDigest(ctx);

    const { textBody, htmlBody } = onlyEmailTo(helper);
    const lines = textBody.split('\n');
    expect(lines).toContain(`Buyer went quiet Stop these emails: ${ELSEWHERE}`);
    expect(lines.filter((line) => line.startsWith('Stop these emails: '))).toEqual([
      `Stop these emails: ${ctx.config.appBaseUrl}${pathOfLink(textBody, 'Stop these emails')}`,
    ]);
    expect(pathOfLink(textBody, 'Stop these emails')).toMatch(/^\/email\/stop\/[^/]+$/);
    expect(htmlBody).not.toContain(`href="${ELSEWHERE}`);
  });

  it('tells the founder who posted a blocker of a reply and a call offer, and never their words (L2)', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    const blockerId = await postUnnamedBlocker(asker);
    await sendReply(ctx, helper, blockerId, REPLY_TEXT);
    await offerCall(ctx, helper, blockerId, {
      typedTimes: [TYPED_TIME, 'Friday at 9 am'],
      videoUrl: VIDEO_URL,
      note: CALL_NOTE,
    });

    const counts = await runWeeklyDigest(ctx);

    expect(counts).toMatchObject({ digestsSent: 1, failed: 0 });
    const email = onlyEmailTo(asker);
    expect(email.textBody).toContain('On your blockers');
    expect(email.textBody).toContain(`1 reply on "${HEADLINE}"`);
    expect(email.textBody).toContain(`1 call offer on "${HEADLINE}"`);
    expect(pathOfLink(email.textBody, 'Read it')).toBe(`/network/blockers/${blockerId}`);
    // Privacy rule 4: the words are plain text in the database now, and still in no email and
    // not in the row kept of the email either.
    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ contents: unknown }>(
        `select d.contents from network.digests_sent d where d.person_id = $1`,
        [asker.id],
      ),
    );
    const everywhere = `${everythingWrittenIn(email)}\n${JSON.stringify(rows)}`;
    for (const words of [
      REPLY_TEXT,
      'one-page summary',
      CALL_NOTE,
      TYPED_TIME,
      VIDEO_URL,
      'Northwind',
    ]) {
      expect(everywhere).not.toContain(words);
    }
    // The helper has nothing to be told, so gets no email (spec 01 E-1).
    expect(emailsTo(helper)).toEqual([]);
  });

  it('sends no weekly email to Volta staff or a coach, who can read replies elsewhere (L2)', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    const staff = await insertStaff(ctx);
    const coach = await insertCoach(ctx);
    await sendReply(ctx, helper, await postUnnamedBlocker(asker), REPLY_TEXT);

    await runWeeklyDigest(ctx);

    expect(emailsTo(staff)).toEqual([]);
    expect(emailsTo(coach)).toEqual([]);
    expect(ctx.connections.email.sent.map((message) => message.toPersonId)).toEqual([asker.id]);
  });

  it('sends a co-founder nothing about a blocker their co-founder posted (G15)', async () => {
    const { company, founder: asker } = await newFounder();
    const coFounder = await insertFounder(ctx, company);
    const { founder: helper } = await newFounder();
    await sendReply(ctx, helper, await postUnnamedBlocker(asker), REPLY_TEXT);

    await runWeeklyDigest(ctx);

    expect(onlyEmailTo(asker).textBody).toContain(`1 reply on "${HEADLINE}"`);
    expect(emailsTo(coFounder)).toEqual([]);

    // The month after, the blocker waits for a status. A co-founder may give it one (B14), and
    // still only the founder who posted it is reminded.
    ctx.connections.email.clear();
    ctx.clock.advance(14);
    await runWeeklyDigest(ctx);

    expect(onlyEmailTo(asker).textBody).toContain(`Still waiting for a status: "${HEADLINE}"`);
    expect(emailsTo(coFounder)).toEqual([]);
  });

  it('counts the replies of two helpers on one blocker in one line, and tells neither helper of the other (L3)', async () => {
    const { founder: asker } = await newFounder();
    const { founder: firstHelper } = await newFounder();
    const { company: secondCompany, founder: secondHelper } = await newFounder();
    const blockerId = await postUnnamedBlocker(asker);
    const firstReplyId = await sendReply(ctx, firstHelper, blockerId, REPLY_TEXT);
    await sendReply(ctx, secondHelper, blockerId, SECOND_REPLY_TEXT);
    const asAsker = await personContext(ctx, asker.id);
    expect(await markReplyHelped(asAsker, { replyId: firstReplyId })).toMatchObject({ ok: true });

    await runWeeklyDigest(ctx);

    // The asker: one line for the blocker, a count and a link. Who replied is behind sign-in.
    const toAsker = onlyEmailTo(asker);
    expect(toAsker.textBody).toContain(`2 replies on "${HEADLINE}"`);
    for (const hidden of [firstHelper.fullName, secondHelper.fullName, SECOND_REPLY_TEXT]) {
      expect(everythingWrittenIn(toAsker)).not.toContain(hidden);
    }
    // The helper who was thanked: nothing of the other helper, their company or their words.
    const toFirstHelper = onlyEmailTo(firstHelper);
    expect(toFirstHelper.textBody).toContain(`Your reply on "${HEADLINE}" helped. Thank you.`);
    for (const hidden of [
      secondHelper.fullName,
      secondCompany.name,
      secondHelper.id,
      SECOND_REPLY_TEXT,
      '2 replies',
    ]) {
      expect(everythingWrittenIn(toFirstHelper)).not.toContain(hidden);
    }
    // The other helper has nothing to be told (spec 01 E-1).
    expect(emailsTo(secondHelper)).toEqual([]);
  });

  it('thanks a helper and says the founder wants to talk, never naming a founder who shared without a name', async () => {
    const { company: askerCompany, founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    const blockerId = await postUnnamedBlocker(asker);
    const replyId = await sendReply(ctx, helper, blockerId, REPLY_TEXT);
    const asAsker = await personContext(ctx, asker.id);
    expect(await markReplyHelped(asAsker, { replyId })).toMatchObject({ ok: true });
    expect(await tapTalkMore(asAsker, { replyId })).toMatchObject({ ok: true });

    await runWeeklyDigest(ctx);

    const email = onlyEmailTo(helper);
    expect(email.textBody).toContain('On help you gave');
    expect(email.textBody).toContain(`Your reply on "${HEADLINE}" helped. Thank you.`);
    expect(email.textBody).toContain(`The founder you helped on "${HEADLINE}" wants to talk.`);
    expect(pathOfLink(email.textBody, 'See who asked')).toBe(`/network/board/${blockerId}`);
    // G13: the page behind sign-in says who asked. The email never does (spec 07 A3.7).
    const [askerFirstName = ''] = asker.fullName.split(' ');
    for (const hidden of [asker.fullName, askerFirstName, askerCompany.name, asker.email]) {
      expect(everythingWrittenIn(email)).not.toContain(hidden);
    }
    expect(everythingWrittenIn(email)).not.toContain(REPLY_TEXT);

    // The next week has nothing new for the helper: no second thank-you.
    ctx.connections.email.clear();
    ctx.clock.advance(7);
    await runWeeklyDigest(ctx);
    expect(emailsTo(helper)).toEqual([]);
  });

  it('asks "Did you and … talk?" after a booking tap, records the answer from its link, and thanks the helper', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    const blockerId = await postUnnamedBlocker(asker);
    const offerId = await offerCall(ctx, helper, blockerId);
    const asAsker = await personContext(ctx, asker.id);
    expect(await recordBookingTap(asAsker, { offerId })).toMatchObject({ ok: true });

    function timesAsked(): Promise<{ did_talk_asked_count: number }[]> {
      return runAs(ctx.db, { kind: 'service' }, (sql) =>
        sql.query<{ did_talk_asked_count: number }>(
          `select c.did_talk_asked_count from network.call_offers c where c.id = $1`,
          [offerId],
        ),
      );
    }

    await runWeeklyDigest(ctx);

    const { textBody } = onlyEmailTo(asker);
    const [helperFirstName = ''] = helper.fullName.split(' ');
    expect(textBody).toContain(`Did you and ${helperFirstName} talk?`);
    for (const label of ['Yes, it helped', 'Yes', 'Not yet', "It didn't happen"]) {
      expect(pathOfLink(textBody, label)).toMatch(/^\/email\/did_you_talk\/[^/]+$/);
    }
    // G10: the question counts as asked once its email was handed over.
    expect(await timesAsked()).toEqual([{ did_talk_asked_count: 1 }]);

    // The next day the asker opens the email and answers from it.
    ctx.clock.advance(1);
    const link = segmentsOfEmailLink(pathOfLink(textBody, 'Yes, it helped'));
    expect(await getEmailConfirmPage(ctx, link)).toEqual({
      kind: 'ready',
      prompt: {
        action: 'did_you_talk',
        helperFirstName,
        answer: 'yes_it_helped',
        currentAnswer: null,
      },
    });
    expect(await confirmEmailLink(ctx, link)).toEqual({
      ok: true,
      value: { action: 'did_you_talk' },
    });
    expect(await getEmailConfirmPage(ctx, link)).toMatchObject({ kind: 'done' });

    // The week after: the helper is thanked (spec 04 C25) and the asker is not asked again.
    ctx.connections.email.clear();
    ctx.clock.advance(6);
    await runWeeklyDigest(ctx);

    expect(onlyEmailTo(helper).textBody).toContain(
      `Your call about "${HEADLINE}" helped. Thank you.`,
    );
    expect(emailsTo(asker)).toEqual([]);
    expect(await timesAsked()).toEqual([{ did_talk_asked_count: 1 }]);
  });

  it('records "Not this time" from the link in the email, and only when Confirm is pressed', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, { at: LAST_MARCH });
    const blockerId = await postUnnamedBlocker(asker);
    await runWeeklyDigest(ctx);
    const link = segmentsOfEmailLink(pathOfLink(onlyEmailTo(helper).textBody, 'Not this time'));

    function answerOnRecord(): Promise<{ answer: string }[]> {
      return runAs(ctx.db, { kind: 'service' }, (sql) =>
        sql.query<{ answer: string }>(
          `select a.answer from network.asks a where a.blocker_id = $1 and a.helper_id = $2`,
          [blockerId, helper.id],
        ),
      );
    }

    // Tap one, as a mail scanner would: the page shows what the email showed and records nothing.
    const opened = await getEmailConfirmPage(ctx, link);
    expect(opened).toEqual({
      kind: 'ready',
      prompt: { action: 'not_this_time', headline: HEADLINE },
    });
    expect(await answerOnRecord()).toEqual([{ answer: 'none' }]);

    // Tap two: Confirm. A second press is harmless (spec 07 A1.9).
    expect(await confirmEmailLink(ctx, link)).toEqual({
      ok: true,
      value: { action: 'not_this_time' },
    });
    expect(await confirmEmailLink(ctx, link)).toMatchObject({ ok: true });
    expect(await answerOnRecord()).toEqual([{ answer: 'not_this_time' }]);
    expect(await getEmailConfirmPage(ctx, link)).toMatchObject({ kind: 'done' });
  });

  it('refuses the "Not this time" link of one helper for the ask of another', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    const { founder: someoneElse } = await newFounder();
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, { at: LAST_MARCH });
    const blockerId = await postUnnamedBlocker(asker);
    await runWeeklyDigest(ctx);
    const asks = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ id: string }>(`select a.id from network.asks a where a.blocker_id = $1`, [
        blockerId,
      ]),
    );
    const askId = asks[0]?.id ?? '';
    // A code our own signer made, naming the right ask and the wrong person.
    const forged = {
      action: 'not_this_time',
      token: ctx.linkSigner.sign(
        { purpose: 'email_link', action: 'not_this_time', personId: someoneElse.id, askId },
        new Date(NOW.getTime() + 60_000),
      ),
    };

    expect(await getEmailConfirmPage(ctx, forged)).toEqual({
      kind: 'not_usable',
      problem: 'invalid',
    });
    expect(await confirmEmailLink(ctx, forged)).toMatchObject({
      ok: false,
      error: { reason: 'ask_not_found' },
    });
    const answers = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ answer: string }>(`select a.answer from network.asks a where a.id = $1`, [askId]),
    );
    expect(answers).toEqual([{ answer: 'none' }]);
  });

  it('takes no "Did you and … talk?" answer from the asker\'s co-founder or from the helper (G15)', async () => {
    const { company, founder: asker } = await newFounder();
    const coFounder = await insertFounder(ctx, company);
    const { founder: helper } = await newFounder();
    const offerId = await offerCall(ctx, helper, await postUnnamedBlocker(asker));
    expect(await recordBookingTap(await personContext(ctx, asker.id), { offerId })).toMatchObject({
      ok: true,
    });

    for (const wrongPerson of [coFounder, helper]) {
      // A code our own signer made, naming the right call offer and the wrong person.
      const forged = {
        action: 'did_you_talk',
        token: ctx.linkSigner.sign(
          {
            purpose: 'email_link',
            action: 'did_you_talk',
            personId: wrongPerson.id,
            offerId,
            answer: 'yes_it_helped',
          },
          new Date(NOW.getTime() + 60_000),
        ),
      };

      expect(await getEmailConfirmPage(ctx, forged)).toEqual({
        kind: 'not_usable',
        problem: 'invalid',
      });
      expect(await confirmEmailLink(ctx, forged)).toMatchObject({ ok: false });
    }
    const answers = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ did_talk_answer: string | null }>(
        `select c.did_talk_answer from network.call_offers c where c.id = $1`,
        [offerId],
      ),
    );
    expect(answers).toEqual([{ did_talk_answer: null }]);
  });

  it('stops the email from its own link, and the next run sends that founder nothing', async () => {
    const { founder: asker } = await newFounder();
    const { founder: firstHelper } = await newFounder();
    const { founder: secondHelper } = await newFounder();
    const blockerId = await postUnnamedBlocker(asker);
    await sendReply(ctx, firstHelper, blockerId, REPLY_TEXT);
    await runWeeklyDigest(ctx);
    const link = segmentsOfEmailLink(pathOfLink(onlyEmailTo(asker).textBody, 'Stop these emails'));

    expect(await getEmailConfirmPage(ctx, link)).toEqual({
      kind: 'ready',
      prompt: { action: 'stop' },
    });
    expect(await confirmEmailLink(ctx, link)).toEqual({ ok: true, value: { action: 'stop' } });
    expect(await getEmailConfirmPage(ctx, link)).toEqual({
      kind: 'done',
      prompt: { action: 'stop' },
    });

    // A week on there is news for them again, and they are sent nothing (spec 07 A3.10).
    ctx.connections.email.clear();
    ctx.clock.advance(7);
    await sendReply(ctx, secondHelper, blockerId, 'A second reply, a week later.');
    const counts = await runWeeklyDigest(ctx);

    expect(counts).toMatchObject({ digestsSent: 0, switchedOff: 1 });
    expect(emailsTo(asker)).toEqual([]);
  });

  it('leaves a part out while its switch is off in Settings, and says it once the switch is back on', async () => {
    const { founder: asker } = await newFounder();
    const { founder: helper } = await newFounder();
    await sendReply(ctx, helper, await postUnnamedBlocker(asker), REPLY_TEXT);
    const asAsker = await personContext(ctx, asker.id);
    expect(await setDigestSwitch(asAsker, { name: 'replies_part', isOn: false })).toMatchObject({
      ok: true,
    });

    const whileOff = await runWeeklyDigest(ctx);

    expect(whileOff).toMatchObject({ digestsSent: 0, nothingToSay: 1 });
    expect(emailsTo(asker)).toEqual([]);

    // The switches are read in each run (spec 07 A3.11), and a week with nothing to say left no
    // row (H9): a later run of the same week still writes to them.
    expect(await setDigestSwitch(asAsker, { name: 'replies_part', isOn: true })).toMatchObject({
      ok: true,
    });
    const backOn = await runWeeklyDigest(ctx);

    expect(backOn).toMatchObject({ digestsSent: 1 });
    expect(onlyEmailTo(asker).textBody).toContain(`1 reply on "${HEADLINE}"`);
  });

  it('reminds the founder who posted a blocker that it waits for a status, the month after', async () => {
    const { founder: asker } = await newFounder();
    const blockerId = await postUnnamedBlocker(asker);

    const inNovember = await runWeeklyDigest(ctx);
    expect(inNovember).toMatchObject({ digestsSent: 0 });

    ctx.clock.advance(14);
    const inDecember = await runWeeklyDigest(ctx);

    expect(inDecember).toMatchObject({ digestsSent: 1 });
    const { textBody } = onlyEmailTo(asker);
    expect(textBody).toContain(`Still waiting for a status: "${HEADLINE}" (since Nov)`);
    expect(pathOfLink(textBody, 'Set a status')).toBe(`/network/blockers/${blockerId}`);
  });
});
