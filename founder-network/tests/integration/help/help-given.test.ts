/**
 * "Help you've given", against the real database (Preksha, 30 Nov; ASSUMPTIONS G19, G2, G7, G13,
 * G15, G16; privacy rules 2 and 4; migration 0018): the replies and call offers the signed-in
 * founder sent, each with its blocker as shared and where it stands.
 *
 * The service is called as the page calls it. The row rules are also tried directly: another
 * helper, a bystander and the asker's company reading a helper's rows, and the one owner's-rights
 * function of migration 0018 called by everyone but the helper it names.
 *
 * The settings and matching features are replaced with plain data (CONTRACTS section 0, rule 3);
 * this file sends help through the database directly and never calls them.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runAs } from '@/db/actor';
import { selectHelpGiven, type StoredHelpGiven } from '@/features/help/repository';
import {
  answerDidYouTalk,
  deleteExpiredHelpTexts,
  listHelpGiven,
  markReplyHelped,
  recordBookingTap,
  tapTalkMore,
} from '@/features/help/service';
import type { HelpGivenEntry } from '@/features/help/types';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertFounder,
  insertStartingTopics,
  offerCall,
  postBlocker,
  sendReply,
  type TestPerson,
} from '../../support/factories';

import { as, buildHelpScene } from './help-fixtures';

vi.mock('@/features/settings', () => ({
  getMyContactDetails: vi.fn(),
  updateContactDetails: vi.fn(),
}));
vi.mock('@/features/matching', () => ({ answerAsk: vi.fn() }));

/** Words that appear nowhere else, so finding them on someone else's list is a leak. */
const SECRET_REPLY = 'Pangolin-reply: we split the order into two smaller purchase orders.';
const HEADLINE = 'Procurement has stopped answering after the pilot';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
});

afterAll(() => ctx.db.close());

beforeEach(() => {
  ctx.clock.set(TEST_NOW);
});

/** The signed-in founder's list. */
async function listOf(person: TestPerson): Promise<readonly HelpGivenEntry[]> {
  return (await listHelpGiven(await as(ctx, person))).entries;
}

/** The one entry of a founder's list on one blocker, of one kind. */
async function entryOf(
  person: TestPerson,
  blockerId: string,
  kind: HelpGivenEntry['kind'] = 'reply',
): Promise<HelpGivenEntry | undefined> {
  return (await listOf(person)).find(
    (entry) => entry.blocker.blockerId === blockerId && entry.kind === kind,
  );
}

/** Calls migration 0018's function as `person`, and returns the ids it gives back. */
async function blockersNaming(person: TestPerson): Promise<string[]> {
  const rows = await runAs(ctx.db, { kind: 'person', personId: person.id }, (sql) =>
    sql.query<{ blocker_id: string }>(
      `select n.blocker_id from network.blockers_naming_me_as_helper() n`,
    ),
  );
  return rows.map((row) => row.blocker_id);
}

/** Takes a founder off the pilot list (I3), as Volta staff would. */
async function takeOffPilotList(person: TestPerson): Promise<void> {
  await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query(`delete from network.pilot_list where person_id = $1`, [person.id]),
  );
}

