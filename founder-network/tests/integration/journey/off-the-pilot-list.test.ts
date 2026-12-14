/**
 * The journey, step 9: a founder is taken off the pilot list mid-way (I3; spec 08 H5, H6;
 * CONTRACTS section 0, rules 6 and 7).
 *
 * "Hiding a menu is not security: the routes AND the row rules MUST refuse too." So the founder
 * is tried at each of the three locks, with every feature real:
 * - the page guard every founder page starts with;
 * - every Server Action a founder can reach (the app's own `action()`, rebuilt over the test
 *   context because there is no Next.js request; `next/cache` is recorded, not run);
 * - every read a founder page makes, called directly as if the guard were not there, so that
 *   what comes back is what the row rules alone allow.
 * And they are looked for where OTHER people would meet them: the directory, the weekly job.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import { createPageGuards } from '@/app-context/page';
import type { AppContext } from '@/app-context/types';
import {
  getBlockersFormSection,
  getMyBlocker,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  listPastBlockers,
} from '@/features/blockers';
import {
  postBlockerAction,
  previewBlockersAction,
  setBlockerStatusAction,
  submitUpdateWithBlockersAction,
  takeDownBlockerAction,
} from '@/features/blockers/actions';
import {
  getFounderDirectory,
  getHelpBoard,
  getNetworkMenuItem,
  listMyBeenThere,
  searchSharedAnswers,
} from '@/features/board';
import { removeBeenThereAction, tapBeenThereAction } from '@/features/board/actions';
import {
  getHelpPage,
  getRepliesAndOffers,
  listMyDidYouTalkQuestions,
  markReplyHelped,
} from '@/features/help';
import {
  answerDidYouTalkAction,
  markReplyHelpedAction,
  offerCallAction,
  recordBookingTapAction,
  sendReplyAction,
  tapTalkMoreAction,
} from '@/features/help/actions';
import { getMyContactDetails, getNetworkSettingsSection } from '@/features/settings';
import {
  setDigestSwitchAction,
  setDirectoryListingAction,
  updateContactDetailsAction,
} from '@/features/settings/actions';
import { getStaffBlocker, listPilotMembers, setPilotMembership } from '@/features/staff';

import {
  insertBeenThereHistory,
  insertStartingTopics,
  setDirectoryConsent,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import {
  arriveAtHelpGiven,
  asksAbout,
  BUYER_TEXT,
  createJourneyContext,
  emailsTo,
  found,
  postThroughMonthlyForm,
  REPLY_TEXT,
  runJobNow,
  signedInAs,
  type HelpGiven,
  type JourneyContext,
} from './journey-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as AppContext | null,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('@/app-context/action', async (importOriginal) => {
  const original = await importOriginal<typeof ActionModule>();
  return {
    ...original,
    action: original.createActionBuilder(() => {
      if (contexts.current === null) throw new Error('The test has not set its context yet.');
      return Promise.resolve(contexts.current);
    }),
  };
});

/** Every Server Action a founder's pages can call, by the name it is logged under. */
const FOUNDER_ACTIONS: Readonly<Record<string, (input: unknown) => Promise<unknown>>> = {
  'blockers.preview': previewBlockersAction,
  'blockers.submit_update': submitUpdateWithBlockersAction,
  'blockers.post': postBlockerAction,
  'blockers.set_status': setBlockerStatusAction,
  'blockers.take_down': takeDownBlockerAction,
  'board.tap_been_there': tapBeenThereAction,
  'board.remove_been_there': removeBeenThereAction,
  'help.send_reply': sendReplyAction,
  'help.offer_call': offerCallAction,
  'help.mark_reply_helped': markReplyHelpedAction,
  'help.tap_talk_more': tapTalkMoreAction,
  'help.record_booking_tap': recordBookingTapAction,
  'help.answer_did_you_talk': answerDidYouTalkAction,
  'settings.set_digest_switch': setDigestSwitchAction,
  'settings.update_contact_details': updateContactDetailsAction,
  'settings.set_directory_listing': setDirectoryListingAction,
};

const NOT_SWITCHED_ON = {
  ok: false,
  error: { code: 'not_allowed', reason: 'network_not_enabled' },
};

