/**
 * The two blocker rules the database enforces whatever the app does:
 *
 *   B12 / privacy rule 3   once posted, a blocker's wording, headline, topic and audience never
 *                          change, for anyone: not the founder, not the jobs, not the owner.
 *   B10                    a company has at most 4 open blockers, and two saves at once cannot
 *                          slip a fifth in.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database } from '@/db/types';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  countRows,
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
  submitUpdate,
  TODAY,
  type SharingChoice,
  type TestCompany,
  type TestPerson,
} from './schema-fixtures';

let db: Database;
let topicId: string;
let otherTopicId: string;

beforeAll(async () => {
  db = await createTestDatabase();
  topicId = await insertTopic(db);
  otherTopicId = await insertTopic(db);
});

afterAll(async () => {
  await db.close();
});

/** A fresh company with one founder and `count` open blockers (at least one). */
async function companyWithOpenBlockers(
  count: number,
  sharingChoice: SharingChoice = 'without_name',
): Promise<{ company: TestCompany; founder: TestPerson; firstBlockerId: string }> {
  const { company, founder } = await insertCompanyWithFounder(db);
  const blockerIds: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const saved = await postBlocker(db, founder, newBlockerPayload(topicId, sharingChoice));
    blockerIds.push(saved.blocker_id);
  }
  return { company, founder, firstBlockerId: firstRow(blockerIds) };
}

/** The ways a posted blocker might be edited. Every one must be refused. */
const LOCKED_CHANGES: ReadonlyArray<readonly [what: string, setClause: string]> = [
  ['wording', `wording = 'Reworded after posting'`],
  ['headline', `headline = 'A new headline'`],
  ['original text', `original_text = 'Something else entirely'`],
  ['"Would help" line', `would_help = 'a different ask'`],
  ['"We took out" list', `removed_items = '{}'`],
  ['topic', `topic_id = $2`],
  ['sharing choice', `sharing_choice = 'with_name'`],
  ['company', `company_id = gen_random_uuid()`],
];

