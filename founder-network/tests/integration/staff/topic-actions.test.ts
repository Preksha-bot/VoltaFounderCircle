/**
 * The three Server Actions of the "New topics" and "Subtopic pile" sections, end to end without
 * Next.js: who is let through to add a topic to the main list, rename it or merge it, what a
 * wrong argument comes back as, and which page is rendered again after a save (F14; spec 08 S11;
 * ASSUMPTIONS D5, D6; Laura 20 Nov, L5; Laura's main list, 30 Nov).
 *
 * A Server Action can be reached by a direct POST, so every check here has to hold whatever the
 * page showed. The app's `action()` is rebuilt over the test context, and `revalidatePath` is
 * recorded instead of run (there is no Next.js request to revalidate). The features the staff
 * service imports for the flag check and for a blocker's page are replaced (CONTRACTS section 0,
 * rule 3).
 */

import { revalidatePath } from 'next/cache';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import {
  listAddedTopicAction,
  mergeAddedTopicAction,
  renameAddedTopicAction,
} from '@/features/staff/actions';

import { createTestContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { countTopicChanges, readBlockerTopics, readTopic } from './staff-fixtures';

const contexts = vi.hoisted(() => ({
  current: null as TestContext | null,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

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

const BROAD = 'Talent and team';

describe('the topic actions of the "New topics" and "Subtopic pile" sections', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;
  let founder: TestPerson;
  let topicsMade = 0;

  /** A topic a founder of a new company adds with a blocker, as the app's save does it. */
  async function addedTopic(): Promise<{
    readonly topicId: string;
    readonly blockerId: string;
    readonly name: string;
  }> {
    topicsMade += 1;
    const name = `Made-up topic ${topicsMade}`;
    const poster = await insertFounder(ctx, await insertCompany(ctx));
    const posted = await postBlocker(ctx, poster, {
      newTopic: { broadName: BROAD, specificName: name },
    });
    return { topicId: posted.topicId, blockerId: posted.blockerId, name };
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
    founder = await insertFounder(ctx, await insertCompany(ctx));
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(revalidatePath).mockClear();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('renameAddedTopicAction', () => {
    it('lets Volta staff rename a topic and renders the dashboard again', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const result = await renameAddedTopicAction({
        topicId: added.topicId,
        broadName: BROAD,
        specificName: 'Payroll and benefits',
      });

      expect(result).toEqual({
        ok: true,
        value: {
          topic: { id: added.topicId, broadName: BROAD, specificName: 'Payroll and benefits' },
          changed: true,
        },
      });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({
        specific_name: 'Payroll and benefits',
      });
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/staff/dashboard');
    });

    it('changes nothing on a second press', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);
      const input = { topicId: added.topicId, broadName: BROAD, specificName: 'Pressed twice' };

      const first = await renameAddedTopicAction(input);
      const changesAfterFirst = await countTopicChanges(ctx);
      const second = await renameAddedTopicAction(input);

      expect(first).toMatchObject({ ok: true, value: { changed: true } });
      expect(second).toMatchObject({ ok: true, value: { changed: false } });
      expect(await countTopicChanges(ctx)).toBe(changesAfterFirst);
    });

    it('gives a name left empty the service’s own message, and does not render the page again', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const result = await renameAddedTopicAction({
        topicId: added.topicId,
        broadName: BROAD,
        specificName: '  ',
      });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'invalid_input',
          reason: 'topic_name_invalid',
          message: 'Each name needs 1 to 80 characters.',
        },
      });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ specific_name: added.name });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses an argument with the wrong shape', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const noNames = await renameAddedTopicAction({ topicId: added.topicId });
      const notText = await renameAddedTopicAction({
        topicId: added.topicId,
        broadName: BROAD,
        specificName: 7,
      });
      const aBook = await renameAddedTopicAction({
        topicId: added.topicId,
        broadName: BROAD,
        specificName: 'x'.repeat(501),
      });

      for (const result of [noNames, notText, aBook]) {
        expect(result).toMatchObject({
          ok: false,
          error: { code: 'invalid_input', reason: 'invalid_input' },
        });
      }
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ specific_name: added.name });
    });

    it('refuses a coach: a coach cannot rename a topic', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(coach.id);

      const result = await renameAddedTopicAction({
        topicId: added.topicId,
        broadName: BROAD,
        specificName: 'Renamed by a coach',
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ specific_name: added.name });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a founder, nobody signed in, and everyone while the off switch is set', async () => {
      const added = await addedTopic();
      const input = { topicId: added.topicId, broadName: BROAD, specificName: 'Not allowed' };

      const signedOut = await renameAddedTopicAction(input);
      ctx.connections.session.signIn(founder.id);
      const asFounder = await renameAddedTopicAction(input);
      offCtx.connections.session.signIn(staff.id);
      contexts.current = offCtx;
      const whileOff = await renameAddedTopicAction(input);

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(asFounder).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(whileOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ specific_name: added.name });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe('mergeAddedTopicAction', () => {
    it('lets Volta staff merge a topic into another and renders the dashboard again', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const result = await mergeAddedTopicAction({
        topicId: added.topicId,
        intoTopicId: TEST_TOPICS.hiring.id,
      });

      expect(result).toMatchObject({
        ok: true,
        value: { wasMerged: true, blockersMoved: 1, intoTopicId: TEST_TOPICS.hiring.id },
      });
      expect(await readBlockerTopics(ctx, [added.blockerId])).toEqual({
        [added.blockerId]: TEST_TOPICS.hiring.id,
      });
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/staff/dashboard');
    });

    it('moves nothing on a second press', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);
      const input = { topicId: added.topicId, intoTopicId: TEST_TOPICS.hiring.id };

      const first = await mergeAddedTopicAction(input);
      const changesAfterFirst = await countTopicChanges(ctx);
      const second = await mergeAddedTopicAction(input);

      expect(first).toMatchObject({ ok: true, value: { wasMerged: true } });
      expect(second).toMatchObject({ ok: true, value: { wasMerged: false, blockersMoved: 0 } });
      expect(await countTopicChanges(ctx)).toBe(changesAfterFirst);
    });

    it('gives a merge into the same topic the service’s own message', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const result = await mergeAddedTopicAction({
        topicId: added.topicId,
        intoTopicId: added.topicId,
      });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'invalid_input',
          reason: 'topic_merge_needs_two_topics',
          message: 'Pick a different topic to merge into.',
        },
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses an argument with the wrong shape', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const noTarget = await mergeAddedTopicAction({ topicId: added.topicId });
      const notAnObject = await mergeAddedTopicAction(added.topicId);

      expect(noTarget).toMatchObject({ ok: false, error: { reason: 'invalid_input' } });
      expect(notAnObject).toMatchObject({ ok: false, error: { reason: 'invalid_input' } });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_active: true });
    });

    it('refuses a coach: a coach cannot merge a topic', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(coach.id);

      const result = await mergeAddedTopicAction({
        topicId: added.topicId,
        intoTopicId: TEST_TOPICS.hiring.id,
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_active: true });
      expect(await readBlockerTopics(ctx, [added.blockerId])).toEqual({
        [added.blockerId]: added.topicId,
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a founder, nobody signed in, and everyone while the off switch is set', async () => {
      const added = await addedTopic();
      const input = { topicId: added.topicId, intoTopicId: TEST_TOPICS.hiring.id };

      const signedOut = await mergeAddedTopicAction(input);
      ctx.connections.session.signIn(founder.id);
      const asFounder = await mergeAddedTopicAction(input);
      offCtx.connections.session.signIn(staff.id);
      contexts.current = offCtx;
      const whileOff = await mergeAddedTopicAction(input);

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(asFounder).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(whileOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_active: true });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe('listAddedTopicAction (30 Nov)', () => {
    it('lets Volta staff add a waiting topic to the main list and renders the dashboard again', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const result = await listAddedTopicAction({ topicId: added.topicId });

      expect(result).toEqual({ ok: true, value: { topicId: added.topicId, wasListed: true } });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: true });
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/staff/dashboard');
    });

    it('changes nothing and logs nothing on a second press', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(staff.id);

      const first = await listAddedTopicAction({ topicId: added.topicId });
      const changesAfterFirst = await countTopicChanges(ctx);
      const second = await listAddedTopicAction({ topicId: added.topicId });

      expect(first).toMatchObject({ ok: true, value: { wasListed: true } });
      expect(second).toMatchObject({ ok: true, value: { wasListed: false } });
      expect(await countTopicChanges(ctx)).toBe(changesAfterFirst);
    });

    it('gives a topic id that is not one the service’s own message, and does not render the page again', async () => {
      ctx.connections.session.signIn(staff.id);

      const result = await listAddedTopicAction({ topicId: 'Not A Slug!' });

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'not_found',
          reason: 'topic_not_found',
          message: 'That topic could not be found.',
        },
      });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses an argument with the wrong shape', async () => {
      ctx.connections.session.signIn(staff.id);

      const noTopic = await listAddedTopicAction({});
      const notAnObject = await listAddedTopicAction('some-topic');
      const aBook = await listAddedTopicAction({ topicId: 'x'.repeat(501) });

      for (const result of [noTopic, notAnObject, aBook]) {
        expect(result).toMatchObject({
          ok: false,
          error: { code: 'invalid_input', reason: 'invalid_input' },
        });
      }
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a coach: a coach cannot add a topic to the list', async () => {
      const added = await addedTopic();
      ctx.connections.session.signIn(coach.id);

      const result = await listAddedTopicAction({ topicId: added.topicId });

      expect(result).toMatchObject({
        ok: false,
        error: {
          code: 'not_allowed',
          reason: 'staff_only',
          message: 'Only Volta staff can add a topic to the list, rename it or merge it.',
        },
      });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: false });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('refuses a founder, nobody signed in, and everyone while the off switch is set', async () => {
      const added = await addedTopic();
      const input = { topicId: added.topicId };

      const signedOut = await listAddedTopicAction(input);
      ctx.connections.session.signIn(founder.id);
      const asFounder = await listAddedTopicAction(input);
      offCtx.connections.session.signIn(staff.id);
      contexts.current = offCtx;
      const whileOff = await listAddedTopicAction(input);

      expect(signedOut).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
      expect(asFounder).toMatchObject({ ok: false, error: { reason: 'staff_or_coach_only' } });
      expect(whileOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: false });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });
});
