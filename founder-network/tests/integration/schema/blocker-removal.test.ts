/**
 * Migration 0020: taking a blocker down, Volta staff closing one, and the clean-up of closed
 * blockers (ASSUMPTIONS B18, B19, I5). Each rule the database keeps has a test that tries to
 * break it:
 *
 *   network.take_down_blocker        who may, what goes with the blocker, the record it leaves
 *   network.close_blocker_as_staff   staff only; the one way a blocker closes; who is credited
 *   network.delete_expired_blockers  "No longer a priority" only, never an open or a solved one
 *   network.blocker_removals         no words, readable by staff only, written by nobody signed in
 *   network.job_runs                 the two new job names
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database } from '@/db/types';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  countRows,
  countRowsAs,
  ensureSettings,
  firstRow,
  insertCompanyWithFounder,
  insertPerson,
  insertTopic,
  newBlockerPayload,
  NOT_PERMITTED,
  NOW,
  postBlocker,
  refusalOf,
  sendCallOffer,
  sendReply,
  setBlockerStatus,
  type SharingChoice,
  type TestCompany,
  type TestPerson,
} from './schema-fixtures';

/** Seven months before `NOW`: a close older than the 6 months a closed blocker is kept. */
const LONG_AGO_POSTED = '2026-03-02T15:00:00.000Z';
const LONG_AGO_CLOSED = '2026-04-10T15:00:00.000Z';
/** Six calendar months before `NOW`: the cut-off the clean-up job passes. */
const SIX_MONTHS_AGO = '2026-05-20T15:00:00.000Z';

let db: Database;
let topicId: string;
let staff: TestPerson;
let coach: TestPerson;

beforeAll(async () => {
  db = await createTestDatabase();
  topicId = await insertTopic(db);
  staff = await insertPerson(db, 'staff');
  coach = await insertPerson(db, 'coach');
});

afterAll(async () => {
  await db.close();
});

/** A fresh company with one founder and one open blocker. */
async function companyWithBlocker(
  sharingChoice: SharingChoice = 'without_name',
  postedAt: string = NOW,
): Promise<{ company: TestCompany; founder: TestPerson; blockerId: string }> {
  const { company, founder } = await insertCompanyWithFounder(db);
  const saved = await postBlocker(db, founder, newBlockerPayload(topicId, sharingChoice), postedAt);
  return { company, founder, blockerId: saved.blocker_id };
}

/** A founder of another company who has the network and a settings row, ready to help. */
async function freshHelper(): Promise<TestPerson> {
  const { founder } = await insertCompanyWithFounder(db);
  await ensureSettings(db, founder);
  return founder;
}

/** Calls `network.take_down_blocker` as `person`. Returns whether it removed the blocker. */
async function takeDown(
  person: TestPerson,
  blockerId: string,
  now: string = NOW,
): Promise<boolean> {
  const rows = await asPersonInTest(db, person.id, (sql) =>
    sql.query<{ removed: boolean }>(
      `select network.take_down_blocker($1::uuid, $2::timestamptz) as removed`,
      [blockerId, now],
    ),
  );
  return firstRow(rows).removed;
}

/** Calls `network.close_blocker_as_staff` as `person`. Returns whether it closed the blocker. */
async function closeAsStaff(
  person: TestPerson,
  blockerId: string,
  finalStatus: string,
  now: string = NOW,
): Promise<boolean> {
  const rows = await asPersonInTest(db, person.id, (sql) =>
    sql.query<{ changed: boolean }>(
      `select network.close_blocker_as_staff($1::uuid, $2, $3::timestamptz) as changed`,
      [blockerId, finalStatus, now],
    ),
  );
  return firstRow(rows).changed;
}

/** Calls `network.delete_expired_blockers` as a job. Returns how many it deleted. */
async function deleteExpired(closedBefore: string, now: string = NOW): Promise<number> {
  const rows = await asServiceInTest(db, (sql) =>
    sql.query<{ deleted: number }>(
      `select network.delete_expired_blockers($1::timestamptz, $2::timestamptz) as deleted`,
      [closedBefore, now],
    ),
  );
  return firstRow(rows).deleted;
}

/** Counts rows with no role set: what is really in the table, whatever the row rules say. */
function countAll(table: string, where: string, params: readonly unknown[]): Promise<number> {
  return countRows(db, table, where, params);
}

interface RemovalRow {
  blocker_id: string;
  company_id: string;
  reason: string;
  removed_by_role: string;
  removed_by_person_id: string | null;
  status_at_removal: string;
  sharing_choice: string;
  posted_at: Date;
  removed_at: Date;
}