describe('listHelpGiven', () => {
  it("lists the founder's own replies and call offers, newest first, with what each said", async () => {
    const scene = await buildHelpScene(ctx, { headline: HEADLINE });
    const second = await postBlocker(ctx, scene.asker, { sharingChoice: 'with_name' });
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    ctx.clock.advance(1);
    const offerId = await offerCall(ctx, scene.helper, second.blockerId, {
      typedTimes: ['Tue 1 Dec, 10:00–11:00 am'],
      videoUrl: null,
    });

    const view = await listHelpGiven(await as(ctx, scene.helper));

    expect(view.now).toEqual(ctx.clock.now());
    expect(view.entries.map((entry) => [entry.kind, entry.id])).toEqual([
      ['call_offer', offerId],
      ['reply', replyId],
    ]);
    expect(view.entries[1]).toMatchObject({
      kind: 'reply',
      blocker: { blockerId: scene.blockerId, headline: HEADLINE, isOpen: true },
      sentAt: new Date(TEST_NOW),
      text: { kind: 'available', text: SECRET_REPLY },
      outcome: 'still_open',
    });
    expect(view.entries[0]).toMatchObject({
      kind: 'call_offer',
      content: {
        kind: 'available',
        booking: { bookingUrl: null, times: ['Tue 1 Dec, 10:00–11:00 am'] },
        videoUrl: null,
        note: null,
      },
    });
    expect(view.entries[1]?.blocker.topic).toEqual({
      id: 'first-customer',
      broadName: expect.any(String),
      specificName: expect.any(String),
    });
  });

  it("lists nothing of a co-founder's help, nor of another helper's on the same blocker", async () => {
    const scene = await buildHelpScene(ctx);
    const helpersCoFounder = await insertFounder(ctx, scene.helperCompany);
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await sendReply(ctx, scene.bystander, scene.blockerId);

    const coFounders = await listOf(helpersCoFounder);
    const bystanders = await listOf(scene.bystander);

    expect(coFounders).toEqual([]);
    expect(bystanders).toHaveLength(1);
    expect(JSON.stringify(bystanders)).not.toContain(SECRET_REPLY);
  });

  it('lists nothing for the founder who asked, nor for their co-founder: they received it', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await offerCall(ctx, scene.helper, scene.blockerId);

    expect(await listOf(scene.asker)).toEqual([]);
    expect(await listOf(scene.coFounder)).toEqual([]);
  });

  it('never names the founder of a blocker shared without a name, even after "Talk more" (privacy rule 2)', async () => {
    const scene = await buildHelpScene(ctx, { sharingChoice: 'without_name' });
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    await tapTalkMore(await as(ctx, scene.asker), { replyId });

    const entries = await listOf(scene.helper);
    const everything = JSON.stringify(entries);

    expect(entries[0]?.blocker.author).toEqual({ kind: 'unnamed' });
    expect(everything).not.toContain(scene.asker.fullName);
    expect(everything).not.toContain(scene.askerCompany.name);
    expect(everything).not.toContain(scene.asker.id);
  });

  it('names the founder and company of a blocker shared with them', async () => {
    const scene = await buildHelpScene(ctx, { sharingChoice: 'with_name' });
    await sendReply(ctx, scene.helper, scene.blockerId);

    expect((await entryOf(scene.helper, scene.blockerId))?.blocker.author).toEqual({
      kind: 'named',
      fullName: scene.asker.fullName,
      companyName: scene.askerCompany.name,
    });
  });

  it('never carries the founder’s original text, only the headline as shared', async () => {
    const scene = await buildHelpScene(ctx, {
      originalText: 'Quokka-original: Acme Robotics will not answer us.',
    });
    await sendReply(ctx, scene.helper, scene.blockerId);

    expect(JSON.stringify(await listOf(scene.helper))).not.toContain('Quokka-original');
  });
});

describe('where each entry stands', () => {
  it('says "helped" once the founder who asked tapped "This helped" on the reply', async () => {
    const scene = await buildHelpScene(ctx);
    const replyId = await sendReply(ctx, scene.helper, scene.blockerId);
    const before = await entryOf(scene.helper, scene.blockerId);

    await markReplyHelped(await as(ctx, scene.asker), { replyId });

    expect(before?.outcome).toBe('still_open');
    expect((await entryOf(scene.helper, scene.blockerId))?.outcome).toBe('helped');
  });

  it('says "helped" once the founder who asked answered "Yes, it helped" about the call', async () => {
    const scene = await buildHelpScene(ctx);
    const offerId = await offerCall(ctx, scene.helper, scene.blockerId);
    const askerCtx = await as(ctx, scene.asker);
    await recordBookingTap(askerCtx, { offerId });
    const afterBooking = await entryOf(scene.helper, scene.blockerId, 'call_offer');

    await answerDidYouTalk(askerCtx, { offerId, answer: 'yes_it_helped' });

    expect(afterBooking?.outcome).toBe('still_open');
    expect((await entryOf(scene.helper, scene.blockerId, 'call_offer'))?.outcome).toBe('helped');
  });

  it('says "helped" on both of a helper’s entries when the final status names them', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    await offerCall(ctx, scene.helper, scene.blockerId);

    await closeBlocker(ctx, scene.asker, scene.blockerId, {
      status: 'solved_with_help',
      helpedByPersonId: scene.helper.id,
    });

    const entries = await listOf(scene.helper);
    expect(entries.map((entry) => [entry.kind, entry.outcome, entry.blocker.isOpen])).toEqual([
      ['reply', 'helped', false],
      ['call_offer', 'helped', false],
    ]);
  });

  it('says "closed" once the blocker ended without naming this helper', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    await sendReply(ctx, scene.bystander, scene.blockerId);

    await closeBlocker(ctx, scene.asker, scene.blockerId, {
      status: 'solved_with_help',
      helpedByPersonId: scene.bystander.id,
    });

    expect(await entryOf(scene.helper, scene.blockerId)).toMatchObject({
      outcome: 'closed',
      blocker: { isOpen: false },
    });
    expect((await entryOf(scene.bystander, scene.blockerId))?.outcome).toBe('helped');
  });

  it('says "closed" for a blocker that is no longer a priority, and still shows the words until they are deleted (G2)', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await closeBlocker(ctx, scene.asker, scene.blockerId, { status: 'no_longer_priority' });

    expect(await entryOf(scene.helper, scene.blockerId)).toMatchObject({
      outcome: 'closed',
      text: { kind: 'available', text: SECRET_REPLY },
    });
  });
});