describe('the lock on a posted blocker (B12)', () => {
  it.each(LOCKED_CHANGES)(
    'refuses a change to the %s, even by the jobs',
    async (_what, setClause) => {
      const { firstBlockerId } = await companyWithOpenBlockers(1);
      const params = setClause.includes('$2') ? [firstBlockerId, otherTopicId] : [firstBlockerId];

      const refusal = await refusalOf(
        asServiceInTest(db, (sql) =>
          sql.query(`update network.blockers set ${setClause} where id = $1`, params),
        ),
      );

      expect(refusal).toBe('blocker_is_locked');
    },
  );

  it('refuses the same changes by the database owner, with no role set at all', async () => {
    const { firstBlockerId } = await companyWithOpenBlockers(1);

    const refusal = await refusalOf(
      db.query(`update network.blockers set sharing_choice = 'with_name' where id = $1`, [
        firstBlockerId,
      ]),
    );

    expect(refusal).toBe('blocker_is_locked');
  });

  it.each(['wording', 'topic_id', 'sharing_choice', 'status'])(
    'gives a signed-in founder no way to update %s on their own blocker',
    async (column) => {
      const { founder, firstBlockerId } = await companyWithOpenBlockers(1);

      const refusal = await refusalOf(
        asPersonInTest(db, founder.id, (sql) =>
          sql.query(`update network.blockers set ${column} = ${column} where id = $1`, [
            firstBlockerId,
          ]),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
    },
  );

  it('keeps a Volta-only blocker Volta-only: it cannot be shared later', async () => {
    const { firstBlockerId } = await companyWithOpenBlockers(1, 'volta_only');

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.blockers set sharing_choice = 'without_name' where id = $1`, [
          firstBlockerId,
        ]),
      ),
    );

    expect(refusal).toBe('blocker_is_locked');
  });

  it('locks the shared part too: its words and name cannot be changed by anyone', async () => {
    const { firstBlockerId } = await companyWithOpenBlockers(1);

    const rewording = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.shared_blockers set wording = 'Changed' where blocker_id = $1`, [
          firstBlockerId,
        ]),
      ),
    );
    const naming = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `update network.shared_blockers
           set shown_name = 'Someone Else', shown_company = 'Another Company'
           where blocker_id = $1`,
          [firstBlockerId],
        ),
      ),
    );

    expect([rewording, naming]).toEqual(['shared_blocker_is_locked', 'shared_blocker_is_locked']);
  });

  it('gives a founder no way to write a shared row themselves', async () => {
    const { founder, firstBlockerId } = await companyWithOpenBlockers(1, 'volta_only');

    const refusal = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(
          `insert into network.shared_blockers (blocker_id, headline, wording, topic_id, shared_on)
           values ($1, 'headline', 'wording', $2, $3)`,
          [firstBlockerId, topicId, TODAY],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('does not reopen a closed blocker, and does not put it back on the board', async () => {
    const { founder, firstBlockerId } = await companyWithOpenBlockers(1);
    await setBlockerStatus(db, founder, { blocker_id: firstBlockerId, status: 'solved' });

    const reopening = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.blockers set status = 'open', closed_at = null where id = $1`, [
          firstBlockerId,
        ]),
      ),
    );
    const reboarding = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.shared_blockers set is_open = true where blocker_id = $1`, [
          firstBlockerId,
        ]),
      ),
    );

    expect([reopening, reboarding]).toEqual(['blocker_already_closed', 'shared_blocker_is_locked']);
  });

  it('still lets the count of asks change, which is not part of what was posted', async () => {
    const { firstBlockerId } = await companyWithOpenBlockers(1);
    const { founder: helper } = await insertCompanyWithFounder(db);

    await asServiceInTest(db, (sql) =>
      sql.query(
        `insert into network.asks (blocker_id, helper_id, week, asked_at)
         values ($1, $2, '2026-W47', $3)`,
        [firstBlockerId, helper.id, NOW],
      ),
    );
    const rows = await db.query<{ asks_sent_count: number }>(
      `select asks_sent_count from network.blockers where id = $1`,
      [firstBlockerId],
    );

    expect(rows).toEqual([{ asks_sent_count: 1 }]);
  });

  it('logs the sharing choice once, and refuses a second one', async () => {
    const { founder, firstBlockerId } = await companyWithOpenBlockers(1);

    const logged = await asServiceInTest(db, (sql) =>
      sql.query<{ event: string; sharing_choice: string; person_id: string }>(
        `select event, sharing_choice, person_id from network.sharing_log where blocker_id = $1`,
        [firstBlockerId],
      ),
    );
    const secondChoice = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.sharing_log (blocker_id, person_id, event, sharing_choice, logged_at)
           values ($1, $2, 'choice_made', 'with_name', $3)`,
          [firstBlockerId, founder.id, NOW],
        ),
      ),
    );

    expect(logged).toEqual([
      { event: 'choice_made', sharing_choice: 'without_name', person_id: founder.id },
    ]);
    expect(secondChoice).toBe('sharing_log_one_row_per_blocker_and_event');
  });
});

describe('the cap of 4 open blockers per company (B10)', () => {
  it('refuses a fifth open blocker', async () => {
    const { founder } = await companyWithOpenBlockers(4);

    const refusal = await refusalOf(
      postBlocker(db, founder, newBlockerPayload(topicId, 'volta_only')),
    );

    expect(refusal).toBe('blocker_cap_reached');
  });

  it('counts Volta-only blockers like any other', async () => {
    const { founder } = await companyWithOpenBlockers(4, 'volta_only');

    const refusal = await refusalOf(
      postBlocker(db, founder, newBlockerPayload(topicId, 'with_name')),
    );

    expect(refusal).toBe('blocker_cap_reached');
  });

  it('counts per company: a co-founder cannot add the fifth either', async () => {
    const { company, founder } = await companyWithOpenBlockers(3);
    const coFounder = await insertPerson(db, 'founder', company);
    await postBlocker(db, coFounder, newBlockerPayload(topicId, 'without_name'));

    const byFounder = await refusalOf(
      postBlocker(db, founder, newBlockerPayload(topicId, 'without_name')),
    );
    const byCoFounder = await refusalOf(
      postBlocker(db, coFounder, newBlockerPayload(topicId, 'without_name')),
    );

    expect([byFounder, byCoFounder]).toEqual(['blocker_cap_reached', 'blocker_cap_reached']);
  });

  it('does not count another company’s blockers', async () => {
    await companyWithOpenBlockers(4);
    const { founder: otherFounder } = await companyWithOpenBlockers(3);

    const saved = await postBlocker(db, otherFounder, newBlockerPayload(topicId, 'without_name'));

    expect(saved.was_inserted).toBe(true);
  });

  it('frees a slot when one gets a final status, but not for "Still stuck" (B-5, B-7)', async () => {
    const { founder, firstBlockerId } = await companyWithOpenBlockers(4);

    await setBlockerStatus(db, founder, { blocker_id: firstBlockerId, status: 'still_stuck' });
    const afterStillStuck = await refusalOf(
      postBlocker(db, founder, newBlockerPayload(topicId, 'without_name')),
    );
    await setBlockerStatus(db, founder, {
      blocker_id: firstBlockerId,
      status: 'no_longer_priority',
    });
    const afterClosing = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));

    expect(afterStillStuck).toBe('blocker_cap_reached');
    expect(afterClosing.was_inserted).toBe(true);
  });

  it('lets one monthly update close a blocker and add one in its place', async () => {
    const { founder, firstBlockerId } = await companyWithOpenBlockers(4);

    const result = await submitUpdate(db, founder, {
      statusTaps: [{ blocker_id: firstBlockerId, status: 'solved' }],
      newBlockers: [newBlockerPayload(topicId, 'without_name')],
    });

    expect(result.status_taps_applied).toBe(1);
    expect(result.new_blockers.map((blocker) => blocker.was_inserted)).toEqual([true]);
  });

  it('refuses the whole update when its new blockers would pass the cap', async () => {
    const { company, founder } = await companyWithOpenBlockers(3);

    const refusal = await refusalOf(
      submitUpdate(db, founder, {
        newBlockers: [
          newBlockerPayload(topicId, 'without_name'),
          newBlockerPayload(topicId, 'without_name'),
        ],
      }),
    );
    const openBlockers = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.blockers', `company_id = $1 and status = 'open'`, [company.id]),
    );

    expect(refusal).toBe('blocker_cap_reached');
    expect(openBlockers).toBe(3);
  });

  it('is enforced by the table, not only by the save function', async () => {
    const { company, founder } = await companyWithOpenBlockers(4);

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.blockers (
             company_id, founder_id, original_text, headline, wording, topic_id, topic_set_by,
             topic_certainty, anonymity, sharing_choice, posted_at
           )
           values ($1, $2, 'text', 'headline', 'wording', $3, 'founder', 'picked', 'yes',
                   'volta_only', $4)`,
          [company.id, founder.id, topicId, NOW],
        ),
      ),
    );

    expect(refusal).toBe('blocker_cap_reached');
  });

  /*
   * A founder sets what was on the card and nothing else. The status, the close date and the
   * count of asks are facts the database keeps, and created_at is its own bookkeeping.
   */
  it.each([
    ['asks_sent_count', '99'],
    ['status', `'open'`],
    ['closed_at', 'null'],
    ['created_at', `'2000-01-01'`],
  ])('gives a founder no way to set %s when posting', async (column, value) => {
    const { company, founder } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(
          `insert into network.blockers (
             id, company_id, founder_id, original_text, headline, wording, topic_id, topic_set_by,
             topic_certainty, anonymity, sharing_choice, posted_at, ${column}
           )
           values ($1, $2, $3, 'text', 'headline', 'wording', $4, 'founder', 'picked', 'yes',
                   'volta_only', $5, ${value})`,
          [randomUUID(), company.id, founder.id, topicId, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('refuses a blocker that arrives with asks already counted, even from the jobs', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.blockers (
             company_id, founder_id, original_text, headline, wording, topic_id, topic_set_by,
             topic_certainty, anonymity, sharing_choice, posted_at, asks_sent_count
           )
           values ($1, $2, 'text', 'headline', 'wording', $3, 'founder', 'picked', 'yes',
                   'volta_only', $4, 99)`,
          [company.id, founder.id, topicId, NOW],
        ),
      ),
    );

    expect(refusal).toBe('blocker_must_start_open');
  });

  it('refuses a blocker that does not start open', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.blockers (
             company_id, founder_id, original_text, headline, wording, topic_id, topic_set_by,
             topic_certainty, anonymity, sharing_choice, status, posted_at, closed_at
           )
           values ($1, $2, 'text', 'headline', 'wording', $3, 'founder', 'picked', 'yes',
                   'volta_only', 'solved', $4, $4)`,
          [company.id, founder.id, topicId, NOW],
        ),
      ),
    );

    expect(refusal).toBe('blocker_must_start_open');
  });

  /*
   * Two saves at the same moment.
   *
   * PGlite runs on one connection, so two transactions cannot truly overlap in a test here.
   * What can be shown is the mechanism that makes the overlap safe on a real server, and its
   * result when the two saves arrive one straight after the other:
   *   1. the insert takes a lock for its company and holds it until its transaction ends, so a
   *      second insert for the same company waits and then counts the first one's row;
   *   2. of two saves that would each fit alone but not together, exactly one passes.
   */
  describe('two saves at once', () => {
    // Two locks since Laura 20 Nov, L5: the company's (the cap), and the topic list's, which a
    // merge of a topic also takes, so no blocker lands under a topic that is being merged away.
    it('holds the company’s lock and the topic list’s from the insert until the transaction ends', async () => {
      const { founder } = await insertCompanyWithFounder(db);

      const locksHeld = await asPersonInTest(db, founder.id, async (sql) => {
        await sql.query(`select network.post_blocker($1::jsonb, $2::timestamptz)`, [
          JSON.stringify(newBlockerPayload(topicId, 'without_name')),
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

    // Two locks for a FINAL status since the review of Laura 20 Nov, L5: the company's, and
    // the topic list's, taken before the blocker is changed, so a close and a merge of its
    // topic run one after the other (topic-changes.test.ts has the tests of that lock).
    it('holds that same lock while a status is given, so two presses cannot both close it (S9)', async () => {
      const { founder, firstBlockerId } = await companyWithOpenBlockers(1);

      const locksHeld = await asPersonInTest(db, founder.id, async (sql) => {
        await sql.query(`select network.set_blocker_status($1::jsonb, $2::timestamptz)`, [
          JSON.stringify({ blocker_id: firstBlockerId, status: 'solved' }),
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

    it('lets exactly one of two saves through when together they would make five', async () => {
      const { company, founder } = await companyWithOpenBlockers(3);
      const coFounder = await insertPerson(db, 'founder', company);

      const outcomes = await Promise.allSettled([
        postBlocker(db, founder, newBlockerPayload(topicId, 'without_name')),
        postBlocker(db, coFounder, newBlockerPayload(topicId, 'without_name')),
      ]);
      const openBlockers = await asServiceInTest(db, (sql) =>
        countRows(sql, 'network.blockers', `company_id = $1 and status = 'open'`, [company.id]),
      );

      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(openBlockers).toBe(4);
    });
  });
});
