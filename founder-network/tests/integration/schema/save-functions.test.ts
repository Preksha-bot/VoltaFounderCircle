/**
 * The three save functions (spec 08 S6, S8, S9; ASSUMPTIONS B1, D2, D3):
 *
 *   network.submit_update_with_blockers   the monthly update's final Submit
 *   network.post_blocker                  a blocker added during the month
 *   network.set_blocker_status            a status tap or a take-down
 *
 * What is proved here: a save is all or nothing, a second press changes nothing and logs
 * nothing, a new topic is added once and reused by name, and closing a blocker writes every
 * row that follows from it.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database } from '@/db/types';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  countRows,
  ensureSettings,
  firstRow,
  insertCompanyWithFounder,
  insertPerson,
  insertTopic,
  newBlockerPayload,
  NOT_PERMITTED,
  NOW,
  ORIGINAL_TEXT,
  postBlocker,
  refusalOf,
  sendReply,
  setBlockerStatus,
  submitUpdate,
  TODAY,
  UPDATE_MONTH,
  type TestCompany,
} from './schema-fixtures';

let db: Database;
let topicId: string;

beforeAll(async () => {
  db = await createTestDatabase();
  topicId = await insertTopic(db);
});

afterAll(async () => {
  await db.close();
});

/** A name no other test uses, for a topic that is not on the list yet. */
function unusedTopicName(): string {
  return `Insurance and audits ${randomUUID().slice(0, 8)}`;
}

/** How many rows each table holds for one company's blockers. Read with row rules bypassed. */
async function rowsSavedFor(company: TestCompany): Promise<Record<string, number>> {
  const ofCompany = `blocker_id in (select id from network.blockers where company_id = $1)`;
  return asServiceInTest(db, async (sql) => ({
    blockers: await countRows(sql, 'network.blockers', 'company_id = $1', [company.id]),
    openBlockers: await countRows(sql, 'network.blockers', `company_id = $1 and status = 'open'`, [
      company.id,
    ]),
    sharedBlockers: await countRows(sql, 'network.shared_blockers', ofCompany, [company.id]),
    sharingLog: await countRows(sql, 'network.sharing_log', ofCompany, [company.id]),
    statusLog: await countRows(sql, 'network.blocker_status_log', ofCompany, [company.id]),
    outcomes: await countRows(sql, 'network.outcomes', ofCompany, [company.id]),
    updates: await countRows(sql, 'os.monthly_updates', 'company_id = $1', [company.id]),
  }));
}

