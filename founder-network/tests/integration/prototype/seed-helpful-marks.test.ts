/**
 * PROTOTYPE ONLY. The seed's "This helped" marks against a real (in-memory) database (Preksha,
 * 30 Nov; ASSUMPTIONS F7; `src/prototype/seed/answer-helpful-marks.ts`): Find help starts with
 * counts of 5, 3 and 1, nobody of the walk-through has a mark of their own, and the top-up
 * never adds to or undoes what founders pressed since.
 *
 * Each test seeds a database of its own, so the tests pass in any order (standards, section 9).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  listAnswersForFindHelp,
  markAnswerHelpful,
  type AnswerHelpfulMarks,
} from '@/features/board';
import { planHelpfulMarks } from '@/prototype/seed/answer-helpful-marks';
import { seedId } from '@/prototype/seed/ids';
import { ensureSeeded, resetAndSeed } from '@/prototype/seed/service';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asServiceInTest } from '../../support/database';

const personId = (datasetId: string): string => seedId('person', datasetId);

/** The founder the walk-through signs in as first (Crewlight), and Loomstack's founder. */
const TOMASZ = 'F14';
const SOFIA = 'F22';

/** The seeded answers, by the dataset row of the blocker each one closed. */
type AnswerRow = 'B48' | 'B34' | 'B02';

describe('the seed’s "This helped" marks (F7)', () => {
  let ctx: TestContext;

  /** The answer id of each seeded answer, read as the service. */
  async function answerIds(): Promise<Record<AnswerRow, string>> {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ blocker_id: string; outcome_id: string }>(
        `select o.blocker_id, a.outcome_id
         from network.shared_answers a
         join network.outcomes o on o.id = a.outcome_id`,
      ),
    );
    const byBlocker = new Map(rows.map((row) => [row.blocker_id, row.outcome_id]));
    const idOf = (row: AnswerRow): string => {
      const answerId = byBlocker.get(seedId('blocker', row));
      if (answerId === undefined) throw new Error(`${row} has no shared answer.`);
      return answerId;
    };
    return { B48: idOf('B48'), B34: idOf('B34'), B02: idOf('B02') };
  }

  /** What Find help shows `datasetId` of each seeded answer's "This helped". */
  async function marksSeenBy(datasetId: string): Promise<Record<AnswerRow, AnswerHelpfulMarks>> {
    const ids = await answerIds();
    const list = await listAnswersForFindHelp(await personContext(ctx, personId(datasetId)), {
      topicId: null,
    });
    const helpfulOf = (row: AnswerRow): AnswerHelpfulMarks => {
      const answer = list.answers.find((candidate) => candidate.answerId === ids[row]);
      if (answer === undefined) throw new Error(`Find help does not list ${row}.`);
      return answer.helpful;
    };
    return { B48: helpfulOf('B48'), B34: helpfulOf('B34'), B02: helpfulOf('B02') };
  }

  function countMarks(): Promise<number> {
    return asServiceInTest(ctx.db, async (sql) => {
      const rows = await sql.query<{ total: number }>(
        `select count(*)::int as total from network.answer_helpful_marks`,
      );
      return rows[0]?.total ?? -1;
    });
  }

  beforeEach(async () => {
    ctx = await createTestContext();
    await ensureSeeded(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('starts Find help with counts of 5, 3 and 1, none of them Tomasz’s own', async () => {
    expect(await marksSeenBy(TOMASZ)).toEqual({
      B48: { kind: 'can_mark', count: 5, isMarkedByMe: false },
      B34: { kind: 'can_mark', count: 3, isMarkedByMe: false },
      B02: { kind: 'can_mark', count: 1, isMarkedByMe: false },
    });
  });

  it('shows Sofia her own company’s answer with its count and no button', async () => {
    expect((await marksSeenBy(SOFIA)).B34).toEqual({ kind: 'own_company', count: 3 });
  });

  it('writes every planned mark: each marker is of another company and has the network', async () => {
    expect(await countMarks()).toBe(planHelpfulMarks().length);
    const foundersOfTheAnswer = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ total: number }>(
        `select count(*)::int as total
         from network.answer_helpful_marks m
         join network.outcomes o on o.id = m.outcome_id
         join network.blockers b on b.id = o.blocker_id
         join os.people p on p.id = m.person_id
         where p.company_id = b.company_id or not network.person_has_network(m.person_id)`,
      ),
    );
    expect(foundersOfTheAnswer).toEqual([{ total: 0 }]);
  });

  it('shows a marker their own mark as pressed', async () => {
    // F13 marked both B48 and B02 (`answer-helpful-marks.ts`).
    const seen = await marksSeenBy('F13');

    expect(seen.B48).toEqual({ kind: 'can_mark', count: 5, isMarkedByMe: true });
    expect(seen.B34).toEqual({ kind: 'can_mark', count: 3, isMarkedByMe: false });
  });

  it('adds nothing on a later visit, and does not put back a mark a founder took off', async () => {
    const ids = await answerIds();
    await markAnswerHelpful(await personContext(ctx, personId('F13')), {
      answerId: ids.B02,
      isHelpful: false,
    });

    await ensureSeeded(ctx);

    expect(await countMarks()).toBe(planHelpfulMarks().length - 1);
    expect((await marksSeenBy(TOMASZ)).B02).toMatchObject({ count: 0 });
  });

  it('gives a database seeded before "This helped" existed its marks on the next visit', async () => {
    await asServiceInTest(ctx.db, (sql) => sql.query(`delete from network.answer_helpful_marks`));

    await ensureSeeded(ctx);

    expect(await countMarks()).toBe(planHelpfulMarks().length);
  });

  it('gives the same counts again after a reset, whatever founders pressed before it', async () => {
    const ids = await answerIds();
    await markAnswerHelpful(await personContext(ctx, personId(TOMASZ)), {
      answerId: ids.B02,
      isHelpful: true,
    });

    await resetAndSeed(ctx);

    expect(await marksSeenBy(TOMASZ)).toEqual({
      B48: { kind: 'can_mark', count: 5, isMarkedByMe: false },
      B34: { kind: 'can_mark', count: 3, isMarkedByMe: false },
      B02: { kind: 'can_mark', count: 1, isMarkedByMe: false },
    });
  });
});
