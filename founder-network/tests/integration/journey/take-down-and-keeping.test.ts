/**
 * The journey after 11 Dec: a blocker is taken down, Volta staff close one, and closed blockers
 * are kept as the owner decided (ASSUMPTIONS B18, B19, I5). Every feature is real.
 *
 * | How it ended                    | Kept in the database         | On "Past blockers" |
 * | ------------------------------- | ---------------------------- | ------------------ |
 * | Solved, with or without help    | always                       | for 6 months       |
 * | No longer a priority            | for 6 months, then deleted   | for those 6 months |
 * | Taken down                      | deleted at once, everywhere  | never              |
 * | (still open)                    | never ended by a job         | n/a                |
 *
 * Each row is tried here where a person would meet the blocker: the founder's own pages, another
 * founder's board and help page, "Help you've given", Find help, the staff dashboard and the
 * weekly email's asks. The Server Action is the app's own `action()`, rebuilt over the test
 * context because there is no Next.js request; `next/cache` is recorded, not run.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ActionModule from '@/app-context/action';
import type { AppContext } from '@/app-context/types';
import {
  closeBlockerAsStaff,
  getMyBlocker,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  listPastBlockers,
  setBlockerStatus,
  takeDownBlocker,
} from '@/features/blockers';
import { takeDownBlockerAction } from '@/features/blockers/actions';
import { getHelpBoard, listMyBeenThere, searchSharedAnswers } from '@/features/board';
import { getHelpPage, getRepliesAndOffers, listHelpGiven } from '@/features/help';
import { JOB_NAMES, runJob } from '@/features/jobs';
import { isoWeekOf, listAsksForDigest } from '@/features/matching';
import { getStaffBlocker, getStaffDashboard } from '@/features/staff';

import { redirectTargetOf } from '../../support/context';
import { asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertAsk,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import {
  arriveAtHelpGiven,
  asksAbout,
  createJourneyContext,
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

/** Words of the asker's blocker that no other made-up text holds. */
const WORDS_OF_THE_BLOCKER = 'hospital procurement team';
const WHAT_HELPED = 'A one-page summary for their procurement lead moved it in a week.';
const TOPIC_ID = TEST_TOPICS.b2bEnterprise.id;

