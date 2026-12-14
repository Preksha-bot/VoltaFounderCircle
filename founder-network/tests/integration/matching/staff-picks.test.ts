/**
 * Volta staff name whom to ask about a blocker, against a real (in-memory) database (F7;
 * ASSUMPTIONS E14; Preksha, 11 Dec; migration 0021): the four staff-side use cases of the
 * matching feature, and what the weekly run (`recordAsksForWeek`) does with a name.
 *
 * The rule's own decisions are tested one by one in
 * `src/features/matching/rule-staff-picks.test.ts`, and the database's in
 * `tests/integration/schema/staff-ask-requests.test.ts`. These tests check what only the whole
 * path can show: that a name staff saved reaches the run with the right facts, that the ask and
 * the name are saved together, and that a coach and a founder get nothing.
 *
 * Every test gets its own database, because the weekly run looks at every blocker there is.
 *
 * The settings feature is replaced by plain data (CONTRACTS section 0, rule 3): every switch is
 * on unless a test switches one off for a founder.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearNamedFounder,
  getStaffAskRequest,
  listAsksForDigest,
  listStaffAskCandidates,
  nameFounderToAsk,
  recordAsksForWeek,
} from '@/features/matching';
import type { Database } from '@/db/types';
import { addDays } from '@/lib/clock';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertAsk,
  insertBeenThereHistory,
  insertCoach,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type PostBlockerOptions,
  type TestPerson,
} from '../../support/factories';

import {
  ALL_SWITCHES_ON,
  countAsks,
  createRecordingLogger,
  markDigestSent,
  readAsksSentCount,
  readHelpersAskedAbout,
  takeOffPilotList,
} from './matching-fixtures';

/** Which switch a test turned off for which founder. Emptied before every test. */
const switchedOff = vi.hoisted(() => new Map<string, 'whole_email' | 'asks_part'>());

vi.mock('@/features/settings', () => ({
  listDigestPreferencesForJob: (_ctx: unknown, input: { readonly personIds: readonly string[] }) =>
    Promise.resolve(
      input.personIds.map((personId) => ({
        personId,
        switches: {
          ...ALL_SWITCHES_ON,
          isDigestOn: switchedOff.get(personId) !== 'whole_email',
          isAsksPartOn: switchedOff.get(personId) !== 'asks_part',
        },
      })),
    ),
}));

const B2B = TEST_TOPICS.b2bEnterprise.id;
/** The ISO week of the test clock's start (a Friday). */
const THIS_WEEK = '2026-W47';
const DAYS_PER_WEEK = 7;

/** A database that answers every statement with one error, as a driver reports it. */
function databaseThatRefusesWith(error: Error): Database {
  const refuse = (): Promise<never> => Promise.reject(error);
  return { query: refuse, transaction: refuse, runScript: refuse, close: () => Promise.resolve() };
}

/** An error raised by a trigger or a function: `raise exception '<message>'`. */
function raisedException(message: string): Error {
  return Object.assign(new Error(message), { code: 'P0001' });
}

interface StoredRequest {
  readonly helper_id: string;
  readonly requested_by_person_id: string;
  readonly state: string;
  readonly sent_at: Date | null;
  readonly last_not_sent_reason: string | null;
  readonly last_not_sent_at: Date | null;
}