/** Reads the removal records of one blocker, with no role set. */
function removalsOf(blockerId: string): Promise<RemovalRow[]> {
  return db.query<RemovalRow>(
    `select blocker_id, company_id, reason, removed_by_role, removed_by_person_id,
            status_at_removal, sharing_choice, posted_at, removed_at
     from network.blocker_removals
     where blocker_id = $1`,
    [blockerId],
  );
}

// ---------------------------------------------------------------------------------------------
// network.take_down_blocker
// ---------------------------------------------------------------------------------------------

describe('a founder takes down an open blocker of their company (B18)', () => {
  it('removes the blocker and everything that hangs from it', async () => {
    const { founder, blockerId } = await companyWithBlocker('with_name');
    const replier = await freshHelper();
    const caller = await freshHelper();
    const replyId = await sendReply(db, replier, blockerId);
    const callOfferId = await sendCallOffer(db, caller, blockerId);
    await db.query(
      `insert into network.asks (blocker_id, helper_id, week, asked_at)
       values ($1, $2, '2026-W47', $3)`,
      [blockerId, replier.id, NOW],
    );
    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'still_stuck' });

    const removed = await takeDown(founder, blockerId);

    expect(removed).toBe(true);
    const left = {
      blockers: await countAll('network.blockers', 'id = $1', [blockerId]),
      sharedBlockers: await countAll('network.shared_blockers', 'blocker_id = $1', [blockerId]),
      sharingLog: await countAll('network.sharing_log', 'blocker_id = $1', [blockerId]),
      statusLog: await countAll('network.blocker_status_log', 'blocker_id = $1', [blockerId]),
      asksAboutIt: await countAll('network.asks', 'blocker_id = $1', [blockerId]),
      replies: await countAll('network.replies', 'blocker_id = $1', [blockerId]),
      replyTexts: await countAll('network.reply_texts', 'reply_id = $1', [replyId]),
      callOffers: await countAll('network.call_offers', 'blocker_id = $1', [blockerId]),
      callOfferDetails: await countAll('network.call_offer_details', 'call_offer_id = $1', [
        callOfferId,
      ]),
    };
    expect(left).toEqual({
      blockers: 0,
      sharedBlockers: 0,
      sharingLog: 0,
      statusLog: 0,
      asksAboutIt: 0,
      replies: 0,
      replyTexts: 0,
      callOffers: 0,
      callOfferDetails: 0,
    });
  });

  it('keeps the ask, no longer pointing at the blocker, so the cap of 2 a month still counts it (E2)', async () => {
    const { founder, blockerId } = await companyWithBlocker('with_name');
    const helper = await freshHelper();
    const inserted = await db.query<{ id: string }>(
      `insert into network.asks (blocker_id, helper_id, week, asked_at)
       values ($1, $2, '2026-W47', $3)
       returning id`,
      [blockerId, helper.id, NOW],
    );
    const askId = firstRow(inserted).id;

    await takeDown(founder, blockerId);

    const kept = await db.query<{
      blocker_id: string | null;
      helper_id: string;
      week: string;
      answer: string;
    }>(`select a.blocker_id, a.helper_id, a.week, a.answer from network.asks a where a.id = $1`, [
      askId,
    ]);
    expect(kept).toEqual([
      { blocker_id: null, helper_id: helper.id, week: '2026-W47', answer: 'none' },
    ]);
  });

  it('never lets a kept ask, or any ask, be moved to another blocker', async () => {
    const { founder, blockerId } = await companyWithBlocker('with_name');
    const other = await companyWithBlocker('with_name');
    const helper = await freshHelper();
    await db.query(
      `insert into network.asks (blocker_id, helper_id, week, asked_at)
       values ($1, $2, '2026-W47', $3)`,
      [blockerId, helper.id, NOW],
    );

    const whileLinked = await refusalOf(
      db.query(`update network.asks set blocker_id = $2 where helper_id = $1`, [
        helper.id,
        other.blockerId,
      ]),
    );
    await takeDown(founder, blockerId);
    const onceKept = await refusalOf(
      db.query(`update network.asks set blocker_id = $2 where helper_id = $1`, [
        helper.id,
        other.blockerId,
      ]),
    );

    expect({ whileLinked, onceKept }).toEqual({
      whileLinked: 'ask_is_locked',
      onceKept: 'ask_is_locked',
    });
  });

  it('keeps a helper’s own "been through this" row, no longer pointing at the blocker', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    const helper = await freshHelper();
    await sendReply(db, helper, blockerId);

    await takeDown(founder, blockerId);

    const rows = await db.query<{ source: string; source_blocker_id: string | null }>(
      `select source, source_blocker_id from network.been_there where person_id = $1`,
      [helper.id],
    );
    expect(rows).toEqual([{ source: 'replied', source_blocker_id: null }]);
  });

  it('leaves one record of the removal, with no word of the blocker in it', async () => {
    const { company, founder, blockerId } = await companyWithBlocker('with_name');
    const takenDownAt = '2026-11-21T10:00:00.000Z';

    await takeDown(founder, blockerId, takenDownAt);

    expect(await removalsOf(blockerId)).toEqual([
      {
        blocker_id: blockerId,
        company_id: company.id,
        reason: 'taken_down',
        removed_by_role: 'founder',
        removed_by_person_id: founder.id,
        status_at_removal: 'open',
        sharing_choice: 'with_name',
        posted_at: new Date(NOW),
        removed_at: new Date(takenDownAt),
      },
    ]);
  });

  it('has no column in the record that could hold a word of the blocker', async () => {
    const columns = await db.query<{ column_name: string; data_type: string }>(
      `select column_name::text, data_type::text
       from information_schema.columns
       where table_schema = 'network' and table_name = 'blocker_removals'
       order by column_name`,
    );

    // The four text columns are closed sets, each with a check constraint.
    expect(columns).toEqual([
      { column_name: 'blocker_id', data_type: 'uuid' },
      { column_name: 'company_id', data_type: 'uuid' },
      { column_name: 'created_at', data_type: 'timestamp with time zone' },
      { column_name: 'id', data_type: 'uuid' },
      { column_name: 'posted_at', data_type: 'timestamp with time zone' },
      { column_name: 'reason', data_type: 'text' },
      { column_name: 'removed_at', data_type: 'timestamp with time zone' },
      { column_name: 'removed_by_person_id', data_type: 'uuid' },
      { column_name: 'removed_by_role', data_type: 'text' },
      { column_name: 'sharing_choice', data_type: 'text' },
      { column_name: 'status_at_removal', data_type: 'text' },
    ]);
  });

  it('is harmless when pressed twice: the second press removes nothing and records nothing', async () => {
    const { founder, blockerId } = await companyWithBlocker();

    const first = await takeDown(founder, blockerId);
    const second = await takeDown(founder, blockerId);

    expect([first, second]).toEqual([true, false]);
    expect(await removalsOf(blockerId)).toHaveLength(1);
  });

  it('gives the company its slot back: a fifth blocker fits after one of four is taken down (B10)', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    for (let index = 0; index < 3; index += 1) {
      await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    }
    const refusedAtFour = await refusalOf(
      postBlocker(db, founder, newBlockerPayload(topicId, 'without_name')),
    );

    await takeDown(founder, blockerId);
    const saved = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));

    expect(refusedAtFour).toBe('blocker_cap_reached');
    expect(saved.was_inserted).toBe(true);
  });

  it('lets a co-founder take it down too (B14)', async () => {
    const { company, blockerId } = await companyWithBlocker();
    const coFounder = await insertPerson(db, 'founder', company);

    expect(await takeDown(coFounder, blockerId)).toBe(true);
    expect(firstRow(await removalsOf(blockerId)).removed_by_person_id).toBe(coFounder.id);
  });

  it('holds the company’s lock and the topic list’s until the transaction ends', async () => {
    const { founder, blockerId } = await companyWithBlocker();

    const locksHeld = await asPersonInTest(db, founder.id, async (sql) => {
      await sql.query(`select network.take_down_blocker($1::uuid, $2::timestamptz)`, [
        blockerId,
        NOW,
      ]);
      const rows = await sql.query<{ held: number }>(
        `select count(*)::int as held
         from pg_catalog.pg_locks
         where locktype = 'advisory' and pid = pg_backend_pid() and granted`,
      );
      return firstRow(rows).held;
    });

    expect(locksHeld).toBe(2);
  });
});