describe('network.submit_update_with_blockers', () => {
  it('saves the status taps, the new blockers and the update mark together', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const stillStuck = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    const solved = await postBlocker(db, founder, newBlockerPayload(topicId, 'volta_only'));

    const result = await submitUpdate(db, founder, {
      statusTaps: [
        { blocker_id: stillStuck.blocker_id, status: 'still_stuck' },
        { blocker_id: solved.blocker_id, status: 'solved' },
      ],
      newBlockers: [
        newBlockerPayload(topicId, 'with_name'),
        newBlockerPayload(topicId, 'volta_only'),
      ],
    });

    expect(result.status_taps_applied).toBe(2);
    expect(result.new_blockers.map((blocker) => blocker.was_inserted)).toEqual([true, true]);
    expect(await rowsSavedFor(company)).toEqual({
      blockers: 4,
      openBlockers: 3,
      sharedBlockers: 2,
      // One "choice made" for each of the four, and one "taken down" for the solved one.
      sharingLog: 5,
      statusLog: 2,
      outcomes: 1,
      updates: 1,
    });
  });

  it('records the update for the month, submitted by the founder', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);

    await submitUpdate(db, founder, {});
    const updates = await asServiceInTest(db, (sql) =>
      sql.query<{ month: string; submitted_by: string }>(
        `select month, submitted_by from os.monthly_updates where company_id = $1`,
        [company.id],
      ),
    );

    expect(updates).toEqual([{ month: UPDATE_MONTH, submitted_by: founder.id }]);
  });

  it('says whose update is on record, so a co-founder whose answers were dropped is told (S8)', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const coFounder = await insertPerson(db, 'founder', company);

    const first = await submitUpdate(db, founder, {
      newBlockers: [newBlockerPayload(topicId, 'volta_only')],
    });
    const repeat = await submitUpdate(db, founder, {});
    const byCoFounder = await submitUpdate(db, coFounder, {
      newBlockers: [newBlockerPayload(topicId, 'volta_only')],
    });
    const saved = await rowsSavedFor(company);
    const updates = await asServiceInTest(db, (sql) =>
      sql.query(`select submitted_by from os.monthly_updates where company_id = $1`, [company.id]),
    );

    expect(first.update_was_recorded).toBe(true);
    // A second press by the same founder: their update is the one on record.
    expect(repeat.update_was_recorded).toBe(true);
    // The co-founder's blocker is saved, their update answers are not.
    expect(byCoFounder.update_was_recorded).toBe(false);
    expect(byCoFounder.new_blockers.map((blocker) => blocker.was_inserted)).toEqual([true]);
    expect(saved).toMatchObject({ blockers: 2, updates: 1 });
    expect(updates).toEqual([{ submitted_by: founder.id }]);
  });

  it('saves a new blocker exactly as it stood on the card', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const payload = newBlockerPayload(topicId, 'without_name', {
      would_help: '   ',
      removed_items: ['your company name', "a customer's name"],
      topic_set_by: 'founder',
      topic_certainty: 'not_sure',
      anonymity: 'partly',
      is_personal: true,
    });

    await submitUpdate(db, founder, { newBlockers: [payload] });
    const rows = await asServiceInTest(db, (sql) =>
      sql.query(
        `select company_id, founder_id, update_month, original_text, headline, wording,
                removed_items, would_help, topic_id, topic_set_by, topic_certainty, anonymity,
                is_personal, sharing_choice, status, posted_at
         from network.blockers where id = $1`,
        [payload.id],
      ),
    );

    expect(rows).toEqual([
      {
        company_id: company.id,
        founder_id: founder.id,
        update_month: UPDATE_MONTH,
        original_text: ORIGINAL_TEXT,
        headline: payload.headline,
        wording: payload.wording,
        removed_items: ['your company name', "a customer's name"],
        would_help: null,
        topic_id: topicId,
        topic_set_by: 'founder',
        topic_certainty: 'not_sure',
        anonymity: 'partly',
        is_personal: true,
        sharing_choice: 'without_name',
        status: 'open',
        posted_at: new Date(NOW),
      },
    ]);
  });

  describe('all or nothing (S6, S8)', () => {
    it('saves nothing at all when one new blocker is refused', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      const open = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
      const before = await rowsSavedFor(company);
      const newTopicName = unusedTopicName();

      const refusal = await refusalOf(
        submitUpdate(db, founder, {
          statusTaps: [
            {
              blocker_id: open.blocker_id,
              status: 'solved',
              outcome: { what_helped: 'A line that must not be saved.', share_what_helped: true },
            },
          ],
          newBlockers: [
            newBlockerPayload({ broad_name: 'Sales', specific_name: newTopicName }, 'with_name'),
            newBlockerPayload(topicId, 'without_name', { headline: 'x'.repeat(121) }),
          ],
        }),
      );
      const topicsAdded = await asServiceInTest(db, (sql) =>
        countRows(sql, 'network.topics', 'specific_name = $1', [newTopicName]),
      );
      const answersShared = await asServiceInTest(db, (sql) =>
        countRows(sql, 'network.shared_answers', 'what_helped = $1', [
          'A line that must not be saved.',
        ]),
      );
      const beenThere = await asServiceInTest(db, (sql) =>
        countRows(sql, 'network.been_there', 'person_id = $1', [founder.id]),
      );

      expect(refusal).toBe('blockers_headline_length');
      // The blocker that was open before is still open, with no tap and no outcome; the valid
      // new blocker, its new topic and the update mark are gone with the invalid one.
      expect(await rowsSavedFor(company)).toEqual(before);
      expect(before.updates).toBe(0);
      expect([topicsAdded, answersShared, beenThere]).toEqual([0, 0, 0]);
    });

    it('refuses a card with no sharing choice, so no update is submitted with one (B1)', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      // `undefined` is left out of the JSON that is sent, so the card arrives with no choice.
      const withoutChoice = newBlockerPayload(topicId, 'volta_only', { sharing_choice: undefined });

      const refusal = await refusalOf(submitUpdate(db, founder, { newBlockers: [withoutChoice] }));

      expect(refusal).toBe('invalid_payload');
      expect((await rowsSavedFor(company)).updates).toBe(0);
    });

    it('refuses a sharing choice that is not one of the three', async () => {
      const { founder } = await insertCompanyWithFounder(db);

      const refusal = await refusalOf(
        submitUpdate(db, founder, {
          newBlockers: [newBlockerPayload(topicId, 'volta_only', { sharing_choice: 'everyone' })],
        }),
      );

      expect(refusal).toBe('blockers_sharing_choice_is_known');
    });

    it('refuses a status tap on another company’s blocker, and saves none of the update', async () => {
      const { founder: otherFounder } = await insertCompanyWithFounder(db);
      const theirs = await postBlocker(db, otherFounder, newBlockerPayload(topicId, 'with_name'));
      const { company, founder } = await insertCompanyWithFounder(db);

      const refusal = await refusalOf(
        submitUpdate(db, founder, {
          statusTaps: [{ blocker_id: theirs.blocker_id, status: 'solved' }],
          newBlockers: [newBlockerPayload(topicId, 'without_name')],
        }),
      );

      expect(refusal).toBe('blocker_not_found');
      expect((await rowsSavedFor(company)).blockers).toBe(0);
    });
  });

  describe('safe to press twice (S9)', () => {
    it('makes no copy and logs nothing a second time', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      const stillStuck = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
      const solved = await postBlocker(db, founder, newBlockerPayload(topicId, 'with_name'));
      const newTopicName = unusedTopicName();
      const update = {
        statusTaps: [
          { blocker_id: stillStuck.blocker_id, status: 'still_stuck' as const },
          {
            blocker_id: solved.blocker_id,
            status: 'solved' as const,
            outcome: { what_helped: 'What helped, shared once.', share_what_helped: true },
          },
        ],
        newBlockers: [
          newBlockerPayload({ broad_name: 'Sales', specific_name: newTopicName }, 'with_name'),
          newBlockerPayload(topicId, 'volta_only'),
        ],
      };

      const first = await submitUpdate(db, founder, update);
      const afterFirst = await rowsSavedFor(company);
      const second = await submitUpdate(db, founder, update);
      const topics = await asServiceInTest(db, (sql) =>
        countRows(sql, 'network.topics', 'specific_name = $1', [newTopicName]),
      );
      const answers = await asServiceInTest(db, (sql) =>
        countRows(sql, 'network.shared_answers', 'what_helped = $1', ['What helped, shared once.']),
      );

      expect(first.status_taps_applied).toBe(2);
      expect(second.status_taps_applied).toBe(0);
      expect(second.new_blockers.map((blocker) => blocker.was_inserted)).toEqual([false, false]);
      expect(second.new_blockers.map((blocker) => blocker.topic_id)).toEqual(
        first.new_blockers.map((blocker) => blocker.topic_id),
      );
      expect(await rowsSavedFor(company)).toEqual(afterFirst);
      expect([topics, answers]).toEqual([1, 1]);
    });

    it('does not trip the cap when the company’s fourth blocker is sent again', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      const update = {
        newBlockers: [1, 2, 3, 4].map(() => newBlockerPayload(topicId, 'without_name')),
      };

      await submitUpdate(db, founder, update);
      const second = await submitUpdate(db, founder, update);

      expect(second.new_blockers.every((blocker) => !blocker.was_inserted)).toBe(true);
      expect((await rowsSavedFor(company)).openBlockers).toBe(4);
    });
  });

  describe('who a shared blocker is shown as (A6.11, A6.12, A6.13)', () => {
    it('adds the founder’s name and company for "with my name and company" only', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      const withName = newBlockerPayload(topicId, 'with_name');
      const withoutName = newBlockerPayload(topicId, 'without_name');
      const voltaOnly = newBlockerPayload(topicId, 'volta_only');

      await submitUpdate(db, founder, { newBlockers: [withName, withoutName, voltaOnly] });
      const shared = await asServiceInTest(db, (sql) =>
        sql.query<{ blocker_id: string; shown_name: string | null; shown_company: string | null }>(
          `select blocker_id, shown_name, shown_company
           from network.shared_blockers where blocker_id = any($1)`,
          [[withName.id, withoutName.id, voltaOnly.id]],
        ),
      );

      expect(shared).toHaveLength(2);
      expect(shared).toContainEqual({
        blocker_id: withName.id,
        shown_name: founder.fullName,
        shown_company: company.name,
      });
      expect(shared).toContainEqual({
        blocker_id: withoutName.id,
        shown_name: null,
        shown_company: null,
      });
    });

    it('posts the card’s wording, never the founder’s original text', async () => {
      const { founder } = await insertCompanyWithFounder(db);
      const payload = newBlockerPayload(topicId, 'with_name');

      await submitUpdate(db, founder, { newBlockers: [payload] });
      const shared = await asServiceInTest(db, (sql) =>
        sql.query<{ wording: string; headline: string; would_help: string | null }>(
          `select wording, headline, would_help from network.shared_blockers where blocker_id = $1`,
          [payload.id],
        ),
      );

      expect(shared).toEqual([
        { wording: payload.wording, headline: payload.headline, would_help: payload.would_help },
      ]);
      expect(firstRow(shared).wording).not.toBe(ORIGINAL_TEXT);
    });
  });

  describe('who may call it', () => {
    it('refuses Volta staff and coaches: only a founder submits an update', async () => {
      const staff = await insertPerson(db, 'staff');
      const coach = await insertPerson(db, 'coach');

      const byStaff = await refusalOf(submitUpdate(db, staff, {}));
      const byCoach = await refusalOf(submitUpdate(db, coach, {}));

      expect([byStaff, byCoach]).toEqual(['founders_only', 'founders_only']);
    });

    it('refuses a month that is not written as YYYY-MM', async () => {
      const { founder } = await insertCompanyWithFounder(db);

      const refusal = await refusalOf(submitUpdate(db, founder, { month: 'November 2026' }));

      expect(refusal).toBe('invalid_payload');
    });
  });
});