describe('the journey, step 9: a founder taken off the pilot list mid-way', () => {
  let ctx: JourneyContext;
  let world: HelpGiven;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    contexts.current = ctx;
    await insertStartingTopics(ctx);
    world = await arriveAtHelpGiven(ctx);
    // Both helpers said yes on Volta's form, so the directory shows them while they are on.
    await setDirectoryConsent(ctx, world.firstHelper, true);
    await setDirectoryConsent(ctx, world.secondHelper, true);
  });

  afterEach(async () => {
    ctx.connections.session.signOut();
    contexts.current = null;
    await ctx.db.close();
  });

  async function switchNetwork(founder: TestPerson, isOnPilot: boolean): Promise<void> {
    const change = await setPilotMembership(await signedInAs(ctx, world.staff), {
      personId: founder.id,
      isOnPilot,
    });
    expect(change).toEqual({ ok: true, value: { personId: founder.id, isOnPilot, changed: true } });
  }

  /** Who another founder sees in the directory, by name. */
  async function directoryFor(viewer: TestPerson): Promise<string[]> {
    const entries = await getFounderDirectory(await signedInAs(ctx, viewer));
    return entries.flatMap((entry) => entry.founders.map((founder) => founder.fullName)).sort();
  }

  it('lets only Volta staff change the pilot list', async () => {
    for (const notStaff of [world.coach, world.asker]) {
      const asNotStaff = await signedInAs(ctx, notStaff);
      expect(
        await setPilotMembership(asNotStaff, { personId: world.firstHelper.id, isOnPilot: false }),
      ).toMatchObject({ ok: false, error: { code: 'not_allowed', reason: 'staff_only' } });
      expect(await listPilotMembers(asNotStaff)).toEqual([]);
    }
    expect((await signedInAs(ctx, world.firstHelper)).person.hasNetworkAccess).toBe(true);
  });

  it('refuses a helper at the page guard, at every Server Action and at every read, from the moment they are taken off', async () => {
    const { firstHelper, blockerId, replyId } = world;
    await switchNetwork(firstHelper, false);
    const asRemoved = await signedInAs(ctx, firstHelper);
    expect(asRemoved.person.hasNetworkAccess).toBe(false);

    // Lock 1: the guard of every founder page gives the not-available notice.
    const guards = createPageGuards(() => Promise.resolve(asRemoved));
    expect(await guards.requireFounderWithNetwork(`/network/board/${blockerId}`)).toMatchObject({
      kind: 'not_available',
      reason: 'network_not_enabled',
    });

    // The stand-in OS's own pages show nothing of ours (spec 08 H6).
    expect(await getNetworkMenuItem(asRemoved)).toBeNull();
    expect(await getNetworkDashboardCard(asRemoved)).toBeNull();
    expect(await getBlockersFormSection(asRemoved, { updateMonth: '2026-11' })).toBeNull();
    expect(await getNetworkSettingsSection(asRemoved)).toBeNull();

    // Lock 2: every Server Action refuses before it looks at what was sent.
    ctx.connections.session.signIn(firstHelper.id);
    for (const [name, founderAction] of Object.entries(FOUNDER_ACTIONS)) {
      expect([name, await founderAction({})]).toMatchObject([name, NOT_SWITCHED_ON]);
    }

    // Lock 3: with no guard in front, the services and the row rules still give them nothing.
    for (const refused of [
      await getHelpPage(asRemoved, { blockerId }),
      await getRepliesAndOffers(asRemoved, { blockerId }),
      await markReplyHelped(asRemoved, { replyId }),
    ]) {
      expect(refused).toMatchObject(NOT_SWITCHED_ON);
      expect(JSON.stringify(refused)).not.toContain(REPLY_TEXT);
    }
    const board = await getHelpBoard(asRemoved);
    expect([...board.beenThere, ...board.rest]).toEqual([]);
    expect(await getFounderDirectory(asRemoved)).toEqual([]);
    expect(
      (
        await searchSharedAnswers(asRemoved, {
          query: null,
          topicId: TEST_TOPICS.b2bEnterprise.id,
        })
      ).answers,
    ).toEqual([]);
    expect(await listMyBeenThere(asRemoved)).toEqual([]);
    expect(await getMyContactDetails(asRemoved)).toBeNull();
    expect(await listMyDidYouTalkQuestions(asRemoved)).toEqual([]);
    expect((await getMyOpenBlockersSection(asRemoved)).cards).toEqual([]);
    expect(await listPastBlockers(asRemoved)).toEqual([]);
    expect(await getMyBlocker(asRemoved, { blockerId })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
  });

  it('takes them out of the directory and out of the weekly job, deletes nothing they sent, and brings it all back when they are switched on again', async () => {
    const { asker, firstHelper, secondHelper, outsider, blockerId, replyId } = world;
    expect(await directoryFor(outsider)).toEqual(
      [firstHelper.fullName, secondHelper.fullName].sort(),
    );
    // The asker thanks the first helper, so the next weekly email has something for them.
    const asAsker = await signedInAs(ctx, asker);
    expect(await markReplyHelped(asAsker, { replyId })).toMatchObject({ ok: true });

    await switchNetwork(firstHelper, false);

    // Other founders no longer meet them in the directory.
    expect(await directoryFor(outsider)).toEqual([secondHelper.fullName]);
    expect(
      (await listPilotMembers(await signedInAs(ctx, world.staff))).map(
        (member) => member.founder.personId,
      ),
    ).not.toContain(firstHelper.id);

    // The weekly job neither writes to them nor asks them, though they have been through the
    // topic of a blocker posted today (I3).
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-10T12:00:00.000Z');
    const [another] = await postThroughMonthlyForm(ctx, outsider, [BUYER_TEXT], 'without_name');
    const anotherId = found(another, 'the second blocker').blockerId;
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    expect(emailsTo(ctx, firstHelper)).toEqual([]);
    expect((await asksAbout(ctx, anotherId)).map((ask) => ask.helperId)).not.toContain(
      firstHelper.id,
    );

    // Nothing they sent was deleted: the asker still reads the reply, with who sent it.
    const panel = await getRepliesAndOffers(asAsker, { blockerId });
    if (!panel.ok || panel.value.viewer !== 'asker') throw new Error('Expected the asker panel.');
    expect(panel.value.replies).toMatchObject([
      {
        replyId,
        helper: { personId: firstHelper.id, fullName: firstHelper.fullName },
        text: { kind: 'available', text: REPLY_TEXT },
      },
    ]);

    // Switched on again: the pages, the directory and the email are theirs again at once.
    await switchNetwork(firstHelper, true);
    const asRestored = await signedInAs(ctx, firstHelper);
    expect(asRestored.person.hasNetworkAccess).toBe(true);
    expect(await getHelpPage(asRestored, { blockerId })).toMatchObject({
      ok: true,
      value: { myReply: { replyId, text: { kind: 'available', text: REPLY_TEXT } } },
    });
    expect(await directoryFor(outsider)).toEqual(
      [firstHelper.fullName, secondHelper.fullName].sort(),
    );
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-17T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    expect(emailsTo(ctx, firstHelper)).toHaveLength(1);
  });

  it('agrees, between the weekly job, the board and the help page, on whether a blocker is still asking for help once the founder who posted it is off the pilot list', async () => {
    const { asker, outsider } = world;
    // A second blocker of the asker's, with their name on it and no help yet. A founder of
    // another company has been through its topic, so the weekly job would ask them about it.
    ctx.clock.set('2026-11-05T11:00:00.000Z');
    const [second] = await postThroughMonthlyForm(
      ctx,
      asker,
      ['We have eleven weeks of runway left and cash flow is tight. What should we cut first?'],
      'with_name',
    );
    const secondId = found(second, 'the second blocker').blockerId;
    await insertBeenThereHistory(ctx, outsider, TEST_TOPICS.cashflow.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });

    await switchNetwork(asker, false);

    // The weekly job (matching): a founder off the list is not asked FOR. Nobody is told.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    const isAskedAbout = (await asksAbout(ctx, secondId)).length > 0;
    expect(isAskedAbout).toBe(false);

    // The board and the help page: is the same blocker still offered to other founders, with
    // the name of a founder the directory no longer shows? A reply sent now is one the founder
    // who posted it cannot read, and their co-founder never reads a reply's words (G15).
    const asOutsider = await signedInAs(ctx, outsider);
    const board = await getHelpBoard(asOutsider);
    const isOnTheBoard = [...board.beenThere, ...board.rest].some(
      (card) => card.blockerId === secondId,
    );
    const isOpenForHelp = (await getHelpPage(asOutsider, { blockerId: secondId })).ok;

    // The pilot list is the only reason nobody was asked: back on it, the next run asks.
    await switchNetwork(asker, true);
    ctx.clock.set('2026-11-17T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    expect((await asksAbout(ctx, secondId)).map((ask) => ask.helperId)).toEqual([outsider.id]);

    expect({ isOnTheBoard, isOpenForHelp }).toEqual({
      isOnTheBoard: isAskedAbout,
      isOpenForHelp: isAskedAbout,
    });
  });

  it('refuses the founder who posted a blocker too, and still lets Volta see the blocker', async () => {
    const { asker, coFounder, blockerId } = world;
    await switchNetwork(asker, false);
    const asRemoved = await signedInAs(ctx, asker);

    expect(await getMyBlocker(asRemoved, { blockerId })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });
    expect(await getRepliesAndOffers(asRemoved, { blockerId })).toMatchObject(NOT_SWITCHED_ON);
    ctx.connections.session.signIn(asker.id);
    expect(
      await setBlockerStatusAction({
        blockerId,
        status: 'still_stuck',
        tapId: randomUUID(),
        outcome: null,
      }),
    ).toMatchObject(NOT_SWITCHED_ON);

    // Their co-founder is still on the list and still has the company's blocker (B14).
    expect(await getMyBlocker(await signedInAs(ctx, coFounder), { blockerId })).toMatchObject({
      ok: true,
      value: { blockerId, status: 'open' },
    });
    // Nothing they posted was deleted: Volta staff still read the blocker and its reply.
    expect(await getStaffBlocker(await signedInAs(ctx, world.staff), { blockerId })).toMatchObject({
      ok: true,
      value: {
        blocker: { blockerId, asker: { personId: asker.id }, status: 'open' },
        replies: [{ text: { kind: 'available', text: REPLY_TEXT } }],
      },
    });
    // The weekly job has nothing for a founder who is off the list.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    expect(emailsTo(ctx, asker)).toEqual([]);
  });
});