describe('who may not take a blocker down', () => {
  it('refuses a coach', async () => {
    const { blockerId } = await companyWithBlocker();

    const refusal = await refusalOf(takeDown(coach, blockerId));

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await countAll('network.blockers', 'id = $1', [blockerId])).toBe(1);
  });

  it('refuses a founder who is off the pilot list, for their own company’s blocker', async () => {
    const { company, blockerId } = await companyWithBlocker();
    const offTheList = await insertPerson(db, 'founder', company, { onPilotList: false });

    const refusal = await refusalOf(takeDown(offTheList, blockerId));

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await countAll('network.blockers', 'id = $1', [blockerId])).toBe(1);
  });

  it('answers a founder of another company exactly as for a blocker that does not exist', async () => {
    const { blockerId } = await companyWithBlocker('with_name');
    const { founder: stranger } = await insertCompanyWithFounder(db);

    const forAnothersBlocker = await takeDown(stranger, blockerId);
    const forNoBlocker = await takeDown(stranger, randomUUID());

    expect([forAnothersBlocker, forNoBlocker]).toEqual([false, false]);
    expect(await countAll('network.blockers', 'id = $1', [blockerId])).toBe(1);
    expect(await removalsOf(blockerId)).toEqual([]);
  });

  it('refuses a founder who asks for a closed blocker of their company', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'solved' });

    const refusal = await refusalOf(takeDown(founder, blockerId));

    expect(refusal).toBe('blocker_already_closed');
    expect(await countAll('network.blockers', 'id = $1', [blockerId])).toBe(1);
    expect(await removalsOf(blockerId)).toEqual([]);
  });

  it('gives the jobs no way to call it', async () => {
    const { blockerId } = await companyWithBlocker();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`select network.take_down_blocker($1::uuid, $2::timestamptz)`, [blockerId, NOW]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it.each([
    ['a founder of its company', 'founder'],
    ['a member of staff', 'staff'],
  ] as const)('gives %s no way to delete the blocker row directly', async (_who, role) => {
    const { founder, blockerId } = await companyWithBlocker();
    const person = role === 'founder' ? founder : staff;

    const refusal = await refusalOf(
      asPersonInTest(db, person.id, (sql) =>
        sql.query(`delete from network.blockers where id = $1`, [blockerId]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('Volta staff take down any blocker (I5)', () => {
  it('removes an open blocker of any company', async () => {
    const { company, blockerId } = await companyWithBlocker('volta_only');

    expect(await takeDown(staff, blockerId)).toBe(true);
    expect(await countAll('network.blockers', 'id = $1', [blockerId])).toBe(0);
    expect(await removalsOf(blockerId)).toMatchObject([
      {
        company_id: company.id,
        reason: 'taken_down',
        removed_by_role: 'staff',
        removed_by_person_id: staff.id,
        status_at_removal: 'open',
        sharing_choice: 'volta_only',
      },
    ]);
  });

  it('removes a solved blocker with its outcome, its shared answer and the marks on it', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    await setBlockerStatus(db, founder, {
      blocker_id: blockerId,
      status: 'solved',
      outcome: { what_helped: 'A made-up line that helped.', share_what_helped: true },
    });
    const outcome = firstRow(
      await db.query<{ id: string }>(`select id from network.outcomes where blocker_id = $1`, [
        blockerId,
      ]),
    );
    const reader = await freshHelper();
    await asPersonInTest(db, reader.id, (sql) =>
      sql.query(
        `insert into network.answer_helpful_marks (outcome_id, person_id, marked_at)
         values ($1, $2, $3)`,
        [outcome.id, reader.id, NOW],
      ),
    );

    const removed = await takeDown(staff, blockerId);

    expect(removed).toBe(true);
    expect({
      outcomes: await countAll('network.outcomes', 'blocker_id = $1', [blockerId]),
      sharedAnswers: await countAll('network.shared_answers', 'outcome_id = $1', [outcome.id]),
      marks: await countAll('network.answer_helpful_marks', 'outcome_id = $1', [outcome.id]),
    }).toEqual({ outcomes: 0, sharedAnswers: 0, marks: 0 });
    expect(firstRow(await removalsOf(blockerId)).status_at_removal).toBe('solved');
  });

  it('keeps the founder’s "solved" been-there row: having been through it is theirs', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'solved' });

    await takeDown(staff, blockerId);

    const rows = await db.query<{ source: string; source_blocker_id: string | null }>(
      `select source, source_blocker_id from network.been_there where person_id = $1`,
      [founder.id],
    );
    expect(rows).toEqual([{ source: 'solved', source_blocker_id: null }]);
  });
});

describe('the record of removals', () => {
  it('is readable by Volta staff and by nobody else', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    await takeDown(founder, blockerId);
    const where = 'blocker_id = $1';

    expect({
      staff: await countRowsAs(db, staff, 'network.blocker_removals', where, [blockerId]),
      coach: await countRowsAs(db, coach, 'network.blocker_removals', where, [blockerId]),
      founder: await countRowsAs(db, founder, 'network.blocker_removals', where, [blockerId]),
    }).toEqual({ staff: 1, coach: 0, founder: 0 });
  });

  it.each([
    ['a founder', 'founder'],
    ['a member of staff', 'staff'],
  ] as const)('cannot be written, changed or emptied by %s', async (_who, role) => {
    const { company, founder, blockerId } = await companyWithBlocker();
    await takeDown(founder, blockerId);
    const person = role === 'founder' ? founder : staff;

    const refusals = [
      await refusalOf(
        asPersonInTest(db, person.id, (sql) =>
          sql.query(
            `insert into network.blocker_removals (
               blocker_id, company_id, reason, removed_by_role, removed_by_person_id,
               status_at_removal, sharing_choice, posted_at, removed_at
             )
             values ($1, $2, 'taken_down', 'staff', $3, 'open', 'volta_only', $4, $4)`,
            [randomUUID(), company.id, person.id, NOW],
          ),
        ),
      ),
      await refusalOf(
        asPersonInTest(db, person.id, (sql) =>
          sql.query(`update network.blocker_removals set reason = reason where blocker_id = $1`, [
            blockerId,
          ]),
        ),
      ),
      await refusalOf(
        asPersonInTest(db, person.id, (sql) =>
          sql.query(`delete from network.blocker_removals where blocker_id = $1`, [blockerId]),
        ),
      ),
    ];

    expect(refusals).toEqual([NOT_PERMITTED, NOT_PERMITTED, NOT_PERMITTED]);
  });

  it.each([
    [
      'a job that says it took a blocker down',
      `'taken_down', 'job', null, 'open'`,
      'blocker_removals_reason_matches_role',
    ],
    [
      'a clean-up of a blocker that was solved',
      `'no_longer_priority_expired', 'job', null, 'solved'`,
      'blocker_removals_expired_was_no_longer_priority',
    ],
    [
      'a founder taking down a closed blocker',
      `'taken_down', 'founder', gen_random_uuid(), 'solved'`,
      'blocker_removals_founder_removes_open_only',
    ],
    [
      'a take-down with nobody behind it',
      `'taken_down', 'staff', null, 'open'`,
      'blocker_removals_person_matches_role',
    ],
  ])('refuses a row for %s, even from a job', async (_what, values, constraint) => {
    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        // `values` is one of the literals above, never input.
        sql.query(
          `insert into network.blocker_removals (
             blocker_id, company_id, reason, removed_by_role, removed_by_person_id,
             status_at_removal, sharing_choice, posted_at, removed_at
           )
           values (gen_random_uuid(), gen_random_uuid(), ${values}, 'volta_only', $1, $1)`,
          [NOW],
        ),
      ),
    );

    expect(refusal).toBe(constraint);
  });
});