describe('Volta staff name whom to ask about a blocker (E14)', () => {
  let ctx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;

  beforeEach(async () => {
    switchedOff.clear();
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  /** A founder at a company of their own, on the pilot list. They have been through nothing. */
  async function newFounder(): Promise<TestPerson> {
    return (await insertCompanyWithFounder(ctx)).founder;
  }

  /** A founder of another company who solved a blocker on B2B sales some months ago. */
  async function newMatch(): Promise<TestPerson> {
    const helper = await newFounder();
    await insertBeenThereHistory(ctx, helper, B2B, { at: addDays(ctx.clock.now(), -90) });
    return helper;
  }

  /** A blocker on B2B sales, shared without a name, posted yesterday (so in its first week). */
  async function shareBlocker(
    asker: TestPerson,
    options: PostBlockerOptions = {},
  ): Promise<string> {
    const posted = await postBlocker(ctx, asker, {
      topicId: B2B,
      at: addDays(ctx.clock.now(), -1),
      ...options,
    });
    return posted.blockerId;
  }

  /** Names `helper` for `blockerId` as the member of staff, and fails the test if refused. */
  async function name(blockerId: string, helper: TestPerson): Promise<void> {
    const named = await nameFounderToAsk(await personContext(ctx, staff.id), {
      blockerId,
      helperId: helper.id,
    });
    if (!named.ok) throw new Error(`The name was refused: ${named.error.reason}`);
  }

  /** Reads the name stored on one blocker, as the service. */
  async function storedRequest(blockerId: string): Promise<StoredRequest | undefined> {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<StoredRequest>(
        `select q.helper_id, q.requested_by_person_id, q.state, q.sent_at,
                q.last_not_sent_reason, q.last_not_sent_at
         from network.staff_ask_requests q
         where q.blocker_id = $1`,
        [blockerId],
      ),
    );
    return rows[0];
  }

  /** Reads who picked the helper of each ask about one blocker, by helper id. */
  async function pickedByOf(blockerId: string): Promise<Record<string, string>> {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ helper_id: string; picked_by: string }>(
        `select a.helper_id, a.picked_by from network.asks a where a.blocker_id = $1`,
        [blockerId],
      ),
    );
    return Object.fromEntries(rows.map((row) => [row.helper_id, row.picked_by]));
  }

  describe('nameFounderToAsk', () => {
    it('saves the name as waiting, in the member of staff’s own name, at the time of the clock', async () => {
      const blockerId = await shareBlocker(await newFounder());
      const helper = await newFounder();

      const named = await nameFounderToAsk(await personContext(ctx, staff.id), {
        blockerId,
        helperId: helper.id,
      });

      expect(named).toEqual({
        ok: true,
        value: { blockerId, helperId: helper.id, changed: true },
      });
      expect(await getStaffAskRequest(await personContext(ctx, staff.id), { blockerId })).toEqual({
        blockerId,
        helperId: helper.id,
        requestedByPersonId: staff.id,
        requestedAt: ctx.clock.now(),
        state: 'waiting',
        lastNotSent: null,
      });
    });

    it('is safe to press twice: the same founder again changes nothing and keeps the first time', async () => {
      const blockerId = await shareBlocker(await newFounder());
      const helper = await newFounder();
      const namedAt = ctx.clock.now();
      await name(blockerId, helper);
      ctx.clock.advance(1);

      const again = await nameFounderToAsk(await personContext(ctx, staff.id), {
        blockerId,
        helperId: helper.id,
      });

      expect(again).toMatchObject({ ok: true, value: { changed: false } });
      const request = await getStaffAskRequest(await personContext(ctx, staff.id), { blockerId });
      expect(request?.requestedAt).toEqual(namedAt);
    });

    it('replaces the name that is waiting when another founder is named', async () => {
      const blockerId = await shareBlocker(await newFounder());
      const first = await newFounder();
      const second = await newFounder();
      await name(blockerId, first);

      const replaced = await nameFounderToAsk(await personContext(ctx, staff.id), {
        blockerId,
        helperId: second.id,
      });

      expect(replaced).toMatchObject({ ok: true, value: { changed: true } });
      expect(await storedRequest(blockerId)).toMatchObject({
        helper_id: second.id,
        state: 'waiting',
      });
    });

    it('keeps the name that is there when the new one is refused', async () => {
      const { company, founder: asker } = await insertCompanyWithFounder(ctx);
      const coFounder = await insertFounder(ctx, company);
      const blockerId = await shareBlocker(asker);
      const first = await newFounder();
      await name(blockerId, first);

      const refused = await nameFounderToAsk(await personContext(ctx, staff.id), {
        blockerId,
        helperId: coFounder.id,
      });

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'staff_ask_helper_is_own_company' },
      });
      expect(await storedRequest(blockerId)).toMatchObject({ helper_id: first.id });
    });

    it('refuses a coach and a founder with "staff only", and saves nothing', async () => {
      const asker = await newFounder();
      const blockerId = await shareBlocker(asker);
      const helper = await newFounder();
      const input = { blockerId, helperId: helper.id };

      const byACoach = await nameFounderToAsk(await personContext(ctx, coach.id), input);
      const byTheAsker = await nameFounderToAsk(await personContext(ctx, asker.id), input);
      const byTheHelper = await nameFounderToAsk(await personContext(ctx, helper.id), input);

      for (const result of [byACoach, byTheAsker, byTheHelper]) {
        expect(result).toMatchObject({
          ok: false,
          error: {
            code: 'not_allowed',
            reason: 'staff_only',
            message: 'Only Volta staff can name a founder to ask.',
          },
        });
      }
      expect(await storedRequest(blockerId)).toBeUndefined();
    });

    it('answers "staff only" when the database itself refuses the write (42501)', async () => {
      const staffCtx = await personContext(ctx, staff.id);
      const notPermitted = Object.assign(new Error('permission denied'), { code: '42501' });

      const refused = await nameFounderToAsk(
        { ...staffCtx, db: databaseThatRefusesWith(notPermitted) },
        { blockerId: await shareBlocker(await newFounder()), helperId: (await newFounder()).id },
      );

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
    });

    it.each(['constructor', 'toString', 'hasOwnProperty'])(
      'lets a database error rise when its one word, %j, is no refusal of a name: only what every object inherits',
      async (word) => {
        const staffCtx = await personContext(ctx, staff.id);
        const input = {
          blockerId: await shareBlocker(await newFounder()),
          helperId: (await newFounder()).id,
        };
        const error = raisedException(word);

        // Answered as a refusal, it would be an error with no code and no wording to show.
        await expect(
          nameFounderToAsk({ ...staffCtx, db: databaseThatRefusesWith(error) }, input),
        ).rejects.toBe(error);
      },
    );

    it('still answers a refusal the database names with its own reason', async () => {
      const staffCtx = await personContext(ctx, staff.id);

      const refused = await nameFounderToAsk(
        {
          ...staffCtx,
          db: databaseThatRefusesWith(raisedException('staff_ask_helper_has_no_network')),
        },
        { blockerId: await shareBlocker(await newFounder()), helperId: (await newFounder()).id },
      );

      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'staff_ask_helper_has_no_network' },
      });
    });

    it('says in plain words why a founder cannot be named, and never names them', async () => {
      const asker = await newFounder();
      const blockerId = await shareBlocker(asker);
      const offTheList = await insertFounder(ctx, (await insertCompanyWithFounder(ctx)).company, {
        onPilotList: false,
      });
      const alreadyAsked = await newFounder();
      await insertAsk(ctx, blockerId, alreadyAsked);
      const staffCtx = await personContext(ctx, staff.id);

      const refusals = {
        theAsker: await nameFounderToAsk(staffCtx, { blockerId, helperId: asker.id }),
        offTheList: await nameFounderToAsk(staffCtx, { blockerId, helperId: offTheList.id }),
        alreadyAsked: await nameFounderToAsk(staffCtx, { blockerId, helperId: alreadyAsked.id }),
        aCoach: await nameFounderToAsk(staffCtx, { blockerId, helperId: coach.id }),
        notAnId: await nameFounderToAsk(staffCtx, { blockerId, helperId: 'mei' }),
      };

      expect(refusals.theAsker).toMatchObject({
        ok: false,
        error: {
          reason: 'staff_ask_helper_is_own_company',
          message: "A founder of the blocker's own company cannot be asked about it.",
        },
      });
      expect(refusals.offTheList).toMatchObject({
        ok: false,
        error: {
          reason: 'staff_ask_helper_has_no_network',
          message:
            'The Founders Circle is not switched on for that founder, so they cannot be asked.',
        },
      });
      expect(refusals.alreadyAsked).toMatchObject({
        ok: false,
        error: {
          code: 'conflict',
          reason: 'staff_ask_helper_already_asked',
          message: 'That founder was already asked about this blocker. Pick someone else.',
        },
      });
      expect(refusals.aCoach).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'staff_ask_helper_not_a_founder' },
      });
      expect(refusals.notAnId).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(await storedRequest(blockerId)).toBeUndefined();
    });

    it('refuses a name for an Only Volta blocker and for a closed one (E9)', async () => {
      const asker = await newFounder();
      const onlyVolta = await shareBlocker(asker, { sharingChoice: 'volta_only' });
      const closed = await shareBlocker(asker);
      await closeBlocker(ctx, asker, closed);
      const helper = await newFounder();
      const staffCtx = await personContext(ctx, staff.id);

      const results = [
        await nameFounderToAsk(staffCtx, { blockerId: onlyVolta, helperId: helper.id }),
        await nameFounderToAsk(staffCtx, { blockerId: closed, helperId: helper.id }),
      ];

      for (const result of results) {
        expect(result).toMatchObject({
          ok: false,
          error: {
            code: 'conflict',
            reason: 'staff_ask_needs_an_open_shared_blocker',
            message:
              'A founder can only be named for an open blocker that is shared with founders.',
          },
        });
      }
    });
  });

  describe('clearNamedFounder', () => {
    it('takes the waiting name off, and a second press finds nothing', async () => {
      const blockerId = await shareBlocker(await newFounder());
      await name(blockerId, await newFounder());
      const staffCtx = await personContext(ctx, staff.id);

      const first = await clearNamedFounder(staffCtx, { blockerId });
      const second = await clearNamedFounder(staffCtx, { blockerId });

      expect(first).toEqual({ ok: true, value: { blockerId, cleared: true } });
      expect(second).toEqual({ ok: true, value: { blockerId, cleared: false } });
      expect(await storedRequest(blockerId)).toBeUndefined();
    });

    it('leaves a name that was sent: the ask went out, and the row is the record of it', async () => {
      const blockerId = await shareBlocker(await newFounder());
      await name(blockerId, await newFounder());
      await recordAsksForWeek(ctx);

      const cleared = await clearNamedFounder(await personContext(ctx, staff.id), { blockerId });

      expect(cleared).toMatchObject({ ok: true, value: { cleared: false } });
      expect(await storedRequest(blockerId)).toMatchObject({ state: 'sent' });
    });

    it('refuses a coach and the asker, and the name stays', async () => {
      const asker = await newFounder();
      const blockerId = await shareBlocker(asker);
      await name(blockerId, await newFounder());

      const byACoach = await clearNamedFounder(await personContext(ctx, coach.id), { blockerId });
      const byTheAsker = await clearNamedFounder(await personContext(ctx, asker.id), {
        blockerId,
      });

      expect(byACoach).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
      expect(byTheAsker).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
      expect(await storedRequest(blockerId)).toMatchObject({ state: 'waiting' });
    });
  });

  describe('getStaffAskRequest and listStaffAskCandidates', () => {
    it('tell a coach, the asker and the named founder nothing (spec 03 R15)', async () => {
      const asker = await newFounder();
      const blockerId = await shareBlocker(asker);
      const helper = await newFounder();
      await name(blockerId, helper);

      for (const person of [coach, asker, helper]) {
        const personCtx = await personContext(ctx, person.id);
        expect(await getStaffAskRequest(personCtx, { blockerId })).toBeNull();
        expect(await listStaffAskCandidates(personCtx, { blockerId })).toEqual([]);
      }
    });

    it('list every founder who has the network and is not of the blocker’s company', async () => {
      const { company, founder: asker } = await insertCompanyWithFounder(ctx);
      const coFounder = await insertFounder(ctx, company);
      const blockerId = await shareBlocker(asker);
      const other = await insertCompanyWithFounder(ctx);
      const offTheList = await insertFounder(ctx, other.company, { onPilotList: false });

      const candidates = await listStaffAskCandidates(await personContext(ctx, staff.id), {
        blockerId,
      });

      expect(candidates).toEqual([{ personId: other.founder.id, companyId: other.company.id }]);
      expect(candidates.map((each) => each.personId)).not.toContain(coFounder.id);
      expect(candidates.map((each) => each.personId)).not.toContain(offTheList.id);
    });

    it('give nothing for an id that is not one', async () => {
      const staffCtx = await personContext(ctx, staff.id);

      expect(await getStaffAskRequest(staffCtx, { blockerId: 'a-blocker' })).toBeNull();
      expect(await listStaffAskCandidates(staffCtx, { blockerId: 'a-blocker' })).toEqual([]);
    });
  });

  describe('the weekly run with a name waiting (recordAsksForWeek)', () => {
    it('asks the named founder, who has been through nothing, and marks the ask as picked by staff', async () => {
      const blockerId = await shareBlocker(await newFounder());
      const named = await newFounder();
      await name(blockerId, named);

      const recorded = await recordAsksForWeek(ctx);

      expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 1, asksSent: 1 });
      expect(await pickedByOf(blockerId)).toEqual({ [named.id]: 'staff' });
      expect(await readAsksSentCount(ctx, blockerId)).toBe(1);
    });

    it('uses the name up in the same save: sent, at the time of the run', async () => {
      const blockerId = await shareBlocker(await newFounder());
      await name(blockerId, await newFounder());
      ctx.clock.advance(1);

      await recordAsksForWeek(ctx);

      expect(await storedRequest(blockerId)).toMatchObject({
        state: 'sent',
        sent_at: ctx.clock.now(),
        last_not_sent_reason: null,
      });
    });

    it('asks nobody else about that blocker: the automatic match is off for it', async () => {
      const match = await newMatch();
      const blockerId = await shareBlocker(await newFounder());
      const named = await newFounder();
      await name(blockerId, named);

      await recordAsksForWeek(ctx);

      expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([named.id]);
      expect(await pickedByOf(blockerId)).not.toHaveProperty(match.id);
    });

    it('asks the named founder about a blocker the automatic match would never ask about', async () => {
      const asker = await newFounder();
      const notSure = await shareBlocker(asker, { topicCertainty: 'not_sure' });
      const somethingElse = await shareBlocker(asker, {
        topicId: TEST_TOPICS.somethingElse.id,
      });
      const withAReply = await shareBlocker(asker);
      await sendReply(ctx, await newFounder(), withAReply);
      const named = await newFounder();
      // Three names would pass the founder's cap of 2 a month, so each blocker gets its own.
      await name(notSure, named);
      await name(somethingElse, named);
      const second = await newFounder();
      await name(withAReply, second);

      await recordAsksForWeek(ctx);

      expect(await readHelpersAskedAbout(ctx, notSure)).toEqual([named.id]);
      expect(await readHelpersAskedAbout(ctx, somethingElse)).toEqual([named.id]);
      expect(await readHelpersAskedAbout(ctx, withAReply)).toEqual([second.id]);
    });

    it('asks nobody about the blocker when the named founder has asks switched off, and says why', async () => {
      await newMatch();
      const blockerId = await shareBlocker(await newFounder());
      const named = await newFounder();
      await name(blockerId, named);
      switchedOff.set(named.id, 'asks_part');

      const recorded = await recordAsksForWeek(ctx);

      expect(recorded).toEqual({ blockersConsidered: 1, blockersAsked: 0, asksSent: 0 });
      expect(await countAsks(ctx)).toBe(0);
      expect(await storedRequest(blockerId)).toMatchObject({
        state: 'waiting',
        last_not_sent_reason: 'asks_switched_off',
        last_not_sent_at: ctx.clock.now(),
      });
    });

    it('shows staff why the name was not sent, and keeps it for the next run', async () => {
      const blockerId = await shareBlocker(await newFounder());
      const named = await newFounder();
      await name(blockerId, named);
      switchedOff.set(named.id, 'whole_email');
      await recordAsksForWeek(ctx);
      const notSentAt = ctx.clock.now();

      const request = await getStaffAskRequest(await personContext(ctx, staff.id), { blockerId });
      switchedOff.clear();
      ctx.clock.advance(DAYS_PER_WEEK);
      await recordAsksForWeek(ctx);

      expect(request).toMatchObject({
        state: 'waiting',
        lastNotSent: { reason: 'asks_switched_off', at: notSentAt },
      });
      expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([named.id]);
      expect(await storedRequest(blockerId)).toMatchObject({
        state: 'sent',
        last_not_sent_reason: null,
        last_not_sent_at: null,
      });
    });

    it.each<[string, (named: TestPerson) => Promise<void>, string]>([
      [
        'was taken off the pilot list since',
        (named) => takeOffPilotList(ctx, named),
        'not_on_pilot_list',
      ],
      [
        'already had this week’s email',
        (named) => markDigestSent(ctx, named, THIS_WEEK),
        'had_this_weeks_email',
      ],
      [
        'already has two asks this month (E2)',
        async (named) => {
          const elsewhere = await newFounder();
          for (const daysAgo of [9, 8]) {
            const other = await shareBlocker(elsewhere, { at: addDays(ctx.clock.now(), -10) });
            await insertAsk(ctx, other, named, addDays(ctx.clock.now(), -daysAgo));
            await closeBlocker(ctx, elsewhere, other, {
              status: 'no_longer_priority',
              at: addDays(ctx.clock.now(), -7),
            });
          }
        },
        'monthly_cap_reached',
      ],
    ])('does not ask a named founder who %s', async (_why, arrange, reason) => {
      const blockerId = await shareBlocker(await newFounder());
      const named = await newFounder();
      await name(blockerId, named);
      await arrange(named);

      await recordAsksForWeek(ctx);

      expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([]);
      expect(await storedRequest(blockerId)).toMatchObject({
        state: 'waiting',
        last_not_sent_reason: reason,
      });
    });

    it('asks nobody about a blocker whose own founder is off the pilot list (I3), and says so', async () => {
      const asker = await newFounder();
      const blockerId = await shareBlocker(asker);
      await name(blockerId, await newFounder());
      await takeOffPilotList(ctx, asker);

      await recordAsksForWeek(ctx);

      expect(await countAsks(ctx)).toBe(0);
      expect(await storedRequest(blockerId)).toMatchObject({
        state: 'waiting',
        last_not_sent_reason: 'blocker_not_asking',
      });
    });

    it('gives a founder’s last place of the month to staff’s pick before the automatic match', async () => {
      const busy = await newMatch();
      const elsewhere = await newFounder();
      const earlier = await shareBlocker(elsewhere, { at: addDays(ctx.clock.now(), -10) });
      await insertAsk(ctx, earlier, busy, addDays(ctx.clock.now(), -8));
      // Closed as "No longer a priority", so its founder has been through nothing and matches
      // no blocker here.
      await closeBlocker(ctx, elsewhere, earlier, {
        status: 'no_longer_priority',
        at: addDays(ctx.clock.now(), -7),
      });
      // The automatic match would ask "busy" about the older blocker first (E6).
      const matched = await shareBlocker(await newFounder(), { at: addDays(ctx.clock.now(), -3) });
      const picked = await shareBlocker(await newFounder());
      await name(picked, busy);

      await recordAsksForWeek(ctx);

      expect(await readHelpersAskedAbout(ctx, picked)).toEqual([busy.id]);
      expect(await readHelpersAskedAbout(ctx, matched)).toEqual([]);
    });

    it('lets the automatic match take over the week after the name was sent', async () => {
      const match = await newMatch();
      const blockerId = await shareBlocker(await newFounder());
      const named = await newFounder();
      await name(blockerId, named);

      await recordAsksForWeek(ctx);
      ctx.clock.advance(DAYS_PER_WEEK);
      await recordAsksForWeek(ctx);

      expect(await pickedByOf(blockerId)).toEqual({ [named.id]: 'staff', [match.id]: 'rule' });
    });

    it('puts the automatic match back on once staff clear the name', async () => {
      const match = await newMatch();
      const blockerId = await shareBlocker(await newFounder());
      await name(blockerId, await newFounder());
      await clearNamedFounder(await personContext(ctx, staff.id), { blockerId });

      await recordAsksForWeek(ctx);

      expect(await pickedByOf(blockerId)).toEqual({ [match.id]: 'rule' });
    });

    it('is safe to run twice in a week: the second run asks nobody new about the blocker', async () => {
      await newMatch();
      const blockerId = await shareBlocker(await newFounder());
      const named = await newFounder();
      await name(blockerId, named);

      await recordAsksForWeek(ctx);
      const again = await recordAsksForWeek(ctx);

      expect(again.asksSent).toBe(0);
      expect(await readHelpersAskedAbout(ctx, blockerId)).toEqual([named.id]);
    });

    it('drops a name with its blocker: a blocker closed before the run gets no ask and keeps no name', async () => {
      const asker = await newFounder();
      const blockerId = await shareBlocker(asker);
      await name(blockerId, await newFounder());
      await closeBlocker(ctx, asker, blockerId, { status: 'no_longer_priority' });

      const recorded = await recordAsksForWeek(ctx);

      expect(recorded.asksSent).toBe(0);
      expect(await storedRequest(blockerId)).toBeUndefined();
    });

    it('logs counts only: how many names were waiting and how many could not be sent (privacy rule 6)', async () => {
      const sent = await shareBlocker(await newFounder());
      await name(sent, await newFounder());
      const held = await shareBlocker(await newFounder());
      const heldBack = await newFounder();
      await name(held, heldBack);
      switchedOff.set(heldBack.id, 'asks_part');
      const { logger, lines } = createRecordingLogger();

      await recordAsksForWeek({ ...ctx, logger });

      expect(lines).toEqual([
        {
          event: 'matching.asks_recorded',
          fields: {
            week: THIS_WEEK,
            asksPlanned: 1,
            staffPicksWaiting: 2,
            staffPicksNotSent: 1,
            blockersConsidered: 2,
            blockersAsked: 1,
            asksSent: 1,
          },
        },
      ]);
    });
  });

  describe('the ask in the weekly email (listAsksForDigest)', () => {
    it('says Volta staff picked the helper, and gives no been-there record as the reason', async () => {
      const blockerId = await shareBlocker(await newFounder());
      // The named founder happens to have been through the topic too: the email still says why
      // they were really asked.
      const named = await newMatch();
      await name(blockerId, named);
      await recordAsksForWeek(ctx);

      const asks = await listAsksForDigest(ctx, { week: THIS_WEEK });

      expect(asks).toEqual([
        {
          askId: expect.any(String),
          blockerId,
          helperId: named.id,
          askedAt: ctx.clock.now(),
          pickedBy: 'staff',
          reason: null,
        },
      ]);
    });
  });
});