describe('words deleted by the clean-up (spec 08 P2; G5, G7)', () => {
  // The clean-up works on every closed blocker in the database, so this gets one of its own.
  let sharedCtx: TestContext;

  beforeAll(async () => {
    sharedCtx = ctx;
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
    ctx = sharedCtx;
  });

  it('shows the deletion date in place of a reply’s words and a call offer’s details', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await offerCall(ctx, scene.helper, scene.blockerId, { note: 'A line.' });
    await closeBlocker(ctx, scene.asker, scene.blockerId);
    ctx.clock.advance(30);
    await deleteExpiredHelpTexts(ctx);
    const deletedAt = ctx.clock.now();

    const entries = await listOf(scene.helper);

    expect(entries).toHaveLength(2);
    expect(entries.find((entry) => entry.kind === 'reply')).toMatchObject({
      text: { kind: 'deleted', deletedAt },
      outcome: 'closed',
    });
    expect(entries.find((entry) => entry.kind === 'call_offer')).toMatchObject({
      content: { kind: 'deleted', deletedAt },
    });
    expect(JSON.stringify(entries)).not.toContain(SECRET_REPLY);
  });
});

describe('who gets a list at all (I3)', () => {
  it('gives a founder taken off the pilot list an empty list', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    await takeOffPilotList(scene.helper);

    expect(await listOf(scene.helper)).toEqual([]);
  });

  it('gives staff and a coach an empty list', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);

    expect(await listOf(scene.staff)).toEqual([]);
    expect(await listOf(scene.coach)).toEqual([]);
  });

  it('gives everyone an empty list while the network is switched off', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    const offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });

    const view = await listHelpGiven(await as(offCtx, scene.helper));

    expect(view.entries).toEqual([]);
  });
});

describe('the row rules behind the list', () => {
  /** Runs the list's one statement as `reader`, asking for `helper`'s rows by id. */
  function readHelpGivenOf(reader: TestPerson, helper: TestPerson): Promise<StoredHelpGiven[]> {
    return runAs(ctx.db, { kind: 'person', personId: reader.id }, (sql) =>
      selectHelpGiven(sql, helper.id),
    );
  }

  it("return nothing of a helper's rows to their co-founder, or to another helper on the same blocker, who asks for them by id", async () => {
    const scene = await buildHelpScene(ctx, { sharingChoice: 'with_name' });
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await offerCall(ctx, scene.helper, scene.blockerId);
    const helpersCoFounder = await insertFounder(ctx, scene.helperCompany);
    await sendReply(ctx, scene.bystander, scene.blockerId);

    expect(await readHelpGivenOf(helpersCoFounder, scene.helper)).toEqual([]);
    expect(await readHelpGivenOf(scene.bystander, scene.helper)).toEqual([]);
  });

  it("give the asker's co-founder and a coach, who read the facts (B14), none of the helper's words (G15)", async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId, SECRET_REPLY);
    await offerCall(ctx, scene.helper, scene.blockerId, { note: 'Quokka-note: a line.' });

    for (const reader of [scene.coFounder, scene.coach]) {
      const rows = JSON.stringify(await readHelpGivenOf(reader, scene.helper));
      expect([reader.fullName, rows.includes(SECRET_REPLY)]).toEqual([reader.fullName, false]);
      expect([reader.fullName, rows.includes('Quokka-note')]).toEqual([reader.fullName, false]);
    }
  });
});

describe('network.blockers_naming_me_as_helper() (migration 0018)', () => {
  it('names the blocker to the helper it credits, and to nobody else', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    await sendReply(ctx, scene.bystander, scene.blockerId);
    await closeBlocker(ctx, scene.asker, scene.blockerId, {
      status: 'solved_with_help',
      helpedByPersonId: scene.helper.id,
    });

    expect(await blockersNaming(scene.helper)).toEqual([scene.blockerId]);
    // The other helper on the same blocker, the founder who named them, that founder's
    // co-founder, Volta staff and a coach: none is told anything.
    for (const reader of [
      scene.bystander,
      scene.asker,
      scene.coFounder,
      scene.staff,
      scene.coach,
    ]) {
      expect([reader.fullName, await blockersNaming(reader)]).toEqual([reader.fullName, []]);
    }
  });

  it('names nothing to the credited helper once they are off the pilot list', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    await closeBlocker(ctx, scene.asker, scene.blockerId, {
      status: 'solved_with_help',
      helpedByPersonId: scene.helper.id,
    });
    await takeOffPilotList(scene.helper);

    expect(await blockersNaming(scene.helper)).toEqual([]);
  });

  it('leaves the outcome row itself closed to the helper it names', async () => {
    const scene = await buildHelpScene(ctx);
    await sendReply(ctx, scene.helper, scene.blockerId);
    await closeBlocker(ctx, scene.asker, scene.blockerId, {
      status: 'solved_with_help',
      helpedByPersonId: scene.helper.id,
      whatHelped: 'Kept to ourselves.',
    });

    const outcomes = await runAs(ctx.db, { kind: 'person', personId: scene.helper.id }, (sql) =>
      sql.query<{ id: string }>(`select o.id from network.outcomes o where o.blocker_id = $1`, [
        scene.blockerId,
      ]),
    );

    expect(outcomes).toEqual([]);
  });
});