// ---------------------------------------------------------------------------------------------
// network.close_blocker_as_staff
// ---------------------------------------------------------------------------------------------

describe('Volta staff close an open blocker (I5)', () => {
  it('closes it the one way a blocker closes: by its outcome, with everything that follows', async () => {
    const { founder, blockerId } = await companyWithBlocker('with_name');
    const closedAt = '2026-11-22T09:00:00.000Z';

    const changed = await closeAsStaff(staff, blockerId, 'solved', closedAt);

    expect(changed).toBe(true);
    const blocker = firstRow(
      await db.query<{ status: string; closed_at: Date }>(
        `select status, closed_at from network.blockers where id = $1`,
        [blockerId],
      ),
    );
    expect(blocker).toEqual({ status: 'solved', closed_at: new Date(closedAt) });
    const outcome = await db.query(
      `select final_status, closed_by_role, closed_by_person_id, helped_by_person_id, what_helped,
              is_shared, update_month
       from network.outcomes where blocker_id = $1`,
      [blockerId],
    );
    expect(outcome).toEqual([
      {
        final_status: 'solved',
        closed_by_role: 'staff',
        closed_by_person_id: staff.id,
        helped_by_person_id: null,
        what_helped: null,
        is_shared: false,
        update_month: null,
      },
    ]);
    expect(
      await countAll('network.shared_blockers', 'blocker_id = $1 and is_open', [blockerId]),
    ).toBe(0);
    expect(founder.id).not.toBe(staff.id);
  });

  it('logs the member of staff in both logs', async () => {
    const { blockerId } = await companyWithBlocker();

    await closeAsStaff(staff, blockerId, 'no_longer_priority');

    const sharingLog = await db.query<{ person_id: string }>(
      `select person_id from network.sharing_log where blocker_id = $1 and event = 'taken_down'`,
      [blockerId],
    );
    const statusLog = await db.query<{ status: string; tapped_by_person_id: string }>(
      `select status, tapped_by_person_id from network.blocker_status_log where blocker_id = $1`,
      [blockerId],
    );
    expect(sharingLog).toEqual([{ person_id: staff.id }]);
    expect(statusLog).toEqual([{ status: 'no_longer_priority', tapped_by_person_id: staff.id }]);
  });

  it.each(['solved', 'solved_with_help'])(
    'credits "been through this topic" to the founder who posted it, never to staff (%s)',
    async (finalStatus) => {
      const { founder, blockerId } = await companyWithBlocker();

      await closeAsStaff(staff, blockerId, finalStatus);

      const rows = await db.query<{ person_id: string; source: string; topic_id: string }>(
        `select person_id, source, topic_id from network.been_there where source_blocker_id = $1`,
        [blockerId],
      );
      expect(rows).toEqual([{ person_id: founder.id, source: 'solved', topic_id: topicId }]);
      expect(await countAll('network.been_there', 'person_id = $1', [staff.id])).toBe(0);
    },
  );

  it('credits nobody when it closes as "No longer a priority"', async () => {
    const { blockerId } = await companyWithBlocker();

    await closeAsStaff(staff, blockerId, 'no_longer_priority');

    expect(await countAll('network.been_there', 'source_blocker_id = $1', [blockerId])).toBe(0);
  });

  it('still credits the founder who closed it when a founder closes it', async () => {
    const { company, blockerId } = await companyWithBlocker();
    const coFounder = await insertPerson(db, 'founder', company);

    await setBlockerStatus(db, coFounder, { blocker_id: blockerId, status: 'solved' });

    const rows = await db.query<{ person_id: string }>(
      `select person_id from network.been_there where source_blocker_id = $1`,
      [blockerId],
    );
    const outcome = await db.query<{ closed_by_role: string }>(
      `select closed_by_role from network.outcomes where blocker_id = $1`,
      [blockerId],
    );
    expect(rows).toEqual([{ person_id: coFounder.id }]);
    expect(outcome).toEqual([{ closed_by_role: 'founder' }]);
  });

  it('frees one of the company’s four slots', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    for (let index = 0; index < 3; index += 1) {
      await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    }

    await closeAsStaff(staff, blockerId, 'no_longer_priority');
    const saved = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));

    expect(saved.was_inserted).toBe(true);
  });

  it('holds the company’s lock and the topic list’s until the transaction ends', async () => {
    const { blockerId } = await companyWithBlocker();

    const locksHeld = await asPersonInTest(db, staff.id, async (sql) => {
      await sql.query(
        `select network.close_blocker_as_staff($1::uuid, 'solved', $2::timestamptz)`,
        [blockerId, NOW],
      );
      const rows = await sql.query<{ held: number }>(
        `select count(*)::int as held
         from pg_catalog.pg_locks
         where locktype = 'advisory' and pid = pg_backend_pid() and granted`,
      );
      return firstRow(rows).held;
    });

    expect(locksHeld).toBe(2);
  });
});

