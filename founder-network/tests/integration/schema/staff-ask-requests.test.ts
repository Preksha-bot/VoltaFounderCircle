/**
 * Migration 0021: Volta staff name whom to ask about a blocker (ASSUMPTIONS E14). Each rule the
 * database keeps has a test that tries to break it:
 *
 *   network.staff_ask_requests     who may name whom, for which blocker; who reads it; what may
 *                                  change afterwards; what happens when the blocker ends
 *   network.asks.picked_by         a staff-picked ask needs the waiting name, and uses it up;
 *                                  while a name waits no other ask is saved about the blocker
 *   network.staff_ask_candidates   who can be named, for staff only
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database } from '@/db/types';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  countRows,
  countRowsAs,
  firstRow,
  insertCompanyWithFounder,
  insertPerson,
  insertTopic,
  newBlockerPayload,
  NOT_PERMITTED,
  NOW,
  postBlocker,
  refusalOf,
  setBlockerStatus,
  type SharingChoice,
  type TestCompany,
  type TestPerson,
} from './schema-fixtures';

/** A later weekly run than `NOW`: the Tuesday after, at the digest's hour. */
const NEXT_RUN = '2026-11-24T13:00:00.000Z';
const NEXT_RUN_WEEK = '2026-W48';

let db: Database;
let topicId: string;
let staff: TestPerson;
let otherStaff: TestPerson;
let coach: TestPerson;

beforeAll(async () => {
  db = await createTestDatabase();
  topicId = await insertTopic(db);
  staff = await insertPerson(db, 'staff');
  otherStaff = await insertPerson(db, 'staff');
  coach = await insertPerson(db, 'coach');
});

afterAll(async () => {
  await db.close();
});

/** A fresh company with one founder and one open blocker. */
async function companyWithBlocker(
  sharingChoice: SharingChoice = 'without_name',
): Promise<{ company: TestCompany; founder: TestPerson; blockerId: string }> {
  const { company, founder } = await insertCompanyWithFounder(db);
  const saved = await postBlocker(db, founder, newBlockerPayload(topicId, sharingChoice));
  return { company, founder, blockerId: saved.blocker_id };
}

/** A founder of another company who has the network. They have been through nothing. */
async function freshFounder(): Promise<TestPerson> {
  return (await insertCompanyWithFounder(db)).founder;
}

/** Names `helper` for `blockerId` as `person`, the way the app's one statement does. */
function nameFounder(
  person: TestPerson,
  blockerId: string,
  helperId: string,
  requestedBy: string = person.id,
): Promise<unknown> {
  return asPersonInTest(db, person.id, (sql) =>
    sql.query(
      `insert into network.staff_ask_requests
         (blocker_id, helper_id, requested_by_person_id, requested_at)
       values ($1, $2, $3, $4)`,
      [blockerId, helperId, requestedBy, NOW],
    ),
  );
}

/** Saves an ask as the weekly job does. */
function saveAsk(
  blockerId: string,
  helperId: string,
  pickedBy: string,
  askedAt: string = NEXT_RUN,
): Promise<unknown> {
  return asServiceInTest(db, (sql) =>
    sql.query(
      `insert into network.asks (blocker_id, helper_id, week, asked_at, picked_by)
       values ($1, $2, $3, $4, $5)`,
      [blockerId, helperId, NEXT_RUN_WEEK, askedAt, pickedBy],
    ),
  );
}

interface RequestRow {
  helper_id: string;
  requested_by_person_id: string;
  requested_at: Date;
  state: string;
  sent_at: Date | null;
  last_not_sent_reason: string | null;
  last_not_sent_at: Date | null;
}

/** Reads the requests of one blocker with no role set: what is really in the table. */
function requestsOf(blockerId: string): Promise<RequestRow[]> {
  return db.query<RequestRow>(
    `select helper_id, requested_by_person_id, requested_at, state, sent_at,
            last_not_sent_reason, last_not_sent_at
     from network.staff_ask_requests
     where blocker_id = $1`,
    [blockerId],
  );
}

