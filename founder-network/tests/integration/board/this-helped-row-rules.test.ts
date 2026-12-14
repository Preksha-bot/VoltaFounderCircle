/**
 * The row rules of "This helped", tried straight in SQL as each person (Preksha, 30 Nov;
 * ASSUMPTIONS F7; `supabase/migrations/0017_answer_helped_marks.sql`). The screens are not the
 * access control (standards, section 6): each test signs in as someone who must not do a thing
 * and tries it against the table or the count function, past the service.
 *
 * The people: two founders of other companies who mark answers, Mei and her co-founder (whose
 * company wrote one of the answers), a founder off the pilot list, a coach and Volta staff.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestContext, type TestContext } from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';
import { NOT_PERMITTED, refusalOf } from '../schema/schema-fixtures';

import { daysAgo } from './board-fixtures';

const NOW = '2026-11-20T15:00:00.000Z';

describe('the row rules of "This helped" (F7)', () => {
  let ctx: TestContext;
  let marker: TestPerson;
  let otherMarker: TestPerson;
  let mei: TestPerson;
  let meiCoFounder: TestPerson;
  let founderOffThePilot: TestPerson;
  let coach: TestPerson;
  let staff: TestPerson;
  let otherAnswerId: string;
  let meiAnswerId: string;

  /** Shares a "What helped?" line as `founder`; returns the answer's id and its blocker's. */
  async function shareAnswer(
    founder: TestPerson,
    whatHelped: string,
  ): Promise<{ answerId: string; blockerId: string }> {
    const posted = await postBlocker(ctx, founder, {
      topicId: TEST_TOPICS.hiring.id,
      at: daysAgo(ctx, 30),
    });
    await closeBlocker(ctx, founder, posted.blockerId, {
      whatHelped,
      shareWhatHelped: true,
      at: daysAgo(ctx, 3),
    });
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ outcome_id: string }>(
        `select outcome_id from network.shared_answers where what_helped = $1`,
        [whatHelped],
      ),
    );
    const [row] = rows;
    if (row === undefined) throw new Error('The answer was not shared.');
    return { answerId: row.outcome_id, blockerId: posted.blockerId };
  }

  /** Inserts a mark straight into the table as `person`, for `personId` (theirs by default). */
  function insertMarkAs(
    person: TestPerson,
    answerId: string,
    personId: string = person.id,
  ): Promise<unknown> {
    return asPersonInTest(ctx.db, person.id, (sql) =>
      sql.query(
        `insert into network.answer_helpful_marks (outcome_id, person_id, marked_at)
         values ($1, $2, $3)`,
        [answerId, personId, NOW],
      ),
    );
  }

  /** How many marks `person` can read, of everybody's. */
  async function marksReadBy(person: TestPerson): Promise<number> {
    const rows = await asPersonInTest(ctx.db, person.id, (sql) =>
      sql.query<{ total: number }>(
        `select count(*)::int as total from network.answer_helpful_marks`,
      ),
    );
    return rows[0]?.total ?? -1;
  }

  /** Every mark stored, as the service sees them. */
  function storedMarks(): Promise<{ outcome_id: string; person_id: string }[]> {
    return asServiceInTest(ctx.db, (sql) =>
      sql.query<{ outcome_id: string; person_id: string }>(
        `select outcome_id, person_id from network.answer_helpful_marks
         order by outcome_id, person_id`,
      ),
    );
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    marker = await insertFounder(ctx, await insertCompany(ctx));
    otherMarker = await insertFounder(ctx, await insertCompany(ctx));
    const lumen = await insertCompany(ctx, { name: 'Lumen Health' });
    mei = await insertFounder(ctx, lumen, { fullName: 'Mei Tanaka' });
    meiCoFounder = await insertFounder(ctx, lumen);
    founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
    coach = await insertCoach(ctx);
    staff = await insertStaff(ctx);

    const author = await insertFounder(ctx, await insertCompany(ctx));
    otherAnswerId = (await shareAnswer(author, 'Paid a contractor for a two-week trial.')).answerId;
    meiAnswerId = (await shareAnswer(mei, 'Asked two customers for introductions.')).answerId;
  });

  beforeEach(async () => {
    await asServiceInTest(ctx.db, (sql) => sql.query(`delete from network.answer_helpful_marks`));
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('adding a mark', () => {
    it('lets a founder with the network mark another company’s answer as themselves', async () => {
      await insertMarkAs(marker, otherAnswerId);

      expect(await storedMarks()).toEqual([{ outcome_id: otherAnswerId, person_id: marker.id }]);
    });

    it('refuses a mark in another founder’s name', async () => {
      expect(await refusalOf(insertMarkAs(marker, otherAnswerId, otherMarker.id))).toBe(
        NOT_PERMITTED,
      );
      expect(await storedMarks()).toEqual([]);
    });

    it('refuses a founder and their co-founder on their own company’s answer', async () => {
      for (const founder of [mei, meiCoFounder]) {
        expect(await refusalOf(insertMarkAs(founder, meiAnswerId))).toBe(NOT_PERMITTED);
      }
      expect(await storedMarks()).toEqual([]);
    });

    it('refuses staff, a coach and a founder who is not on the pilot list', async () => {
      for (const person of [staff, coach, founderOffThePilot]) {
        expect(await refusalOf(insertMarkAs(person, otherAnswerId))).toBe(NOT_PERMITTED);
      }
      expect(await storedMarks()).toEqual([]);
    });

    it('refuses a mark on an answer that does not exist', async () => {
      const refusal = await refusalOf(insertMarkAs(marker, 'cccccccc-0000-4000-8000-000000000001'));

      expect(refusal).toBe(NOT_PERMITTED);
    });

    it('refuses a second mark by the same founder on the same answer', async () => {
      await insertMarkAs(marker, otherAnswerId);

      expect(await refusalOf(insertMarkAs(marker, otherAnswerId))).toBe(
        'answer_helpful_marks_one_per_founder_and_answer',
      );
      expect(await storedMarks()).toHaveLength(1);
    });

    it('refuses a bookkeeping date set by the founder', async () => {
      const refusal = await refusalOf(
        asPersonInTest(ctx.db, marker.id, (sql) =>
          sql.query(
            `insert into network.answer_helpful_marks (outcome_id, person_id, marked_at, created_at)
             values ($1, $2, $3, $3)`,
            [otherAnswerId, marker.id, NOW],
          ),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
    });
  });

  describe('reading the marks', () => {
    beforeEach(async () => {
      await insertMarkAs(marker, otherAnswerId);
      await insertMarkAs(otherMarker, otherAnswerId);
    });

    it('lets a founder read their own mark and nobody else’s', async () => {
      const rows = await asPersonInTest(ctx.db, marker.id, (sql) =>
        sql.query<{ person_id: string }>(`select person_id from network.answer_helpful_marks`),
      );

      expect(rows).toEqual([{ person_id: marker.id }]);
    });

    it('lets nobody else read a mark: not the answer’s company, staff, a coach or a founder off the list', async () => {
      for (const person of [mei, meiCoFounder, staff, coach, founderOffThePilot]) {
        expect(await marksReadBy(person)).toBe(0);
      }
    });

    it('stops a founder taken off the pilot list reading even their own mark', async () => {
      const leaving = await insertFounder(ctx, await insertCompany(ctx));
      await insertMarkAs(leaving, otherAnswerId);
      await asServiceInTest(ctx.db, (sql) =>
        sql.query(`delete from network.pilot_list where person_id = $1`, [leaving.id]),
      );

      expect(await marksReadBy(leaving)).toBe(0);
    });
  });

  describe('the count', () => {
    beforeEach(async () => {
      await insertMarkAs(marker, otherAnswerId);
      await insertMarkAs(otherMarker, otherAnswerId);
    });

    function countsSeenBy(person: TestPerson): Promise<Record<string, unknown>[]> {
      return asPersonInTest(ctx.db, person.id, (sql) =>
        sql.query<Record<string, unknown>>(`select * from network.answer_helpful_counts()`),
      );
    }

    it('gives a founder with the network a number per answer, and no other column', async () => {
      for (const founder of [marker, mei]) {
        expect(await countsSeenBy(founder)).toEqual([
          { outcome_id: otherAnswerId, helpful_count: 2 },
        ]);
      }
    });

    it('gives staff, a coach and a founder off the pilot list nothing', async () => {
      for (const person of [staff, coach, founderOffThePilot]) {
        expect(await countsSeenBy(person)).toEqual([]);
      }
    });
  });

  describe('taking a mark back', () => {
    beforeEach(async () => {
      await insertMarkAs(marker, otherAnswerId);
    });

    it('lets a founder delete their own mark', async () => {
      await asPersonInTest(ctx.db, marker.id, (sql) =>
        sql.query(`delete from network.answer_helpful_marks where outcome_id = $1`, [
          otherAnswerId,
        ]),
      );

      expect(await storedMarks()).toEqual([]);
    });

    it('deletes nothing of another founder’s mark, whoever tries', async () => {
      for (const person of [otherMarker, mei, staff, coach, founderOffThePilot]) {
        const deleted = await asPersonInTest(ctx.db, person.id, (sql) =>
          sql.query<{ person_id: string }>(
            `delete from network.answer_helpful_marks where outcome_id = $1 returning person_id`,
            [otherAnswerId],
          ),
        );

        expect(deleted).toEqual([]);
      }
      expect(await storedMarks()).toEqual([{ outcome_id: otherAnswerId, person_id: marker.id }]);
    });

    it('lets nobody change a mark: there is no update', async () => {
      const refusal = await refusalOf(
        asPersonInTest(ctx.db, marker.id, (sql) =>
          sql.query(`update network.answer_helpful_marks set person_id = $1`, [otherMarker.id]),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
    });
  });

  it('takes the marks away with the answer', async () => {
    // An answer of this test's own, so the others keep theirs.
    const author = await insertFounder(ctx, await insertCompany(ctx));
    const shared = await shareAnswer(author, 'Wrote the job ad with two of our customers.');
    await insertMarkAs(marker, shared.answerId);

    await asServiceInTest(ctx.db, (sql) =>
      sql.query(`delete from network.blockers where id = $1`, [shared.blockerId]),
    );

    expect(await storedMarks()).toEqual([]);
  });
});