describe('what closing as staff refuses', () => {
  it('refuses a coach', async () => {
    const { blockerId } = await companyWithBlocker();

    expect(await refusalOf(closeAsStaff(coach, blockerId, 'solved'))).toBe(NOT_PERMITTED);
    expect(await countAll('network.blockers', `id = $1 and status = 'open'`, [blockerId])).toBe(1);
  });

  it('refuses a founder, for their own company’s blocker too', async () => {
    const { founder, blockerId } = await companyWithBlocker();

    expect(await refusalOf(closeAsStaff(founder, blockerId, 'solved'))).toBe(NOT_PERMITTED);
    expect(await countAll('network.outcomes', 'blocker_id = $1', [blockerId])).toBe(0);
  });

  it('gives the jobs no way to call it', async () => {
    const { blockerId } = await companyWithBlocker();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`select network.close_blocker_as_staff($1::uuid, 'solved', $2::timestamptz)`, [
          blockerId,
          NOW,
        ]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('says blocker_not_found for an id that is no blocker’s, as a founder’s status tap does', async () => {
    expect(await refusalOf(closeAsStaff(staff, randomUUID(), 'solved'))).toBe('blocker_not_found');
  });

  it('refuses a blocker that is already closed with another status', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'solved' });

    const refusal = await refusalOf(closeAsStaff(staff, blockerId, 'no_longer_priority'));

    expect(refusal).toBe('blocker_already_closed');
    expect(await countAll('network.outcomes', 'blocker_id = $1', [blockerId])).toBe(1);
  });

  it('treats the same final status again as a harmless repeat', async () => {
    const { blockerId } = await companyWithBlocker();

    const first = await closeAsStaff(staff, blockerId, 'solved');
    const second = await closeAsStaff(staff, blockerId, 'solved');

    expect([first, second]).toEqual([true, false]);
    expect(await countAll('network.outcomes', 'blocker_id = $1', [blockerId])).toBe(1);
  });

  it.each(['still_stuck', 'open', ''])('refuses the status "%s"', async (status) => {
    const { blockerId } = await companyWithBlocker();

    expect(await refusalOf(closeAsStaff(staff, blockerId, status))).toBe('invalid_payload');
  });

  it('gives staff no way to insert an outcome directly', async () => {
    const { blockerId } = await companyWithBlocker();

    const refusal = await refusalOf(
      asPersonInTest(db, staff.id, (sql) =>
        sql.query(
          `insert into network.outcomes (blocker_id, final_status, closed_by_person_id, closed_at)
           values ($1, 'solved', $2, $3)`,
          [blockerId, staff.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('gives a founder no way to say that staff closed their blocker', async () => {
    const { founder, blockerId } = await companyWithBlocker();

    const refusal = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(
          `insert into network.outcomes (
             blocker_id, final_status, closed_by_person_id, closed_by_role, closed_at
           )
           values ($1, 'solved', $2, 'staff', $3)`,
          [blockerId, founder.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await countAll('network.outcomes', 'blocker_id = $1', [blockerId])).toBe(0);
  });

  it('refuses a staff outcome that carries a "What helped?" line, even from a job', async () => {
    const { blockerId } = await companyWithBlocker();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.outcomes (
             blocker_id, final_status, what_helped, closed_by_person_id, closed_by_role, closed_at
           )
           values ($1, 'solved', 'A line a founder never wrote.', $2, 'staff', $3)`,
          [blockerId, staff.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe('outcomes_staff_close_says_nothing_more');
  });
});

// ---------------------------------------------------------------------------------------------
// network.delete_expired_blockers
// ---------------------------------------------------------------------------------------------

describe('the clean-up of closed blockers (B19)', () => {
  /** A blocker posted and closed long ago with `status`, or left open when `status` is null. */
  async function oldBlocker(
    status: 'solved' | 'solved_with_help' | 'no_longer_priority' | null,
    closedAt: string = LONG_AGO_CLOSED,
  ): Promise<{ founder: TestPerson; blockerId: string; company: TestCompany }> {
    const made = await companyWithBlocker('without_name', LONG_AGO_POSTED);
    if (status !== null) {
      await setBlockerStatus(db, made.founder, { blocker_id: made.blockerId, status }, closedAt);
    }
    return made;
  }

  it('deletes a "No longer a priority" blocker that closed before the cut-off, and records it', async () => {
    const { company, blockerId } = await oldBlocker('no_longer_priority');

    const deleted = await deleteExpired(SIX_MONTHS_AGO);

    expect(deleted).toBeGreaterThanOrEqual(1);
    expect(await countAll('network.blockers', 'id = $1', [blockerId])).toBe(0);
    expect(await countAll('network.outcomes', 'blocker_id = $1', [blockerId])).toBe(0);
    expect(await removalsOf(blockerId)).toEqual([
      {
        blocker_id: blockerId,
        company_id: company.id,
        reason: 'no_longer_priority_expired',
        removed_by_role: 'job',
        removed_by_person_id: null,
        status_at_removal: 'no_longer_priority',
        sharing_choice: 'without_name',
        posted_at: new Date(LONG_AGO_POSTED),
        removed_at: new Date(NOW),
      },
    ]);
  });

  it('takes the replies on such a blocker with it', async () => {
    const { founder, blockerId } = await companyWithBlocker('without_name', LONG_AGO_POSTED);
    const helper = await freshHelper();
    const replyId = await sendReply(db, helper, blockerId, LONG_AGO_POSTED);
    await setBlockerStatus(
      db,
      founder,
      { blocker_id: blockerId, status: 'no_longer_priority' },
      LONG_AGO_CLOSED,
    );

    await deleteExpired(SIX_MONTHS_AGO);

    expect(await countAll('network.replies', 'blocker_id = $1', [blockerId])).toBe(0);
    expect(await countAll('network.reply_texts', 'reply_id = $1', [replyId])).toBe(0);
  });

  it.each(['solved', 'solved_with_help'] as const)(
    'never deletes a %s blocker, however long ago it closed',
    async (status) => {
      const { blockerId } = await oldBlocker(status);

      await deleteExpired(SIX_MONTHS_AGO);

      expect(
        await countAll('network.blockers', 'id = $1 and status = $2', [blockerId, status]),
      ).toBe(1);
      expect(await removalsOf(blockerId)).toEqual([]);
    },
  );

  it('never deletes an open blocker, however long ago it was posted', async () => {
    const { blockerId } = await oldBlocker(null);

    await deleteExpired(SIX_MONTHS_AGO);
    // Even with the widest cut-off a caller can pass: everything closed before now.
    await deleteExpired(NOW);

    expect(await countAll('network.blockers', `id = $1 and status = 'open'`, [blockerId])).toBe(1);
    expect(
      await countAll('network.shared_blockers', 'blocker_id = $1 and is_open', [blockerId]),
    ).toBe(1);
  });

  it('keeps a "No longer a priority" blocker that closed on or after the cut-off', async () => {
    const onTheCutOff = await oldBlocker('no_longer_priority', SIX_MONTHS_AGO);
    const afterIt = await oldBlocker('no_longer_priority', '2026-08-01T12:00:00.000Z');

    await deleteExpired(SIX_MONTHS_AGO);

    expect(
      await countAll('network.blockers', 'id = any($1::uuid[])', [
        [onTheCutOff.blockerId, afterIt.blockerId],
      ]),
    ).toBe(2);
  });

  it('says how many it deleted, and deletes nothing on a second run', async () => {
    await deleteExpired(SIX_MONTHS_AGO);
    await oldBlocker('no_longer_priority');
    await oldBlocker('no_longer_priority');
    await oldBlocker('solved');

    const first = await deleteExpired(SIX_MONTHS_AGO);
    const second = await deleteExpired(SIX_MONTHS_AGO);

    expect([first, second]).toEqual([2, 0]);
  });

  it('refuses a cut-off that is later than now, and a missing one', async () => {
    const later = await refusalOf(deleteExpired('2026-11-21T00:00:00.000Z', NOW));
    const missing = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`select network.delete_expired_blockers(null, $1::timestamptz)`, [NOW]),
      ),
    );

    expect([later, missing]).toEqual(['invalid_payload', 'invalid_payload']);
  });

  it.each([
    ['a member of staff', 'staff'],
    ['a founder', 'founder'],
  ] as const)('cannot be run by %s', async (_who, role) => {
    const { founder } = await insertCompanyWithFounder(db);
    const person = role === 'founder' ? founder : staff;

    const refusal = await refusalOf(
      asPersonInTest(db, person.id, (sql) =>
        sql.query(`select network.delete_expired_blockers($1::timestamptz, $2::timestamptz)`, [
          SIX_MONTHS_AGO,
          NOW,
        ]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('holds the topic list’s lock while it deletes, as a merge of a topic does', async () => {
    const lockIsHeld = await asServiceInTest(db, async (sql) => {
      await sql.query(`select network.delete_expired_blockers($1::timestamptz, $2::timestamptz)`, [
        SIX_MONTHS_AGO,
        NOW,
      ]);
      const rows = await sql.query<{ held: boolean }>(
        `select exists (
           select 1
           from pg_catalog.pg_locks l
           where l.locktype = 'advisory'
             and l.pid = pg_backend_pid()
             and l.granted
             and ((l.classid::bigint << 32) | l.objid::bigint)
               = hashtextextended('network.topics.add', 0)
         ) as held`,
      );
      return firstRow(rows).held;
    });

    expect(lockIsHeld).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// network.job_runs
// ---------------------------------------------------------------------------------------------

describe('the record of job runs', () => {
  it.each(['blocker_cleanup', 'staff_weekly_summary'])('accepts a run of %s', async (jobName) => {
    const rows = await asServiceInTest(db, (sql) =>
      sql.query<{ job_name: string }>(
        `insert into network.job_runs (job_name, started_at) values ($1, $2) returning job_name`,
        [jobName, NOW],
      ),
    );

    expect(rows).toEqual([{ job_name: jobName }]);
  });

  it('still refuses a job name it does not know', async () => {
    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`insert into network.job_runs (job_name, started_at) values ('tidy_up', $1)`, [
          NOW,
        ]),
      ),
    );

    expect(refusal).toBe('job_runs_job_name_is_known');
  });
});