/** A blocker with a name waiting on it. */
async function blockerWithName(): Promise<{
  founder: TestPerson;
  blockerId: string;
  helper: TestPerson;
}> {
  const { founder, blockerId } = await companyWithBlocker();
  const helper = await freshFounder();
  await nameFounder(staff, blockerId, helper.id);
  return { founder, blockerId, helper };
}

// ---------------------------------------------------------------------------------------------
// Who may name whom
// ---------------------------------------------------------------------------------------------

describe('Volta staff name a founder to ask about a blocker (E14)', () => {
  it('saves the name as waiting, for a founder who has been through nothing', async () => {
    const { blockerId } = await companyWithBlocker('with_name');
    const helper = await freshFounder();

    await nameFounder(staff, blockerId, helper.id);

    expect(await requestsOf(blockerId)).toEqual([
      {
        helper_id: helper.id,
        requested_by_person_id: staff.id,
        requested_at: new Date(NOW),
        state: 'waiting',
        sent_at: null,
        last_not_sent_reason: null,
        last_not_sent_at: null,
      },
    ]);
    expect(await countRows(db, 'network.been_there', 'person_id = $1', [helper.id])).toBe(0);
  });

  it('keeps one name per blocker: a second name is refused until the first is cleared', async () => {
    const { blockerId, helper } = await blockerWithName();
    const second = await freshFounder();

    const refusal = await refusalOf(nameFounder(staff, blockerId, second.id));

    expect(refusal).toBe('staff_ask_requests_one_per_blocker');
    expect((await requestsOf(blockerId)).map((row) => row.helper_id)).toEqual([helper.id]);
  });

  it('has no column that could hold a word of the blocker or a name', async () => {
    const columns = await db.query<{ column_name: string; data_type: string }>(
      `select column_name::text, data_type::text
       from information_schema.columns
       where table_schema = 'network' and table_name = 'staff_ask_requests'
       order by column_name`,
    );

    // The two text columns are closed sets, each with a check constraint.
    expect(columns).toEqual([
      { column_name: 'blocker_id', data_type: 'uuid' },
      { column_name: 'created_at', data_type: 'timestamp with time zone' },
      { column_name: 'helper_id', data_type: 'uuid' },
      { column_name: 'id', data_type: 'uuid' },
      { column_name: 'last_not_sent_at', data_type: 'timestamp with time zone' },
      { column_name: 'last_not_sent_reason', data_type: 'text' },
      { column_name: 'requested_at', data_type: 'timestamp with time zone' },
      { column_name: 'requested_by_person_id', data_type: 'uuid' },
      { column_name: 'sent_at', data_type: 'timestamp with time zone' },
      { column_name: 'state', data_type: 'text' },
    ]);
  });
});