describe('the journey after 11 Dec: taking down, staff closing, and what is kept', () => {
  let ctx: JourneyContext;
  let world: HelpGiven;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    contexts.current = ctx;
    await insertStartingTopics(ctx);
    world = await arriveAtHelpGiven(ctx);
  });

  afterEach(async () => {
    ctx.connections.session.signOut();
    contexts.current = null;
    await ctx.db.close();
  });

  /** The ids of the blockers on a founder's "How can I help?" board. */
  async function boardOf(viewer: TestPerson): Promise<string[]> {
    const board = await getHelpBoard(await signedInAs(ctx, viewer));
    return [...board.beenThere, ...board.rest].map((card) => card.blockerId);
  }

  /** The ids of the blockers on the staff dashboard. */
  async function dashboardOf(viewer: TestPerson): Promise<string[]> {
    const dashboard = await getStaffDashboard(await signedInAs(ctx, viewer));
    return dashboard.blockers.map((row) => row.blockerId);
  }

  /** The topics a founder has been through, by id. */
  async function beenThereOf(person: TestPerson): Promise<string[]> {
    const topics = await listMyBeenThere(await signedInAs(ctx, person));
    return topics.map((entry) => entry.topic.id);
  }

  /** The shared answers another founder finds under the blocker's topic. */
  async function answersFoundBy(viewer: TestPerson): Promise<string[]> {
    const found = await searchSharedAnswers(await signedInAs(ctx, viewer), {
      query: null,
      topicId: TOPIC_ID,
    });
    return found.answers.map((answer) => answer.whatHelped);
  }

  /** The tables of ours that still hold `words` in any column, as the service sees them. */
  async function tablesHolding(words: string): Promise<string[]> {
    return asServiceInTest(ctx.db, async (sql) => {
      const tables = await sql.query<{ name: string }>(
        `select c.relname::text as name
         from pg_catalog.pg_class c
         join pg_catalog.pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'network' and c.relkind = 'r'
         order by c.relname`,
      );
      const holding: string[] = [];
      for (const table of tables) {
        // The table names come from the catalog, never from a person.
        const rows = await sql.query<{ hits: number }>(
          `select count(*)::integer as hits
           from network.${table.name} as t
           where position($1 in lower(row_to_json(t)::text)) > 0`,
          [words],
        );
        if ((rows[0]?.hits ?? 0) > 0) holding.push(table.name);
      }
      return holding;
    });
  }

  interface StoredStatus {
    status: string;
    closed_at: Date | null;
    is_on_board: boolean | null;
  }

  /** What the database holds of one blocker's status, or nothing when the blocker is gone. */
  function storedStatusOf(blockerId: string): Promise<StoredStatus[]> {
    return asServiceInTest(ctx.db, (sql) =>
      sql.query<StoredStatus>(
        `select b.status, b.closed_at,
                (select s.is_open from network.shared_blockers s where s.blocker_id = b.id)
                  as is_on_board
         from network.blockers b
         where b.id = $1`,
        [blockerId],
      ),
    );
  }

  interface StoredRemoval {
    reason: string;
    removed_by_role: string;
    removed_by_person_id: string | null;
    status_at_removal: string;
  }

  function removalsOf(blockerId: string): Promise<StoredRemoval[]> {
    return asServiceInTest(ctx.db, (sql) =>
      sql.query<StoredRemoval>(
        `select r.reason, r.removed_by_role, r.removed_by_person_id, r.status_at_removal
         from network.blocker_removals r
         where r.blocker_id = $1`,
        [blockerId],
      ),
    );
  }

  it('removes a taken-down blocker from every screen and every table, and gives the company its slot back (B18)', async () => {
    const { asker, coFounder, firstHelper, secondHelper, outsider, staff, blockerId } = world;
    const week = isoWeekOf(ctx.clock.now());
    // One more founder was asked this week and has not answered: an ask the next email would
    // still carry.
    await insertAsk(ctx, blockerId, outsider);
    // Before: it is on the board, in both helpers' lists, on the dashboard, in the week's asks.
    expect(await boardOf(outsider)).toContain(blockerId);
    expect((await listHelpGiven(await signedInAs(ctx, firstHelper))).entries).toHaveLength(1);
    expect((await listHelpGiven(await signedInAs(ctx, secondHelper))).entries).toHaveLength(1);
    expect(await dashboardOf(staff)).toContain(blockerId);
    expect((await listAsksForDigest(ctx, { week })).map((ask) => ask.blockerId)).toContain(
      blockerId,
    );
    expect(await tablesHolding(WORDS_OF_THE_BLOCKER)).toEqual(['blockers', 'shared_blockers']);

    // The founder presses "Take down" in the warning: the action removes it and moves on.
    ctx.connections.session.signIn(asker.id);
    expect(await redirectTargetOf(takeDownBlockerAction({ blockerId }))).toBe('/network');

    // The company's own pages: gone from the open blockers, the past ones and its own address.
    for (const founder of [asker, coFounder]) {
      const asFounder = await signedInAs(ctx, founder);
      expect(await getMyOpenBlockersSection(asFounder)).toMatchObject({
        cards: [],
        slots: { openCount: 0, maxOpen: 4, remaining: 4 },
      });
      expect(await listPastBlockers(asFounder)).toEqual([]);
      expect((await getNetworkDashboardCard(asFounder))?.openBlockers).toEqual([]);
      expect(await getMyBlocker(asFounder, { blockerId })).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'blocker_not_found' },
      });
      expect(await getRepliesAndOffers(asFounder, { blockerId })).toMatchObject({ ok: false });
    }

    // Other founders: off the board, no help page, and out of "Help you've given".
    for (const founder of [outsider, firstHelper, secondHelper]) {
      const asFounder = await signedInAs(ctx, founder);
      expect(await boardOf(founder)).not.toContain(blockerId);
      expect(await getHelpPage(asFounder, { blockerId })).toMatchObject({ ok: false });
      expect((await listHelpGiven(asFounder)).entries).toEqual([]);
    }

    // Volta: off the dashboard, and the blocker's own page finds nothing.
    expect(await dashboardOf(staff)).not.toContain(blockerId);
    expect(await getStaffBlocker(await signedInAs(ctx, staff), { blockerId })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });

    // The weekly email: no ask about it is left to send.
    expect(await asksAbout(ctx, blockerId)).toEqual([]);
    expect((await listAsksForDigest(ctx, { week })).map((ask) => ask.blockerId)).not.toContain(
      blockerId,
    );

    // Nothing of its words is left in any table of ours. What stays is the record that it was
    // removed, and each helper's own "been through this".
    expect(await tablesHolding(WORDS_OF_THE_BLOCKER)).toEqual([]);
    expect(await storedStatusOf(blockerId)).toEqual([]);
    expect(await removalsOf(blockerId)).toEqual([
      {
        reason: 'taken_down',
        removed_by_role: 'founder',
        removed_by_person_id: asker.id,
        status_at_removal: 'open',
      },
    ]);
    expect(await beenThereOf(secondHelper)).toContain(TOPIC_ID);

    // A second press, from a page left open: nothing to remove, and the same end.
    expect(await redirectTargetOf(takeDownBlockerAction({ blockerId }))).toBe('/network');
    expect(await removalsOf(blockerId)).toHaveLength(1);
  });

  it('lets only its own founders and Volta staff take a blocker down, and a founder only while it is open', async () => {
    const { asker, firstHelper, outsider, staff, coach, blockerId } = world;
    const input = { blockerId };

    // A founder of another company gets the answer for a blocker that does not exist.
    expect(await takeDownBlocker(await signedInAs(ctx, outsider), input)).toEqual({
      ok: true,
      value: { blockerId, removed: false },
    });
    expect(await takeDownBlocker(await signedInAs(ctx, coach), input)).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'not_allowed' },
    });
    // The founder's own Server Action is not for staff or coaches at all.
    ctx.connections.session.signIn(coach.id);
    expect(await takeDownBlockerAction(input)).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'founders_only' },
    });
    expect(await storedStatusOf(blockerId)).toMatchObject([{ status: 'open', is_on_board: true }]);

    // Solved, with a shared line: another founder finds it under Find help.
    const asAsker = await signedInAs(ctx, asker);
    const closed = await setBlockerStatus(asAsker, {
      blockerId,
      status: 'solved_with_help',
      tapId: '5c0f6a0e-0000-4000-8000-0000000000a1',
      outcome: { helpedByPersonId: firstHelper.id, whatHelped: WHAT_HELPED, shareWhatHelped: true },
    });
    expect(closed).toMatchObject({ ok: true });
    expect(await answersFoundBy(outsider)).toContain(WHAT_HELPED);

    // Its founder cannot take a CLOSED blocker down: it is kept (B19).
    expect(await takeDownBlocker(asAsker, input)).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'blocker_already_closed' },
    });
    expect(await listPastBlockers(asAsker)).toHaveLength(1);

    // Volta staff can, at any time (I5): the shared answer and the helpers' lists go with it.
    expect(await takeDownBlocker(await signedInAs(ctx, staff), input)).toEqual({
      ok: true,
      value: { blockerId, removed: true },
    });
    expect(await answersFoundBy(outsider)).not.toContain(WHAT_HELPED);
    expect(await listPastBlockers(asAsker)).toEqual([]);
    expect((await listHelpGiven(await signedInAs(ctx, firstHelper))).entries).toEqual([]);
    expect(await tablesHolding(WHAT_HELPED.toLowerCase())).toEqual([]);
    expect(await removalsOf(blockerId)).toEqual([
      {
        reason: 'taken_down',
        removed_by_role: 'staff',
        removed_by_person_id: staff.id,
        status_at_removal: 'solved_with_help',
      },
    ]);
    // Having solved it stays the founder's own.
    expect(await beenThereOf(asker)).toContain(TOPIC_ID);
  });

  it('lets Volta staff, and nobody else, close an open blocker, and says on the founder’s pages who closed it (I5)', async () => {
    const { asker, outsider, staff, coach, blockerId } = world;
    const close = { blockerId, status: 'solved' } as const;

    for (const notStaff of [coach, asker, outsider]) {
      expect(await closeBlockerAsStaff(await signedInAs(ctx, notStaff), close)).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
    }
    expect(await storedStatusOf(blockerId)).toMatchObject([{ status: 'open' }]);

    const asStaff = await signedInAs(ctx, staff);
    expect(await closeBlockerAsStaff(asStaff, close)).toEqual({
      ok: true,
      value: { blockerId, changed: true, status: 'solved' },
    });

    // Closed the one way a blocker closes: off the board, a slot free, and on Past blockers.
    expect(await storedStatusOf(blockerId)).toEqual([
      { status: 'solved', closed_at: ctx.clock.now(), is_on_board: false },
    ]);
    expect(await boardOf(outsider)).not.toContain(blockerId);
    const asAsker = await signedInAs(ctx, asker);
    expect((await getMyOpenBlockersSection(asAsker)).slots.remaining).toBe(4);
    const outcome = {
      finalStatus: 'solved',
      closedBy: 'staff',
      helpedByName: null,
      whatHelped: null,
      isWhatHelpedShared: false,
    };
    expect(await listPastBlockers(asAsker)).toMatchObject([{ blockerId, outcome }]);
    expect(await getMyBlocker(asAsker, { blockerId })).toMatchObject({
      ok: true,
      value: { status: 'solved', outcome },
    });

    // The founder who posted it has been through its topic; the member of staff has not.
    expect(await beenThereOf(asker)).toContain(TOPIC_ID);
    expect(await beenThereOf(staff)).toEqual([]);

    // A second press is harmless; another status is refused.
    expect(await closeBlockerAsStaff(asStaff, close)).toMatchObject({
      ok: true,
      value: { changed: false, status: 'solved' },
    });
    expect(
      await closeBlockerAsStaff(asStaff, { blockerId, status: 'no_longer_priority' }),
    ).toMatchObject({ ok: false, error: { code: 'conflict', reason: 'blocker_already_closed' } });
    expect(
      await closeBlockerAsStaff(asStaff, {
        blockerId: '5c0f6a0e-0000-4000-8000-0000000000ff',
        status: 'solved',
      }),
    ).toMatchObject({ ok: false, error: { code: 'not_found', reason: 'blocker_not_found' } });
  });

  it('keeps a closed blocker on Past blockers for 6 months, then deletes only the "No longer a priority" one (B19)', async () => {
    const { asker, blockerId: solvedId } = world;
    const dropped = await postBlocker(ctx, asker, { headline: 'A plan we have set aside' });
    // Both close on 5 Nov 2026, 10:00 UTC, where the journey's clock stands.
    await closeBlocker(ctx, asker, solvedId, { status: 'solved' });
    await closeBlocker(ctx, asker, dropped.blockerId, { status: 'no_longer_priority' });
    const pastIds = async (): Promise<string[]> =>
      (await listPastBlockers(await signedInAs(ctx, asker))).map((blocker) => blocker.blockerId);

    // Five months on, and to the last second of the six: both are listed, nothing is deleted.
    for (const stillKept of ['2027-04-05T10:00:00.000Z', '2027-05-05T10:00:00.000Z']) {
      ctx.clock.set(stillKept);
      expect((await pastIds()).sort()).toEqual([solvedId, dropped.blockerId].sort());
      expect(await runJobNow(ctx, 'blocker_cleanup')).toEqual({ blockersDeleted: 0 });
    }

    // A second past the six months: both leave the list.
    ctx.clock.set('2027-05-05T10:00:01.000Z');
    expect(await pastIds()).toEqual([]);
    // The clean-up runs while the off switch is set: the keeping rules do not depend on it.
    const withNetworkOff = { ...ctx, config: { ...ctx.config, isNetworkEnabled: false } };
    expect(await runJob(withNetworkOff, { jobName: 'blocker_cleanup' })).toMatchObject({
      kind: 'ran',
      run: { status: 'succeeded', counts: { blockersDeleted: 1 } },
    });

    // "No longer a priority": deleted, with a record that holds none of its words.
    expect(await storedStatusOf(dropped.blockerId)).toEqual([]);
    expect(await removalsOf(dropped.blockerId)).toEqual([
      {
        reason: 'no_longer_priority_expired',
        removed_by_role: 'job',
        removed_by_person_id: null,
        status_at_removal: 'no_longer_priority',
      },
    ]);
    expect(await tablesHolding('a plan we have set aside')).toEqual([]);
    const asAsker = await signedInAs(ctx, asker);
    expect(await getMyBlocker(asAsker, { blockerId: dropped.blockerId })).toMatchObject({
      ok: false,
      error: { reason: 'blocker_not_found' },
    });

    // Solved: kept in the database for good. It is off the list, and still opens by its address.
    expect(await storedStatusOf(solvedId)).toMatchObject([{ status: 'solved' }]);
    expect(await removalsOf(solvedId)).toEqual([]);
    expect(await getMyBlocker(asAsker, { blockerId: solvedId })).toMatchObject({
      ok: true,
      value: { status: 'solved', outcome: { finalStatus: 'solved', closedBy: 'founder' } },
    });
    // Years later it is still there: no run of the clean-up ever takes a solved blocker.
    ctx.clock.advance(3 * 365);
    expect(await runJobNow(ctx, 'blocker_cleanup')).toEqual({ blockersDeleted: 0 });
    expect(await storedStatusOf(solvedId)).toMatchObject([{ status: 'solved' }]);
  });

  it('never closes or deletes an open blocker by itself: two years on, with every job run, it is still open and on the board', async () => {
    const { asker, outsider, blockerId } = world;
    // A second open blocker nobody ever touched: Only Volta, no status tap, no help.
    const untouched = await postBlocker(ctx, outsider, { sharingChoice: 'volta_only' });

    // A month, half a year, a year, two years: at each stop every job runs.
    for (const daysOn of [35, 150, 180, 366]) {
      ctx.clock.advance(daysOn);
      for (const jobName of JOB_NAMES) {
        expect(await runJob(ctx, { jobName })).toMatchObject({
          kind: 'ran',
          run: { jobName, status: 'succeeded' },
        });
      }
    }

    expect(ctx.clock.now().getTime()).toBeGreaterThan(new Date('2028-11-05T00:00:00Z').getTime());
    expect(await storedStatusOf(blockerId)).toEqual([
      { status: 'open', closed_at: null, is_on_board: true },
    ]);
    expect(await storedStatusOf(untouched.blockerId)).toEqual([
      { status: 'open', closed_at: null, is_on_board: null },
    ]);
    expect(await boardOf(outsider)).toContain(blockerId);
    expect(await getMyBlocker(await signedInAs(ctx, asker), { blockerId })).toMatchObject({
      ok: true,
      value: { status: 'open', outcome: null },
    });
    const ended = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ outcomes: number; removals: number }>(
        `select (select count(*)::integer from network.outcomes) as outcomes,
                (select count(*)::integer from network.blocker_removals) as removals`,
      ),
    );
    expect(ended).toEqual([{ outcomes: 0, removals: 0 }]);
  });
});
