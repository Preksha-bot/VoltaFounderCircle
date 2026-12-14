/**
 * Taking a blocker down, Volta staff closing one, the 6 months a closed blocker is kept, and the
 * clean-up, at the blockers feature's own service functions (ASSUMPTIONS B18, B19, I5).
 *
 * Every rule is tried as the wrong person: a coach, another company's founder, a founder who is
 * not on the pilot list. The neighbouring features are replaced, as in the other tests of this
 * folder; `tests/integration/journey/take-down-and-keeping.test.ts` runs the same rules with
 * every feature real, and `tests/integration/schema/blocker-removal.test.ts` tries the database
 * functions directly.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  closeBlockerAsStaff,
  deleteExpiredBlockers,
  getMyBlocker,
  getMyOpenBlockersSection,
  listPastBlockers,
  takeDownBlocker,
} from '@/features/blockers/service';
import { countBeenThereBlockers, listBestAnswersForTopics } from '@/features/board';
import { listMyDidYouTalkQuestions, summariseHelpOnBlockers } from '@/features/help';
import { addMonths } from '@/lib/clock';
import { CLOSED_BLOCKER_KEPT_MONTHS } from '@/lib/limits';
import type { LogFields, Logger } from '@/lib/logger';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import { asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

vi.mock('@/features/tidy', () => ({ tidyBlockers: vi.fn(), readNewTopicOffer: vi.fn() }));
vi.mock('@/features/help', () => ({
  summariseHelpOnBlockers: vi.fn(),
  listMyDidYouTalkQuestions: vi.fn(),
}));
vi.mock('@/features/board', () => ({
  listBestAnswersForTopics: vi.fn(),
  countBeenThereBlockers: vi.fn(),
}));

const HEADLINE = 'A headline only this test uses';
const NOT_AN_ID = 'not-an-id';

describe('taking a blocker down, staff closing one, and what is kept', () => {
  let ctx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;
  const logged: { event: string; fields: LogFields }[] = [];

  async function newCompany(): Promise<{ company: TestCompany; founder: TestPerson }> {
    const company = await insertCompany(ctx);
    return { company, founder: await insertFounder(ctx, company) };
  }

  function as(person: TestPerson) {
    return personContext(ctx, person.id);
  }

  /** The status of one blocker as the service reads it, or null when the blocker is gone. */
  async function statusOf(blockerId: string): Promise<string | null> {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ status: string }>(`select b.status from network.blockers b where b.id = $1`, [
        blockerId,
      ]),
    );
    return rows[0]?.status ?? null;
  }

  beforeAll(async () => {
    const recordingLogger: Logger = {
      info: (event, fields = {}) => void logged.push({ event, fields }),
      warn: (event, fields = {}) => void logged.push({ event, fields }),
      error: (event, fields = {}) => void logged.push({ event, fields }),
    };
    ctx = { ...(await createTestContext()), logger: recordingLogger };
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
  });

  beforeEach(() => {
    ctx.clock.set(TEST_NOW);
    logged.length = 0;
    vi.mocked(summariseHelpOnBlockers).mockReset().mockResolvedValue([]);
    vi.mocked(listMyDidYouTalkQuestions).mockReset().mockResolvedValue([]);
    vi.mocked(listBestAnswersForTopics).mockReset().mockResolvedValue([]);
    vi.mocked(countBeenThereBlockers).mockReset().mockResolvedValue(0);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('takeDownBlocker (B18)', () => {
    it('removes a founder’s own open blocker, frees its slot, and is harmless a second time', async () => {
      const { company, founder } = await newCompany();
      const coFounder = await insertFounder(ctx, company);
      const kept = await postBlocker(ctx, founder);
      const { blockerId } = await postBlocker(ctx, founder, { headline: HEADLINE });

      const first = await takeDownBlocker(await as(coFounder), { blockerId });
      const second = await takeDownBlocker(await as(founder), { blockerId });

      expect(first).toEqual({ ok: true, value: { blockerId, removed: true } });
      expect(second).toEqual({ ok: true, value: { blockerId, removed: false } });
      expect(await statusOf(blockerId)).toBeNull();
      const section = await getMyOpenBlockersSection(await as(founder));
      expect(section.cards.map((card) => card.blockerId)).toEqual([kept.blockerId]);
      expect(section.slots).toEqual({ openCount: 1, maxOpen: 4, remaining: 3 });
      expect(await getMyBlocker(await as(founder), { blockerId })).toMatchObject({
        ok: false,
        error: { reason: 'blocker_not_found' },
      });
    });

    it('puts nothing of the blocker in a log line or in what it returns', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder, { headline: HEADLINE });

      const result = await takeDownBlocker(await as(founder), { blockerId });

      expect(JSON.stringify(result)).not.toContain(HEADLINE);
      expect(JSON.stringify(logged)).not.toContain(HEADLINE);
    });

    it('answers another company’s founder as for a blocker that does not exist, and removes nothing', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder, { sharingChoice: 'with_name' });
      const outsider = await newCompany();

      const result = await takeDownBlocker(await as(outsider.founder), { blockerId });

      expect(result).toEqual({ ok: true, value: { blockerId, removed: false } });
      expect(await statusOf(blockerId)).toBe('open');
    });

    it('refuses a coach, and a founder who is not on the pilot list', async () => {
      const { company, founder } = await newCompany();
      const offThePilot = await insertFounder(ctx, company, { onPilotList: false });
      const { blockerId } = await postBlocker(ctx, founder);

      for (const refused of [coach, offThePilot]) {
        expect(await takeDownBlocker(await as(refused), { blockerId })).toMatchObject({
          ok: false,
          error: { code: 'not_allowed', reason: 'not_allowed' },
        });
      }
      expect(await statusOf(blockerId)).toBe('open');
    });

    it('logs a refusal by the database once, by the operation and the error code, so a missing grant does not pass as a quiet "not available"', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder, { headline: HEADLINE });

      const refused = await takeDownBlocker(await as(coach), { blockerId });

      expect(refused).toMatchObject({ ok: false, error: { code: 'not_allowed' } });
      expect(logged.filter((line) => line.event === 'blockers.database_refused')).toEqual([
        {
          event: 'blockers.database_refused',
          fields: { operation: 'take_down_blocker', reason: 'not_allowed', sqlState: '42501' },
        },
      ]);
    });

    it('logs no refusal by the database for one a person causes in the ordinary way', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder);
      await closeBlocker(ctx, founder, blockerId);

      const refused = await takeDownBlocker(await as(founder), { blockerId });

      expect(refused).toMatchObject({ ok: false, error: { reason: 'blocker_already_closed' } });
      expect(logged.filter((line) => line.event === 'blockers.database_refused')).toEqual([]);
    });

    it('refuses a founder who asks for a closed blocker of their company: it is kept', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder);
      await closeBlocker(ctx, founder, blockerId, { status: 'no_longer_priority' });

      const result = await takeDownBlocker(await as(founder), { blockerId });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_already_closed' },
      });
      expect(await statusOf(blockerId)).toBe('no_longer_priority');
    });

    it('lets Volta staff take down any blocker, open or closed (I5)', async () => {
      const { founder } = await newCompany();
      const open = await postBlocker(ctx, founder, { sharingChoice: 'volta_only' });
      const closed = await postBlocker(ctx, founder);
      await closeBlocker(ctx, founder, closed.blockerId);

      for (const { blockerId } of [open, closed]) {
        expect(await takeDownBlocker(await as(staff), { blockerId })).toEqual({
          ok: true,
          value: { blockerId, removed: true },
        });
        expect(await statusOf(blockerId)).toBeNull();
      }
      expect(await listPastBlockers(await as(founder))).toEqual([]);
    });

    it('answers "invalid input" for an id that is not one, as the feature’s other saves do', async () => {
      const { founder } = await newCompany();

      expect(await takeDownBlocker(await as(founder), { blockerId: NOT_AN_ID })).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'invalid_input' },
      });
    });
  });

  describe('closeBlockerAsStaff (I5)', () => {
    it('closes an open blocker for staff, and records on the outcome that staff closed it', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder);

      const result = await closeBlockerAsStaff(await as(staff), {
        blockerId,
        status: 'no_longer_priority',
      });

      expect(result).toEqual({
        ok: true,
        value: { blockerId, changed: true, status: 'no_longer_priority' },
      });
      expect(await listPastBlockers(await as(founder))).toMatchObject([
        {
          blockerId,
          outcome: {
            finalStatus: 'no_longer_priority',
            closedBy: 'staff',
            closedAt: ctx.clock.now(),
          },
        },
      ]);
    });

    it('says a founder closed it when a founder did', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder);
      await closeBlocker(ctx, founder, blockerId);

      expect(await getMyBlocker(await as(founder), { blockerId })).toMatchObject({
        ok: true,
        value: { outcome: { finalStatus: 'solved', closedBy: 'founder' } },
      });
    });

    it('refuses a coach and a founder before anything is asked of the database', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder);

      for (const refused of [coach, founder]) {
        // Even a request that is not shaped right is answered with "staff only" first.
        for (const input of [{ blockerId }, { blockerId: NOT_AN_ID }]) {
          expect(
            await closeBlockerAsStaff(await as(refused), { ...input, status: 'solved' }),
          ).toMatchObject({ ok: false, error: { code: 'not_allowed', reason: 'staff_only' } });
        }
      }
      expect(await statusOf(blockerId)).toBe('open');
    });

    it('refuses a blocker that is already closed another way, and one that does not exist', async () => {
      const { founder } = await newCompany();
      const { blockerId } = await postBlocker(ctx, founder);
      await closeBlocker(ctx, founder, blockerId, { status: 'solved' });
      const asStaff = await as(staff);

      expect(
        await closeBlockerAsStaff(asStaff, { blockerId, status: 'no_longer_priority' }),
      ).toMatchObject({ ok: false, error: { code: 'conflict', reason: 'blocker_already_closed' } });
      expect(await closeBlockerAsStaff(asStaff, { blockerId, status: 'solved' })).toEqual({
        ok: true,
        value: { blockerId, changed: false, status: 'solved' },
      });
      expect(
        await closeBlockerAsStaff(asStaff, {
          blockerId: '5c0f6a0e-0000-4000-8000-0000000000ee',
          status: 'solved',
        }),
      ).toMatchObject({ ok: false, error: { code: 'not_found', reason: 'blocker_not_found' } });
      expect(
        await closeBlockerAsStaff(asStaff, { blockerId: NOT_AN_ID, status: 'solved' }),
      ).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    });
  });

  describe('listPastBlockers and deleteExpiredBlockers (B19)', () => {
    it('keeps the constant the owner decided: 6 calendar months', () => {
      expect(CLOSED_BLOCKER_KEPT_MONTHS).toBe(6);
    });

    it('lists a blocker for 6 calendar months after it closed, to the instant, whatever its final status', async () => {
      const { founder } = await newCompany();
      const now = ctx.clock.now();
      const cutOff = addMonths(now, -CLOSED_BLOCKER_KEPT_MONTHS);
      const justInside = new Date(cutOff.getTime());
      const justOutside = new Date(cutOff.getTime() - 1000);
      const postedAt = addMonths(now, -8);
      const inside = await postBlocker(ctx, founder, { at: postedAt, headline: 'Inside' });
      const insideDropped = await postBlocker(ctx, founder, { at: postedAt });
      const outside = await postBlocker(ctx, founder, { at: postedAt, headline: 'Outside' });
      const outsideDropped = await postBlocker(ctx, founder, { at: postedAt });
      await closeBlocker(ctx, founder, inside.blockerId, { at: justInside });
      await closeBlocker(ctx, founder, insideDropped.blockerId, {
        at: justInside,
        status: 'no_longer_priority',
      });
      await closeBlocker(ctx, founder, outside.blockerId, { at: justOutside });
      await closeBlocker(ctx, founder, outsideDropped.blockerId, {
        at: justOutside,
        status: 'no_longer_priority',
      });
      const asFounder = await as(founder);

      const listed = (await listPastBlockers(asFounder)).map((blocker) => blocker.blockerId);

      expect(listed.sort()).toEqual([inside.blockerId, insideDropped.blockerId].sort());
      // Only the list is limited: the older solved blocker's own page still opens.
      expect(await getMyBlocker(asFounder, { blockerId: outside.blockerId })).toMatchObject({
        ok: true,
        value: { status: 'solved' },
      });

      // The clean-up uses the same instant: it deletes exactly the "No longer a priority"
      // blocker that has left the list, and is safe to run again.
      expect(await deleteExpiredBlockers(ctx)).toEqual({ blockersDeleted: 1 });
      expect(await deleteExpiredBlockers(ctx)).toEqual({ blockersDeleted: 0 });
      expect(await statusOf(outsideDropped.blockerId)).toBeNull();
      expect(await statusOf(insideDropped.blockerId)).toBe('no_longer_priority');
      expect(await statusOf(outside.blockerId)).toBe('solved');
      expect(await statusOf(inside.blockerId)).toBe('solved');
    });

    it('never deletes an open blocker, however old', async () => {
      const { founder } = await newCompany();
      const old = await postBlocker(ctx, founder, { at: addMonths(ctx.clock.now(), -30) });

      await deleteExpiredBlockers(ctx);
      ctx.clock.advance(5 * 365);
      await deleteExpiredBlockers(ctx);

      expect(await statusOf(old.blockerId)).toBe('open');
    });
  });
});