describe('who may not name a founder', () => {
  it('refuses a coach', async () => {
    const { blockerId } = await companyWithBlocker();
    const helper = await freshFounder();

    const refusal = await refusalOf(nameFounder(coach, blockerId, helper.id));

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await requestsOf(blockerId)).toEqual([]);
  });

  it('refuses a founder: the one who posted the blocker, and one who would name themselves', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    const helper = await freshFounder();

    const byTheAsker = await refusalOf(nameFounder(founder, blockerId, helper.id));
    const byTheHelper = await refusalOf(nameFounder(helper, blockerId, helper.id));

    expect([byTheAsker, byTheHelper]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
    expect(await requestsOf(blockerId)).toEqual([]);
  });

  it('refuses the jobs: no job names a founder', async () => {
    const { blockerId } = await companyWithBlocker();
    const helper = await freshFounder();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.staff_ask_requests
             (blocker_id, helper_id, requested_by_person_id, requested_at)
           values ($1, $2, $3, $4)`,
          [blockerId, helper.id, staff.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await requestsOf(blockerId)).toEqual([]);
  });

  it('refuses staff who name a founder in a colleague’s name', async () => {
    const { blockerId } = await companyWithBlocker();
    const helper = await freshFounder();

    const refusal = await refusalOf(nameFounder(staff, blockerId, helper.id, otherStaff.id));

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('tells a coach nothing about a blocker: the same refusal for one that does not exist', async () => {
    const helper = await freshFounder();

    const refusal = await refusalOf(nameFounder(coach, randomUUID(), helper.id));

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('gives a person no way to set the state or the "sent" time when naming', async () => {
    const { blockerId } = await companyWithBlocker();
    const helper = await freshFounder();

    const refusal = await refusalOf(
      asPersonInTest(db, staff.id, (sql) =>
        sql.query(
          `insert into network.staff_ask_requests
             (blocker_id, helper_id, requested_by_person_id, requested_at, state, sent_at)
           values ($1, $2, $3, $4, 'sent', $4)`,
          [blockerId, helper.id, staff.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('which blocker can have a name (E9)', () => {
  it('refuses an Only Volta blocker', async () => {
    const { blockerId } = await companyWithBlocker('volta_only');
    const helper = await freshFounder();

    const refusal = await refusalOf(nameFounder(staff, blockerId, helper.id));

    expect(refusal).toBe('staff_ask_needs_an_open_shared_blocker');
  });

  it('refuses a closed blocker, and a blocker that does not exist', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'solved' });
    const helper = await freshFounder();

    const closed = await refusalOf(nameFounder(staff, blockerId, helper.id));
    const unknown = await refusalOf(nameFounder(staff, randomUUID(), helper.id));

    expect([closed, unknown]).toEqual([
      'staff_ask_needs_an_open_shared_blocker',
      'staff_ask_needs_an_open_shared_blocker',
    ]);
  });
});

describe('which founder can be named', () => {
  it('refuses the founder who posted the blocker, and a co-founder (spec 06 M3)', async () => {
    const { company, founder, blockerId } = await companyWithBlocker();
    const coFounder = await insertPerson(db, 'founder', company);

    const theAsker = await refusalOf(nameFounder(staff, blockerId, founder.id));
    const theirCoFounder = await refusalOf(nameFounder(staff, blockerId, coFounder.id));

    expect([theAsker, theirCoFounder]).toEqual([
      'staff_ask_helper_is_own_company',
      'staff_ask_helper_is_own_company',
    ]);
  });

  it('refuses a founder who is off the pilot list (I3)', async () => {
    const { blockerId } = await companyWithBlocker();
    const { company } = await insertCompanyWithFounder(db);
    const offTheList = await insertPerson(db, 'founder', company, { onPilotList: false });

    const refusal = await refusalOf(nameFounder(staff, blockerId, offTheList.id));

    expect(refusal).toBe('staff_ask_helper_has_no_network');
  });

  it('refuses a coach, a member of staff and a person the OS does not know', async () => {
    const { blockerId } = await companyWithBlocker();

    const refusals = [
      await refusalOf(nameFounder(staff, blockerId, coach.id)),
      await refusalOf(nameFounder(staff, blockerId, otherStaff.id)),
      await refusalOf(nameFounder(staff, blockerId, randomUUID())),
    ];

    expect(refusals).toEqual([
      'staff_ask_helper_not_a_founder',
      'staff_ask_helper_not_a_founder',
      'staff_ask_helper_not_a_founder',
    ]);
  });

  it('refuses a founder who was already asked about this blocker, whatever they answered (E4)', async () => {
    const { blockerId } = await companyWithBlocker();
    const helper = await freshFounder();
    await saveAsk(blockerId, helper.id, 'rule', NOW);

    const refusal = await refusalOf(nameFounder(staff, blockerId, helper.id));

    expect(refusal).toBe('staff_ask_helper_already_asked');
  });
});

// ---------------------------------------------------------------------------------------------
// Who reads a name, and who clears it
// ---------------------------------------------------------------------------------------------

describe('who reads a name (spec 03 R15: an asker never learns who was asked)', () => {
  it('shows it to Volta staff and to nobody else: not the asker, not the named founder, not a coach', async () => {
    const { founder, blockerId, helper } = await blockerWithName();
    const where = 'blocker_id = $1';

    const seen = {
      staff: await countRowsAs(db, staff, 'network.staff_ask_requests', where, [blockerId]),
      colleague: await countRowsAs(db, otherStaff, 'network.staff_ask_requests', where, [
        blockerId,
      ]),
      asker: await countRowsAs(db, founder, 'network.staff_ask_requests', where, [blockerId]),
      named: await countRowsAs(db, helper, 'network.staff_ask_requests', where, [blockerId]),
      coach: await countRowsAs(db, coach, 'network.staff_ask_requests', where, [blockerId]),
    };

    expect(seen).toEqual({ staff: 1, colleague: 1, asker: 0, named: 0, coach: 0 });
  });
});

describe('clearing a name', () => {
  it('lets staff clear it, a colleague’s name included', async () => {
    const { blockerId } = await blockerWithName();

    await asPersonInTest(db, otherStaff.id, (sql) =>
      sql.query(`delete from network.staff_ask_requests where blocker_id = $1`, [blockerId]),
    );

    expect(await requestsOf(blockerId)).toEqual([]);
  });

  it('leaves the name in place when a coach, the asker or the named founder tries', async () => {
    const { founder, blockerId, helper } = await blockerWithName();

    for (const person of [coach, founder, helper]) {
      await asPersonInTest(db, person.id, (sql) =>
        sql.query(`delete from network.staff_ask_requests where blocker_id = $1`, [blockerId]),
      );
    }

    expect(await requestsOf(blockerId)).toHaveLength(1);
  });

  it('gives staff no way to change a name: it is cleared and named again', async () => {
    const { blockerId } = await blockerWithName();
    const other = await freshFounder();

    const refusal = await refusalOf(
      asPersonInTest(db, staff.id, (sql) =>
        sql.query(`update network.staff_ask_requests set helper_id = $2 where blocker_id = $1`, [
          blockerId,
          other.id,
        ]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

// ---------------------------------------------------------------------------------------------
// What the weekly job may do with a name
// ---------------------------------------------------------------------------------------------

describe('what the weekly job may change on a name', () => {
  it('records why a waiting name could not be sent, and when', async () => {
    const { blockerId } = await blockerWithName();

    await asServiceInTest(db, (sql) =>
      sql.query(
        `update network.staff_ask_requests
         set last_not_sent_reason = 'asks_switched_off', last_not_sent_at = $2
         where blocker_id = $1`,
        [blockerId, NEXT_RUN],
      ),
    );

    expect(firstRow(await requestsOf(blockerId))).toMatchObject({
      state: 'waiting',
      last_not_sent_reason: 'asks_switched_off',
      last_not_sent_at: new Date(NEXT_RUN),
    });
  });

  it('refuses a reason that is not one of the closed set, and a reason without its time', async () => {
    const { blockerId } = await blockerWithName();

    const unknownReason = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `update network.staff_ask_requests
           set last_not_sent_reason = 'on holiday', last_not_sent_at = $2
           where blocker_id = $1`,
          [blockerId, NEXT_RUN],
        ),
      ),
    );
    const noTime = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `update network.staff_ask_requests set last_not_sent_reason = 'same_company'
           where blocker_id = $1`,
          [blockerId],
        ),
      ),
    );

    expect(unknownReason).toBe('staff_ask_requests_not_sent_reason_is_known');
    expect(noTime).toBe('staff_ask_requests_not_sent_reason_has_its_time');
  });

  it('cannot name another founder or move the name to another blocker', async () => {
    const { blockerId } = await blockerWithName();
    const other = await freshFounder();
    const elsewhere = await companyWithBlocker();

    const anotherFounder = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.staff_ask_requests set helper_id = $2 where blocker_id = $1`, [
          blockerId,
          other.id,
        ]),
      ),
    );
    const anotherBlocker = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.staff_ask_requests set blocker_id = $2 where blocker_id = $1`, [
          blockerId,
          elsewhere.blockerId,
        ]),
      ),
    );

    expect([anotherFounder, anotherBlocker]).toEqual([
      'staff_ask_request_is_locked',
      'staff_ask_request_is_locked',
    ]);
  });

  it('cannot mark a name sent without the time it was sent', async () => {
    const { blockerId } = await blockerWithName();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.staff_ask_requests set state = 'sent' where blocker_id = $1`, [
          blockerId,
        ]),
      ),
    );

    expect(refusal).toBe('staff_ask_requests_sent_at_matches_state');
  });
});