describe('topics added by a save (D2, D3)', () => {
  it('adds a new topic once, with a readable id, and records only that it was added', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const name = unusedTopicName();

    const saved = await postBlocker(
      db,
      founder,
      newBlockerPayload(
        { broad_name: 'Running the company', specific_name: name, example: 'Cover and audits' },
        'volta_only',
      ),
    );
    const topics = await asServiceInTest(db, (sql) =>
      sql.query(
        `select id, broad_name, specific_name, example, origin, is_active, is_catch_all,
                added_on::text as added_on
         from network.topics where id = $1`,
        [saved.topic_id],
      ),
    );

    expect(saved.topic_was_added).toBe(true);
    expect(saved.topic_id).toBe(name.toLowerCase().replaceAll(' ', '-'));
    expect(topics).toEqual([
      {
        id: saved.topic_id,
        broad_name: 'Running the company',
        specific_name: name,
        example: 'Cover and audits',
        origin: 'added',
        is_active: true,
        is_catch_all: false,
        added_on: TODAY,
      },
    ]);
  });

  it('places a second founder in the same topic when the name differs only by capitals and spacing', async () => {
    const { founder: first } = await insertCompanyWithFounder(db);
    const { founder: second } = await insertCompanyWithFounder(db);
    const name = unusedTopicName();

    const added = await postBlocker(
      db,
      first,
      newBlockerPayload({ broad_name: 'Running the company', specific_name: name }, 'volta_only'),
    );
    const reused = await postBlocker(
      db,
      second,
      newBlockerPayload(
        { broad_name: 'Something different', specific_name: `  ${name.toUpperCase()}  ` },
        'without_name',
      ),
    );
    const topics = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.topics', 'network.normalise_topic_name(specific_name) = $1', [
        name.toLowerCase(),
      ]),
    );

    expect([added.topic_was_added, reused.topic_was_added]).toEqual([true, false]);
    expect(reused.topic_id).toBe(added.topic_id);
    expect(topics).toBe(1);
  });

  it('puts a new specific topic under a current broad topic, spelt as it already is', async () => {
    const broadName = `Talent and team ${randomUUID().slice(0, 8)}`;
    await insertTopic(db, { broadName });
    const { founder } = await insertCompanyWithFounder(db);

    const saved = await postBlocker(
      db,
      founder,
      newBlockerPayload(
        { broad_name: broadName.toUpperCase(), specific_name: unusedTopicName() },
        'volta_only',
      ),
    );
    const topics = await asServiceInTest(db, (sql) =>
      sql.query<{ broad_name: string }>(`select broad_name from network.topics where id = $1`, [
        saved.topic_id,
      ]),
    );

    expect(topics).toEqual([{ broad_name: broadName }]);
  });

  it('gives two different names that shorten to the same id an id each', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const suffix = randomUUID().slice(0, 8);

    const first = await postBlocker(
      db,
      founder,
      newBlockerPayload(
        { broad_name: 'Talent and team', specific_name: `HR & payroll ${suffix}` },
        'volta_only',
      ),
    );
    const second = await postBlocker(
      db,
      founder,
      newBlockerPayload(
        { broad_name: 'Talent and team', specific_name: `HR, payroll ${suffix}` },
        'volta_only',
      ),
    );

    expect(first.topic_id).toBe(`hr-payroll-${suffix}`);
    expect(second.topic_id).toBe(`hr-payroll-${suffix}-2`);
    expect([first.topic_was_added, second.topic_was_added]).toEqual([true, true]);
  });

  it('refuses a second topic with the same name, whoever inserts it', async () => {
    const name = unusedTopicName();
    await insertTopic(db, { specificName: name });

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.topics (id, broad_name, specific_name, origin, sort_order, added_on)
           values ($1, 'Sales', $2, 'added', 999, $3)`,
          [`dup-${randomUUID().slice(0, 8)}`, `${name.toUpperCase()} `, TODAY],
        ),
      ),
    );

    expect(refusal).toBe('topics_specific_name_is_unique');
  });

  it('gives a founder no way to add a topic without a blocker that uses it (A4.5)', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const name = unusedTopicName();

    const refusal = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(
          `insert into network.topics (id, broad_name, specific_name, origin, added_on)
           values ($1, 'Sales', $2, 'added', $3)`,
          [`lone-${randomUUID().slice(0, 8)}`, name, TODAY],
        ),
      ),
    );
    const topics = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.topics', 'specific_name = $1', [name]),
    );

    expect(refusal).toBe('topic_added_without_a_blocker');
    expect(topics).toBe(0);
  });

  /*
   * D2. A founder who reaches the table directly, with a blocker in the same transaction, must
   * not be able to skip what the save function does for a new topic.
   */
  describe('a topic a founder inserts straight into the table', () => {
    /** Inserts a topic and a Volta-only blocker under it, as `founder`, in one transaction. */
    function insertTopicWithBlocker(
      founder: { readonly id: string; readonly companyId: string | null },
      topic: { readonly id: string; readonly broadName: string; readonly specificName: string },
      extraColumn?: { readonly name: string; readonly value: string },
    ): Promise<unknown> {
      const extraName = extraColumn === undefined ? '' : `, ${extraColumn.name}`;
      const extraValue = extraColumn === undefined ? '' : `, ${extraColumn.value}`;
      return asPersonInTest(db, founder.id, async (sql) => {
        await sql.query(
          `insert into network.topics (id, broad_name, specific_name, example, origin, added_on${extraName})
           values ($1, $2, $3, '  An   example  ', 'added', $4${extraValue})`,
          [topic.id, topic.broadName, topic.specificName, TODAY],
        );
        await sql.query(
          `insert into network.blockers (
             id, company_id, founder_id, original_text, headline, wording, topic_id, topic_set_by,
             topic_certainty, anonymity, sharing_choice, posted_at
           )
           values ($1, $2, $3, 'text', 'headline', 'wording', $4, 'founder', 'picked', 'yes',
                   'volta_only', $5)`,
          [randomUUID(), founder.companyId, founder.id, topic.id, NOW],
        );
      });
    }

    it('is tidied by the database: names trimmed, the broad name as already spelt, placed last', async () => {
      const broadName = `Money and runway ${randomUUID().slice(0, 8)}`;
      await insertTopic(db, { broadName });
      const { founder } = await insertCompanyWithFounder(db);
      const topic = {
        id: `direct-${randomUUID().slice(0, 8)}`,
        broadName: `  ${broadName.toUpperCase()}  `,
        specificName: `  Anything   I like ${randomUUID().slice(0, 8)}  `,
      };

      await insertTopicWithBlocker(founder, topic);
      const saved = await asServiceInTest(db, (sql) =>
        sql.query(
          `select broad_name, specific_name, example,
                  sort_order = (select max(sort_order) from network.topics) as is_last
           from network.topics where id = $1`,
          [topic.id],
        ),
      );

      expect(saved).toEqual([
        {
          broad_name: broadName,
          specific_name: topic.specificName.trim().replace(/\s+/g, ' '),
          example: 'An example',
          is_last: true,
        },
      ]);
    });

    it.each([
      ['sort_order', '-100'],
      ['is_catch_all', 'false'],
      ['is_active', 'true'],
      ['created_at', `'2000-01-01'`],
    ])('cannot carry a %s of the founder’s choosing', async (name, value) => {
      const { founder } = await insertCompanyWithFounder(db);
      const topic = {
        id: `direct-${randomUUID().slice(0, 8)}`,
        broadName: 'Sales',
        specificName: unusedTopicName(),
      };

      const refusal = await refusalOf(insertTopicWithBlocker(founder, topic, { name, value }));

      expect(refusal).toBe(NOT_PERMITTED);
    });
  });

  it('refuses a topic id that is not on the list, and a card that names both kinds of topic', async () => {
    const { founder } = await insertCompanyWithFounder(db);

    const unknown = await refusalOf(
      postBlocker(db, founder, newBlockerPayload('no-such-topic', 'volta_only')),
    );
    const both = await refusalOf(
      postBlocker(
        db,
        founder,
        newBlockerPayload(topicId, 'volta_only', {
          new_topic: { broad_name: 'Sales', specific_name: unusedTopicName() },
        }),
      ),
    );

    expect([unknown, both]).toEqual(['topic_not_found', 'invalid_payload']);
  });
});

describe('network.post_blocker', () => {
  it('saves a blocker with no monthly update attached, once, however often it is pressed', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const payload = newBlockerPayload(topicId, 'without_name');

    const first = await postBlocker(db, founder, payload);
    const second = await postBlocker(db, founder, payload);
    const months = await asServiceInTest(db, (sql) =>
      sql.query<{ update_month: string | null }>(
        `select update_month from network.blockers where id = $1`,
        [payload.id],
      ),
    );

    expect([first.was_inserted, second.was_inserted]).toEqual([true, false]);
    expect(months).toEqual([{ update_month: null }]);
    expect(await rowsSavedFor(company)).toMatchObject({
      blockers: 1,
      sharedBlockers: 1,
      sharingLog: 1,
      updates: 0,
    });
  });

  describe('several cards in one transaction (the add-a-blocker page: A1.8, B9)', () => {
    /** What `blockers.postBlocker` does: one `post_blocker` call per card, one transaction. */
    function postCards(
      founder: { readonly id: string },
      payloads: readonly ReturnType<typeof newBlockerPayload>[],
    ): Promise<boolean[]> {
      return asPersonInTest(db, founder.id, async (sql) => {
        const wasInserted: boolean[] = [];
        for (const payload of payloads) {
          const rows = await sql.query<{ saved: { was_inserted: boolean } }>(
            `select network.post_blocker($1::jsonb, $2::timestamptz) as saved`,
            [JSON.stringify(payload), NOW],
          );
          wasInserted.push(firstRow(rows).saved.was_inserted);
        }
        return wasInserted;
      });
    }

    it('saves every card, and a second press saves none again', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      const cards = [
        newBlockerPayload(topicId, 'with_name'),
        newBlockerPayload(topicId, 'volta_only'),
      ];

      expect(await postCards(founder, cards)).toEqual([true, true]);
      expect(await postCards(founder, cards)).toEqual([false, false]);
      expect(await rowsSavedFor(company)).toMatchObject({
        blockers: 2,
        sharedBlockers: 1,
        sharingLog: 2,
      });
    });

    it('saves none of them when the last card passes the cap of 4 (S6, B10)', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      for (let count = 0; count < 3; count += 1) {
        await postBlocker(db, founder, newBlockerPayload(topicId, 'volta_only'));
      }
      const cards = [
        newBlockerPayload(topicId, 'without_name'),
        newBlockerPayload(topicId, 'without_name'),
      ];

      expect(await refusalOf(postCards(founder, cards))).toBe('blocker_cap_reached');
      expect(await rowsSavedFor(company)).toMatchObject({
        blockers: 3,
        sharedBlockers: 0,
        sharingLog: 3,
      });
    });

    it('saves none of them, and adds no topic, when a later card is refused', async () => {
      const { company, founder } = await insertCompanyWithFounder(db);
      const newTopicName = unusedTopicName();
      const cards = [
        newBlockerPayload({ broad_name: 'Sales', specific_name: newTopicName }, 'without_name'),
        newBlockerPayload(topicId, 'volta_only', { sharing_choice: 'everyone' }),
      ];

      expect(await refusalOf(postCards(founder, cards))).toBe('blockers_sharing_choice_is_known');
      expect(await rowsSavedFor(company)).toMatchObject({ blockers: 0, sharedBlockers: 0 });
      const added = await asServiceInTest(db, (sql) =>
        countRows(sql, 'network.topics', 'specific_name = $1', [newTopicName]),
      );
      expect(added).toBe(0);
    });
  });

  it('does not say "saved" for an id that belongs to another company’s blocker', async () => {
    const { founder: otherFounder } = await insertCompanyWithFounder(db);
    const theirs = await postBlocker(db, otherFounder, newBlockerPayload(topicId, 'volta_only'));
    const { founder } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(
      postBlocker(db, founder, newBlockerPayload(topicId, 'volta_only', { id: theirs.blocker_id })),
    );

    expect(refusal).toBe('blocker_id_taken');
  });

  it('refuses a time-ordered id: other founders can read the id, and it would carry the moment', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    // A version 7 uuid: its first 48 bits are the millisecond it was made.
    const timeOrderedId = '019330a1-5c00-7b3a-8f21-4d5e6f708192';

    const refusal = await refusalOf(
      postBlocker(db, founder, newBlockerPayload(topicId, 'volta_only', { id: timeOrderedId })),
    );

    expect(refusal).toBe('blockers_id_is_not_time_ordered');
  });

  it('saves "not checked" when the tidy step gave no answer about anonymity (B4, C8)', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const payload = newBlockerPayload(topicId, 'without_name', {
      topic_set_by: 'founder',
      topic_certainty: 'picked',
      anonymity: 'not_checked',
    });

    await postBlocker(db, founder, payload);
    const unknownWord = await refusalOf(
      postBlocker(
        db,
        founder,
        newBlockerPayload(topicId, 'without_name', { anonymity: 'unknown' }),
      ),
    );
    const saved = await asServiceInTest(db, (sql) =>
      sql.query(`select anonymity, topic_certainty from network.blockers where id = $1`, [
        payload.id,
      ]),
    );

    expect(saved).toEqual([{ anonymity: 'not_checked', topic_certainty: 'picked' }]);
    expect(unknownWord).toBe('blockers_anonymity_is_known');
  });

  it('refuses a blocker longer than 2,000 characters (B8)', async () => {
    const { founder } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(
      postBlocker(
        db,
        founder,
        newBlockerPayload(topicId, 'volta_only', { original_text: 'x'.repeat(2001) }),
      ),
    );

    expect(refusal).toBe('blockers_original_text_length');
  });
});

describe('network.set_blocker_status', () => {
  it('logs "Still stuck" and leaves the blocker open; the same tap twice is logged once', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    const tap = {
      blocker_id: blocker.blocker_id,
      status: 'still_stuck' as const,
      tap_id: randomUUID(),
    };

    const first = await setBlockerStatus(db, founder, tap);
    const second = await setBlockerStatus(db, founder, tap);

    expect([first, second]).toEqual([true, false]);
    expect(await rowsSavedFor(company)).toMatchObject({
      openBlockers: 1,
      statusLog: 1,
      outcomes: 0,
    });
  });

  it('closes a solved blocker and writes everything that follows from it', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    const closedAt = '2026-12-01T10:00:00.000Z';

    await setBlockerStatus(
      db,
      founder,
      {
        blocker_id: blocker.blocker_id,
        status: 'solved',
        outcome: { what_helped: 'Offered a smaller first order.', share_what_helped: true },
      },
      closedAt,
    );
    const saved = await asServiceInTest(db, async (sql) => ({
      blocker: await sql.query(`select status, closed_at from network.blockers where id = $1`, [
        blocker.blocker_id,
      ]),
      board: await sql.query(`select is_open from network.shared_blockers where blocker_id = $1`, [
        blocker.blocker_id,
      ]),
      log: await sql.query(
        `select event, logged_at from network.sharing_log
         where blocker_id = $1 and event = 'taken_down'`,
        [blocker.blocker_id],
      ),
      taps: await sql.query(
        `select status, tapped_by_person_id from network.blocker_status_log where blocker_id = $1`,
        [blocker.blocker_id],
      ),
      answer: await sql.query(
        `select a.topic_id, a.what_helped, a.shared_on::text as shared_on
         from network.shared_answers a
         join network.outcomes o on o.id = a.outcome_id
         where o.blocker_id = $1`,
        [blocker.blocker_id],
      ),
      beenThere: await sql.query(
        `select topic_id, source, source_blocker_id from network.been_there where person_id = $1`,
        [founder.id],
      ),
    }));

    expect(saved).toEqual({
      blocker: [{ status: 'solved', closed_at: new Date(closedAt) }],
      board: [{ is_open: false }],
      log: [{ event: 'taken_down', logged_at: new Date(closedAt) }],
      taps: [{ status: 'solved', tapped_by_person_id: founder.id }],
      answer: [
        {
          topic_id: topicId,
          what_helped: 'Offered a smaller first order.',
          shared_on: '2026-12-01',
        },
      ],
      beenThere: [{ topic_id: topicId, source: 'solved', source_blocker_id: blocker.blocker_id }],
    });
  });

  it('keeps a "What helped?" line private unless the founder chose to share it', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'with_name'));

    await setBlockerStatus(db, founder, {
      blocker_id: blocker.blocker_id,
      status: 'solved',
      outcome: { what_helped: 'Kept to ourselves.' },
    });
    const shared = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.shared_answers', 'what_helped = $1', ['Kept to ourselves.']),
    );

    expect(shared).toBe(0);
  });

  it('takes no "What helped?" line with "No longer a priority": nothing was solved (B-9, K-1)', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    const line = `We just stopped caring about it ${randomUUID().slice(0, 8)}`;

    const refusal = await refusalOf(
      setBlockerStatus(db, founder, {
        blocker_id: blocker.blocker_id,
        status: 'no_longer_priority',
        outcome: { what_helped: line, share_what_helped: true },
      }),
    );
    const shared = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.shared_answers', 'what_helped = $1', [line]),
    );

    expect(refusal).toBe('outcomes_what_helped_needs_solved');
    expect(shared).toBe(0);
    expect(await rowsSavedFor(company)).toMatchObject({ openBlockers: 1, outcomes: 0 });
  });

  it('refuses a close date before the blocker was posted, by the function or straight into the table', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    const beforePosting = '2020-01-01T00:00:00.000Z';

    const throughTheFunction = await refusalOf(
      setBlockerStatus(
        db,
        founder,
        { blocker_id: blocker.blocker_id, status: 'solved' },
        beforePosting,
      ),
    );
    const straightIntoTheTable = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(
          `insert into network.outcomes (blocker_id, final_status, closed_by_person_id, closed_at)
           values ($1, 'solved', $2, $3)`,
          [blocker.blocker_id, founder.id, beforePosting],
        ),
      ),
    );

    expect([throughTheFunction, straightIntoTheTable]).toEqual([
      'blockers_closed_at_not_before_posted_at',
      'blockers_closed_at_not_before_posted_at',
    ]);
    expect(await rowsSavedFor(company)).toMatchObject({ openBlockers: 1, outcomes: 0 });
  });

  it('does not count "No longer a priority" as having been through the topic', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));

    await setBlockerStatus(db, founder, {
      blocker_id: blocker.blocker_id,
      status: 'no_longer_priority',
    });
    const beenThere = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.been_there', 'person_id = $1', [founder.id]),
    );

    expect(beenThere).toBe(0);
  });

  it('treats the same final status again as a repeat, and a different one as too late', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    const solved = { blocker_id: blocker.blocker_id, status: 'solved' as const };

    const first = await setBlockerStatus(db, founder, solved);
    const repeat = await setBlockerStatus(db, founder, solved);
    const different = await refusalOf(
      setBlockerStatus(db, founder, { ...solved, status: 'no_longer_priority' }),
    );
    const stillStuck = await refusalOf(
      setBlockerStatus(db, founder, { ...solved, status: 'still_stuck' }),
    );

    expect([first, repeat]).toEqual([true, false]);
    expect([different, stillStuck]).toEqual(['blocker_already_closed', 'blocker_already_closed']);
    expect(await rowsSavedFor(company)).toMatchObject({ outcomes: 1, statusLog: 1, sharingLog: 2 });
  });

  it('accepts as "who helped" only a founder who replied or offered a call on that blocker (F11)', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const { founder: helper } = await insertCompanyWithFounder(db);
    const { founder: bystander } = await insertCompanyWithFounder(db);
    await ensureSettings(db, helper);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));
    await sendReply(db, helper, blocker.blocker_id);
    const tap = { blocker_id: blocker.blocker_id, status: 'solved_with_help' as const };

    const refusal = await refusalOf(
      setBlockerStatus(db, founder, { ...tap, outcome: { helped_by_person_id: bystander.id } }),
    );
    await setBlockerStatus(db, founder, { ...tap, outcome: { helped_by_person_id: helper.id } });
    const outcomes = await asServiceInTest(db, (sql) =>
      sql.query(
        `select final_status, helped_by_person_id from network.outcomes where blocker_id = $1`,
        [blocker.blocker_id],
      ),
    );

    expect(refusal).toBe('helped_by_not_a_helper');
    expect(outcomes).toEqual([
      { final_status: 'solved_with_help', helped_by_person_id: helper.id },
    ]);
  });

  it('refuses to share a "What helped?" line that was not written', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));

    const refusal = await refusalOf(
      setBlockerStatus(db, founder, {
        blocker_id: blocker.blocker_id,
        status: 'solved',
        outcome: { what_helped: '  ', share_what_helped: true },
      }),
    );

    expect(refusal).toBe('outcomes_shared_needs_a_line');
  });

  it('refuses a status that is not one of the four', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));

    const refusal = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(`select network.set_blocker_status($1::jsonb, $2::timestamptz)`, [
          JSON.stringify({ blocker_id: blocker.blocker_id, status: 'paused' }),
          NOW,
        ]),
      ),
    );

    expect(refusal).toBe('invalid_payload');
  });

  it('gives a founder of another company no way to close the blocker, by any route', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const { founder: otherFounder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'with_name'));

    const throughTheFunction = await refusalOf(
      setBlockerStatus(db, otherFounder, { blocker_id: blocker.blocker_id, status: 'solved' }),
    );
    const straightIntoTheTable = await refusalOf(
      asPersonInTest(db, otherFounder.id, (sql) =>
        sql.query(
          `insert into network.outcomes (blocker_id, final_status, closed_by_person_id, closed_at)
           values ($1, 'solved', $2, $3)`,
          [blocker.blocker_id, otherFounder.id, NOW],
        ),
      ),
    );

    expect([throughTheFunction, straightIntoTheTable]).toEqual([
      'blocker_not_found',
      NOT_PERMITTED,
    ]);
  });

  it('lets a founder tap only "Still stuck" straight into the log: a final status needs an outcome', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const blocker = await postBlocker(db, founder, newBlockerPayload(topicId, 'without_name'));

    const refusal = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(
          `insert into network.blocker_status_log (blocker_id, status, tapped_by_person_id, tapped_at)
           values ($1, 'solved', $2, $3)`,
          [blocker.blocker_id, founder.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});
