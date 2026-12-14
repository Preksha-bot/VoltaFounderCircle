/**
 * The test support itself: the test context's doubles do what they say, and the factories leave
 * the database in the state the app would have produced. Eight feature builders write their
 * tests on these, so they are tested like code.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asPerson, asService } from '@/app-context/database';
import { readOwnDirectoryConsent } from '@/connections/os/os-data';
import type { EmailMessage, TidyProviderRequest } from '@/connections/types';
import { addDays } from '@/lib/clock';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import {
  closeBlocker,
  insertAsk,
  insertBeenThereHistory,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  markStillStuck,
  offerCall,
  postBlocker,
  sendReply,
  setDirectoryConsent,
  tapBeenThere,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

function tidyRequest(signal: AbortSignal = new AbortController().signal): TidyProviderRequest {
  return {
    instructions: 'Tidy this blocker.',
    blockerText: 'A made-up blocker',
    topicOptions: [],
    answerJsonSchema: {},
    signal,
  };
}

describe('the test context', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('has a clock that stands still until the test moves it', () => {
    expect(ctx.clock.now()).toEqual(new Date(TEST_NOW));
    expect(ctx.clock.now()).toEqual(new Date(TEST_NOW));

    ctx.clock.advance(30);
    expect(ctx.clock.now()).toEqual(addDays(new Date(TEST_NOW), 30));

    ctx.clock.set(TEST_NOW);
    expect(ctx.clock.now()).toEqual(new Date(TEST_NOW));
  });

  it('has the network switched on unless the test says otherwise', async () => {
    const offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    const quickCtx = await createTestContext({ db: ctx.db, config: { aiTimeoutMs: 50 } });

    expect(ctx.config.isNetworkEnabled).toBe(true);
    expect(offCtx.config.isNetworkEnabled).toBe(false);
    expect(quickCtx.config.aiTimeoutMs).toBe(50);
  });

  it('records each email instead of sending it, and can be told to fail once', async () => {
    const staff = await insertStaff(ctx);
    const recipient = await ctx.connections.email.findRecipient(staff.id);
    const message: EmailMessage = {
      kind: 'staff_flag',
      toPersonId: staff.id,
      toName: recipient?.name ?? '',
      toAddress: recipient?.address ?? '',
      fromAddress: ctx.config.emailFrom,
      subject: 'A made-up flag',
      textBody: 'One blocker has been open for 30 days.',
      htmlBody: '<p>One blocker has been open for 30 days.</p>',
      headers: {},
    };

    ctx.connections.email.failNext('mailbox_full');
    const failed = await ctx.connections.email.send(message);
    const sent = await ctx.connections.email.send(message);

    expect(recipient).toEqual({ personId: staff.id, name: staff.fullName, address: staff.email });
    expect(failed).toEqual({ status: 'failed', reason: 'mailbox_full' });
    expect(sent).toEqual({ status: 'sent' });
    expect(ctx.connections.email.sent).toEqual([message]);

    ctx.connections.email.clear();
    expect(ctx.connections.email.sent).toEqual([]);
  });

  it('answers the AI seam as scripted, in order, and records what it was sent', async () => {
    const { ai } = ctx.connections;
    ai.queueAnswer({ is_blocker: true });
    ai.failNext();

    const first = await ai.complete(tidyRequest());
    const second = ai.complete(tidyRequest());

    expect(first).toEqual({ is_blocker: true });
    await expect(second).rejects.toThrow('The scripted provider failed.');
    expect(ai.requests.at(-1)?.blockerText).toBe('A made-up blocker');
  });

  it('treats an unscripted AI request as "unavailable"', async () => {
    await expect(ctx.connections.ai.complete(tidyRequest())).rejects.toThrow(
      'No scripted answer was queued.',
    );
  });

  it('can make the AI seam hang until the caller gives up', async () => {
    const abort = new AbortController();
    ctx.connections.ai.hangNext();

    const pending = ctx.connections.ai.complete(tidyRequest(abort.signal));
    const outcome = await Promise.race([
      pending.then(() => 'answered'),
      Promise.resolve('waiting'),
    ]);
    abort.abort();

    expect(outcome).toBe('waiting');
    await expect(pending).rejects.toThrow('abandoned');
  });

  it('says nobody is signed in until the test signs someone in', async () => {
    const { session } = ctx.connections;

    expect(await session.getSignedInPersonId()).toBeNull();
    session.signIn('5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11');
    expect(await session.getSignedInPersonId()).toBe('5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11');
    session.signOut();
    expect(await session.getSignedInPersonId()).toBeNull();
  });

  it('will not make a person context for someone the made-up OS does not know', async () => {
    await expect(personContext(ctx, '5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11')).rejects.toThrow(
      'No made-up person',
    );
  });
});

describe('the factories', () => {
  let ctx: TestContext;
  let company: TestCompany;
  let asker: TestPerson;
  let coFounder: TestPerson;
  let helper: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    ({ company, founder: asker } = await insertCompanyWithFounder(ctx));
    coFounder = await insertFounder(ctx, company);
    helper = (await insertCompanyWithFounder(ctx)).founder;
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('give every made-up person a different name and an .example address', () => {
    const people = [asker, coFounder, helper];

    expect(new Set(people.map((person) => person.fullName)).size).toBe(3);
    expect(new Set(people.map((person) => person.email)).size).toBe(3);
    for (const person of people) expect(person.email).toMatch(/@founders\.example$/);
  });

  it('post a blocker through the database, so its shared part exists for other founders', async () => {
    const posted = await postBlocker(ctx, asker, {
      topicId: TEST_TOPICS.b2bEnterprise.id,
      sharingChoice: 'with_name',
      headline: 'Procurement has gone quiet',
    });

    const seenByHelper = await asPerson(await personContext(ctx, helper.id), (sql) =>
      sql.query<{ headline: string; shown_name: string | null; shared_on: string }>(
        `select s.headline, s.shown_name, s.shared_on::text as shared_on
         from network.shared_blockers s where s.blocker_id = $1`,
        [posted.blockerId],
      ),
    );

    expect(posted).toMatchObject({ topicId: 'b2b-enterprise', topicWasAdded: false });
    expect(seenByHelper).toEqual([
      {
        headline: 'Procurement has gone quiet',
        shown_name: asker.fullName,
        shared_on: '2026-11-20',
      },
    ]);
  });

  it('post a Volta-only blocker that no other founder can see', async () => {
    const posted = await postBlocker(ctx, asker, { sharingChoice: 'volta_only' });

    const seenByHelper = await asPerson(await personContext(ctx, helper.id), (sql) =>
      sql.query(`select s.blocker_id from network.shared_blockers s where s.blocker_id = $1`, [
        posted.blockerId,
      ]),
    );

    expect(seenByHelper).toEqual([]);
  });

  it('close a blocker, share what helped, and record that the founder has been there', async () => {
    const posted = await postBlocker(ctx, asker, { topicId: TEST_TOPICS.grants.id });
    ctx.clock.advance(3);

    const changed = await closeBlocker(ctx, asker, posted.blockerId, {
      whatHelped: 'A grant writer read the draft.',
      shareWhatHelped: true,
    });
    const repeated = await closeBlocker(ctx, asker, posted.blockerId);

    const state = await asService(ctx, async (sql) => ({
      blocker: await sql.query<{ status: string }>(
        `select b.status from network.blockers b where b.id = $1`,
        [posted.blockerId],
      ),
      answers: await sql.query<{ what_helped: string }>(
        `select a.what_helped from network.shared_answers a where a.topic_id = 'grants'`,
      ),
      beenThere: await sql.query<{ source: string }>(
        `select b.source from network.been_there b where b.person_id = $1 and b.topic_id = 'grants'`,
        [asker.id],
      ),
    }));

    expect([changed, repeated]).toEqual([true, false]);
    expect(state.blocker).toEqual([{ status: 'solved' }]);
    expect(state.answers).toEqual([{ what_helped: 'A grant writer read the draft.' }]);
    expect(state.beenThere).toEqual([{ source: 'solved' }]);
    ctx.clock.set(TEST_NOW);
  });

  it('record a "Still stuck" tap that leaves the blocker open', async () => {
    const posted = await postBlocker(ctx, asker, { sharingChoice: 'volta_only' });

    expect(await markStillStuck(ctx, coFounder, posted.blockerId)).toBe(true);

    const rows = await asService(ctx, (sql) =>
      sql.query<{ status: string }>(`select b.status from network.blockers b where b.id = $1`, [
        posted.blockerId,
      ]),
    );
    expect(rows).toEqual([{ status: 'open' }]);
    await closeBlocker(ctx, asker, posted.blockerId, { status: 'no_longer_priority' });
  });

  it('add a been-there record by a tap on a board card, once', async () => {
    const posted = await postBlocker(ctx, asker, { topicId: TEST_TOPICS.hiring.id });

    const first = await tapBeenThere(ctx, helper, posted.blockerId);
    const second = await tapBeenThere(ctx, helper, posted.blockerId);

    expect([first, second]).toEqual([true, false]);
    await closeBlocker(ctx, asker, posted.blockerId, { status: 'no_longer_priority' });
  });

  it('add been-there history with no blocker behind it', async () => {
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.cashflow.id, { source: 'replied' });

    const mine = await asPerson(await personContext(ctx, helper.id), (sql) =>
      sql.query<{ source: string; source_blocker_id: string | null }>(
        `select b.source, b.source_blocker_id from network.been_there b
         where b.topic_id = 'cashflow'`,
      ),
    );

    expect(mine).toEqual([{ source: 'replied', source_blocker_id: null }]);
  });

  // Laura 20 Nov, L2: plain text, read by the helper, the asker and Volta staff.
  it('send a reply whose text reads back for the asker, and never for a co-founder', async () => {
    const posted = await postBlocker(ctx, asker, { topicId: TEST_TOPICS.firstCustomer.id });

    const replyId = await sendReply(ctx, helper, posted.blockerId, 'Ask for a paid pilot first.');

    const stored = await asPerson(await personContext(ctx, asker.id), (sql) =>
      sql.query<{ text: string }>(
        `select t.text from network.reply_texts t where t.reply_id = $1`,
        [replyId],
      ),
    );
    const hiddenFromCoFounder = await asPerson(await personContext(ctx, coFounder.id), (sql) =>
      sql.query(`select t.reply_id from network.reply_texts t where t.reply_id = $1`, [replyId]),
    );

    expect(stored).toEqual([{ text: 'Ask for a paid pilot first.' }]);
    expect(hiddenFromCoFounder).toEqual([]);
    await closeBlocker(ctx, asker, posted.blockerId, { status: 'no_longer_priority' });
  });

  it('offer a call with typed times, or with a booking link and the optional line', async () => {
    const first = await postBlocker(ctx, asker, { topicId: TEST_TOPICS.hiring.id });
    const second = await postBlocker(ctx, asker, { topicId: TEST_TOPICS.grants.id });

    const withTimes = await offerCall(ctx, helper, first.blockerId);
    const withLink = await offerCall(ctx, helper, second.blockerId, {
      bookingUrl: 'https://booking.example/helper',
      note: 'Happy to talk this week.',
    });

    const details = await asPerson(await personContext(ctx, asker.id), (sql) =>
      sql.query<{
        call_offer_id: string;
        booking_url: string | null;
        typed_times: string[];
        note: string | null;
      }>(
        `select d.call_offer_id, d.booking_url, d.typed_times, d.note
         from network.call_offer_details d where d.call_offer_id = any($1::uuid[])`,
        [[withTimes, withLink]],
      ),
    );
    const byId = new Map(details.map((row) => [row.call_offer_id, row]));

    expect(byId.get(withTimes)).toMatchObject({
      booking_url: null,
      typed_times: ['Tue 2 pm', 'Wed 10 am'],
      note: null,
    });
    expect(byId.get(withLink)).toMatchObject({
      booking_url: 'https://booking.example/helper',
      typed_times: [],
      note: 'Happy to talk this week.',
    });
    await closeBlocker(ctx, asker, first.blockerId, { status: 'no_longer_priority' });
    await closeBlocker(ctx, asker, second.blockerId, { status: 'no_longer_priority' });
  });

  it('insert an ask for the ISO week of the clock, counted on the blocker', async () => {
    const posted = await postBlocker(ctx, asker, { topicId: TEST_TOPICS.cashflow.id });

    const askId = await insertAsk(ctx, posted.blockerId, helper);

    const state = await asService(ctx, async (sql) => ({
      ask: await sql.query<{ week: string; answer: string }>(
        `select a.week, a.answer from network.asks a where a.id = $1`,
        [askId],
      ),
      blocker: await sql.query<{ asks_sent_count: number }>(
        `select b.asks_sent_count from network.blockers b where b.id = $1`,
        [posted.blockerId],
      ),
    }));

    expect(state.ask).toEqual([{ week: '2026-W47', answer: 'none' }]);
    expect(state.blocker).toEqual([{ asks_sent_count: 1 }]);
    await closeBlocker(ctx, asker, posted.blockerId, { status: 'no_longer_priority' });
  });

  it('post a blocker that adds a new topic to the list', async () => {
    const posted = await postBlocker(ctx, asker, {
      newTopic: { broadName: 'Talent and team', specificName: 'HR, payroll and benefits' },
      sharingChoice: 'volta_only',
    });

    expect(posted).toMatchObject({ topicId: 'hr-payroll-and-benefits', topicWasAdded: true });
    await closeBlocker(ctx, asker, posted.blockerId, { status: 'no_longer_priority' });
  });

  // C11, F6 (Laura 20 Nov, L4): the directory starts from Volta's consent list.
  it('leave a founder off Volta’s consent list unless the test says they said yes', async () => {
    const { founder: onTheList } = await insertCompanyWithFounder(ctx, {
      saidYesToDirectory: true,
    });
    const { founder: saidNo } = await insertCompanyWithFounder(ctx, { saidYesToDirectory: false });
    const reader = await personContext(ctx, helper.id);
    const listed = (person: TestPerson): Promise<unknown[]> =>
      asPerson(reader, (sql) =>
        sql.query(`select d.person_id from network.directory_entries d where d.person_id = $1`, [
          person.id,
        ]),
      );

    expect(await listed(onTheList)).toEqual([{ person_id: onTheList.id }]);
    expect(await listed(saidNo)).toEqual([]);
    expect(await listed(asker)).toEqual([]);
  });

  it('change a founder’s answer on the consent form, which they alone can read back', async () => {
    const ownAnswer = async (person: TestPerson): Promise<boolean> =>
      asPerson(await personContext(ctx, person.id), (sql) => readOwnDirectoryConsent(sql));

    const before = await ownAnswer(coFounder);
    await setDirectoryConsent(ctx, coFounder, true);
    const afterYes = await ownAnswer(coFounder);
    await setDirectoryConsent(ctx, coFounder, false);
    const afterNo = await ownAnswer(coFounder);

    expect({ before, afterYes, afterNo }).toEqual({
      before: false,
      afterYes: true,
      afterNo: false,
    });
    expect(await asService(ctx, (sql) => readOwnDirectoryConsent(sql))).toBe(false);
  });
});