describe('a staff-picked ask (network.asks.picked_by)', () => {
  it('is saved for the named founder and uses the name up, with the ask’s own time', async () => {
    const { blockerId, helper } = await blockerWithName();
    await asServiceInTest(db, (sql) =>
      sql.query(
        `update network.staff_ask_requests
         set last_not_sent_reason = 'had_this_weeks_email', last_not_sent_at = $2
         where blocker_id = $1`,
        [blockerId, NOW],
      ),
    );

    await saveAsk(blockerId, helper.id, 'staff');

    const asks = await db.query<{ picked_by: string; asks_sent_count: number }>(
      `select a.picked_by, b.asks_sent_count
       from network.asks a join network.blockers b on b.id = a.blocker_id
       where a.blocker_id = $1`,
      [blockerId],
    );
    expect(asks).toEqual([{ picked_by: 'staff', asks_sent_count: 1 }]);
    expect(firstRow(await requestsOf(blockerId))).toMatchObject({
      state: 'sent',
      sent_at: new Date(NEXT_RUN),
      last_not_sent_reason: null,
      last_not_sent_at: null,
    });
  });

  it('cannot be saved for a founder staff did not name', async () => {
    const { blockerId } = await blockerWithName();
    const notNamed = await freshFounder();
    const noName = await companyWithBlocker();

    const anotherFounder = await refusalOf(saveAsk(blockerId, notNamed.id, 'staff'));
    const nobodyNamed = await refusalOf(saveAsk(noName.blockerId, notNamed.id, 'staff'));

    expect([anotherFounder, nobodyNamed]).toEqual([
      'staff_ask_needs_a_waiting_request',
      'staff_ask_needs_a_waiting_request',
    ]);
    expect(firstRow(await requestsOf(blockerId)).state).toBe('waiting');
  });

  it('cannot be saved twice from one name: once sent, the name is used up', async () => {
    const { blockerId, helper } = await blockerWithName();
    await saveAsk(blockerId, helper.id, 'staff');

    const refusal = await refusalOf(saveAsk(blockerId, helper.id, 'staff'));

    expect(refusal).toBe('staff_ask_needs_a_waiting_request');
  });

  it('keeps who picked the helper for good, and takes only the two known words', async () => {
    const { blockerId, helper } = await blockerWithName();
    await saveAsk(blockerId, helper.id, 'staff');
    const noName = await companyWithBlocker();
    const other = await freshFounder();

    const changed = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.asks set picked_by = 'rule' where blocker_id = $1`, [blockerId]),
      ),
    );
    const unknownWord = await refusalOf(saveAsk(noName.blockerId, other.id, 'laura'));

    expect(changed).toBe('ask_is_locked');
    expect(unknownWord).toBe('asks_picked_by_is_known');
  });

  it('marks an ask saved without the column as picked by the rule', async () => {
    const { blockerId } = await companyWithBlocker();
    const helper = await freshFounder();

    await asServiceInTest(db, (sql) =>
      sql.query(
        `insert into network.asks (blocker_id, helper_id, week, asked_at)
         values ($1, $2, $3, $4)`,
        [blockerId, helper.id, NEXT_RUN_WEEK, NEXT_RUN],
      ),
    );

    const rows = await db.query<{ picked_by: string }>(
      `select picked_by from network.asks where blocker_id = $1`,
      [blockerId],
    );
    expect(rows).toEqual([{ picked_by: 'rule' }]);
  });

  it('gives a signed-in person no way to write who picked the helper, or what a run did with a name', async () => {
    const settable = await db.query<{ column_name: string; privilege: string }>(
      `select fact.table_name || '.' || fact.column_name as column_name, privilege.name as privilege
       from (values
              ('asks', 'picked_by'),
              ('staff_ask_requests', 'state'), ('staff_ask_requests', 'sent_at'),
              ('staff_ask_requests', 'last_not_sent_reason'),
              ('staff_ask_requests', 'last_not_sent_at'),
              ('staff_ask_requests', 'helper_id'), ('staff_ask_requests', 'blocker_id')
            ) as fact (table_name, column_name)
       cross join unnest(array['insert', 'update']) as privilege (name)
       where has_column_privilege(
               'authenticated', 'network.' || fact.table_name, fact.column_name, privilege.name
             )
       order by 1, 2`,
    );

    // Staff name a founder for a blocker (insert); nothing of a name is ever updated by a person.
    expect(settable).toEqual([
      { column_name: 'staff_ask_requests.blocker_id', privilege: 'insert' },
      { column_name: 'staff_ask_requests.helper_id', privilege: 'insert' },
    ]);
  });

  it('lets a sent name be changed by nobody, the jobs included', async () => {
    const { blockerId, helper } = await blockerWithName();
    await saveAsk(blockerId, helper.id, 'staff');

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `update network.staff_ask_requests
           set state = 'waiting', sent_at = null where blocker_id = $1`,
          [blockerId],
        ),
      ),
    );

    expect(refusal).toBe('staff_ask_already_sent');
  });
});

describe('while a name is waiting, the automatic match is off for the blocker', () => {
  it('refuses a rule-picked ask about it, for the named founder and for anyone else', async () => {
    const { blockerId, helper } = await blockerWithName();
    const matched = await freshFounder();

    const someoneElse = await refusalOf(saveAsk(blockerId, matched.id, 'rule'));
    const theNamedFounder = await refusalOf(saveAsk(blockerId, helper.id, 'rule'));

    expect([someoneElse, theNamedFounder]).toEqual([
      'ask_waits_for_the_staff_pick',
      'ask_waits_for_the_staff_pick',
    ]);
    expect(await countRows(db, 'network.asks', 'blocker_id = $1', [blockerId])).toBe(0);
  });

  it('takes a rule-picked ask again once the name is sent, and once it is cleared', async () => {
    const sent = await blockerWithName();
    await saveAsk(sent.blockerId, sent.helper.id, 'staff');
    const cleared = await blockerWithName();
    await asPersonInTest(db, staff.id, (sql) =>
      sql.query(`delete from network.staff_ask_requests where blocker_id = $1`, [
        cleared.blockerId,
      ]),
    );
    const matched = await freshFounder();

    await saveAsk(sent.blockerId, matched.id, 'rule');
    await saveAsk(cleared.blockerId, matched.id, 'rule');

    expect(await countRows(db, 'network.asks', 'blocker_id = $1', [sent.blockerId])).toBe(2);
    expect(await countRows(db, 'network.asks', 'blocker_id = $1', [cleared.blockerId])).toBe(1);
  });

  it('leaves other blockers alone: a name on one blocker holds back no ask about another', async () => {
    await blockerWithName();
    const { blockerId } = await companyWithBlocker();
    const matched = await freshFounder();

    await saveAsk(blockerId, matched.id, 'rule');

    expect(await countRows(db, 'network.asks', 'blocker_id = $1', [blockerId])).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
// When the blocker ends
// ---------------------------------------------------------------------------------------------

describe('when the blocker ends', () => {
  it('drops a waiting name when a founder closes the blocker', async () => {
    const { founder, blockerId } = await blockerWithName();

    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'no_longer_priority' });

    expect(await requestsOf(blockerId)).toEqual([]);
  });

  it('drops a waiting name when Volta staff close the blocker', async () => {
    const { blockerId } = await blockerWithName();

    await asPersonInTest(db, staff.id, (sql) =>
      sql.query(`select network.close_blocker_as_staff($1::uuid, 'solved', $2::timestamptz)`, [
        blockerId,
        NOW,
      ]),
    );

    expect(await requestsOf(blockerId)).toEqual([]);
  });

  it('keeps a "Still stuck" blocker’s name: the blocker has not ended', async () => {
    const { founder, blockerId } = await blockerWithName();

    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'still_stuck' });

    expect(await requestsOf(blockerId)).toHaveLength(1);
  });

  it('keeps a name that was sent when the blocker closes: the record of who was asked', async () => {
    const { founder, blockerId, helper } = await blockerWithName();
    await saveAsk(blockerId, helper.id, 'staff');

    await setBlockerStatus(db, founder, { blocker_id: blockerId, status: 'solved' });

    expect((await requestsOf(blockerId)).map((row) => row.state)).toEqual(['sent']);
  });

  it('removes the name, waiting or sent, with a blocker that is taken down', async () => {
    const waiting = await blockerWithName();
    const sent = await blockerWithName();
    await saveAsk(sent.blockerId, sent.helper.id, 'staff');

    for (const blockerId of [waiting.blockerId, sent.blockerId]) {
      await asPersonInTest(db, staff.id, (sql) =>
        sql.query(`select network.take_down_blocker($1::uuid, $2::timestamptz)`, [blockerId, NOW]),
      );
    }

    expect(await requestsOf(waiting.blockerId)).toEqual([]);
    expect(await requestsOf(sent.blockerId)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// network.staff_ask_candidates
// ---------------------------------------------------------------------------------------------

describe('who can be named for a blocker (network.staff_ask_candidates)', () => {
  /** Calls the function as `person` and returns the ids it lists. */
  async function candidatesFor(person: TestPerson, blockerId: string): Promise<string[]> {
    const rows = await asPersonInTest(db, person.id, (sql) =>
      sql.query<{ person_id: string }>(
        `select c.person_id from network.staff_ask_candidates($1::uuid) c`,
        [blockerId],
      ),
    );
    return rows.map((row) => row.person_id);
  }

  it('lists every founder who has the network and is not of the blocker’s company, with their company', async () => {
    const { company, founder, blockerId } = await companyWithBlocker();
    const coFounder = await insertPerson(db, 'founder', company);
    const other = await insertCompanyWithFounder(db);
    const offTheList = await insertPerson(db, 'founder', other.company, { onPilotList: false });

    const rows = await asPersonInTest(db, staff.id, (sql) =>
      sql.query<{ person_id: string; company_id: string }>(
        `select c.person_id, c.company_id from network.staff_ask_candidates($1::uuid) c`,
        [blockerId],
      ),
    );

    const ids = rows.map((row) => row.person_id);
    expect(rows).toContainEqual({ person_id: other.founder.id, company_id: other.company.id });
    expect(ids).not.toContain(founder.id);
    expect(ids).not.toContain(coFounder.id);
    expect(ids).not.toContain(offTheList.id);
    expect(ids).not.toContain(coach.id);
    expect(ids).not.toContain(staff.id);
  });

  it('lists nobody for a coach, a founder or the jobs', async () => {
    const { founder, blockerId } = await companyWithBlocker();
    await freshFounder();

    const forTheJobs = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`select c.person_id from network.staff_ask_candidates($1::uuid) c`, [blockerId]),
      ),
    );

    expect(await candidatesFor(coach, blockerId)).toEqual([]);
    expect(await candidatesFor(founder, blockerId)).toEqual([]);
    // The jobs are not granted the function at all.
    expect(forTheJobs).toBe(NOT_PERMITTED);
  });

  it('lists nobody for a blocker that cannot have a name: Only Volta, closed, or unknown', async () => {
    const onlyVolta = await companyWithBlocker('volta_only');
    const closed = await companyWithBlocker();
    await setBlockerStatus(db, closed.founder, { blocker_id: closed.blockerId, status: 'solved' });
    await freshFounder();

    expect(await candidatesFor(staff, onlyVolta.blockerId)).toEqual([]);
    expect(await candidatesFor(staff, closed.blockerId)).toEqual([]);
    expect(await candidatesFor(staff, randomUUID())).toEqual([]);
  });
});
