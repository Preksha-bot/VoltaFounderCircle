/**
 * The stand-in OS's draft store, `os.monthly_update_drafts`: what the stand-in monthly form's
 * "Save" button keeps (ASSUMPTIONS J3; spec 02 E1, G3).
 *
 * It is not ours and never goes to a real project, but it sits right beside the blocker section,
 * so two things are tested as rules: only the company's own founders read and write a draft, and
 * a draft can never hold a field of the Founders Circle (privacy rule 5: an unfinished blocker is
 * stored nowhere).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database } from '@/db/types';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  insertCompanyWithFounder,
  insertPerson,
  NOT_PERMITTED,
  NOW,
  refusalOf,
  UPDATE_MONTH,
  type TestCompany,
  type TestPerson,
} from './schema-fixtures';

const SAVE_DRAFT = `
  insert into os.monthly_update_drafts (company_id, month, answers, saved_at, saved_by)
  values ($1, $2, $3::jsonb, $4, $5)
  on conflict (company_id, month) do update
    set answers = excluded.answers, saved_at = excluded.saved_at, saved_by = excluded.saved_by`;

const LATER = '2026-11-21T09:00:00.000Z';

describe('os.monthly_update_drafts (stand-in)', () => {
  let db: Database;
  let coach: TestPerson;
  let staff: TestPerson;

  /** A company of its own for one test, with two founders, so no test depends on another. */
  async function companyWithTwoFounders(): Promise<{
    company: TestCompany;
    founder: TestPerson;
    coFounder: TestPerson;
  }> {
    const { company, founder } = await insertCompanyWithFounder(db);
    const coFounder = await insertPerson(db, 'founder', company);
    return { company, founder, coFounder };
  }

  function saveDraft(
    person: TestPerson,
    companyId: string,
    answers: Readonly<Record<string, string>>,
    at: string = NOW,
  ): Promise<unknown> {
    return asPersonInTest(db, person.id, (sql) =>
      sql.query(SAVE_DRAFT, [companyId, UPDATE_MONTH, JSON.stringify(answers), at, person.id]),
    );
  }

  /** The drafts of one company that `person` can read. */
  function readDrafts(
    person: TestPerson,
    company: TestCompany,
  ): Promise<{ answers: Record<string, string> }[]> {
    return asPersonInTest(db, person.id, (sql) =>
      sql.query<{ answers: Record<string, string> }>(
        `select d.answers from os.monthly_update_drafts d
         where d.month = $1 and d.company_id = $2`,
        [UPDATE_MONTH, company.id],
      ),
    );
  }

  beforeAll(async () => {
    db = await createTestDatabase();
    coach = await insertPerson(db, 'coach');
    staff = await insertPerson(db, 'staff');
  });

  afterAll(async () => {
    await db.close();
  });

  it('keeps the form’s own answers for the founder’s company', async () => {
    const { company, founder } = await companyWithTwoFounders();

    await saveDraft(founder, company.id, { highlights: 'Signed two pilots' });

    expect(await readDrafts(founder, company)).toEqual([
      { answers: { highlights: 'Signed two pilots' } },
    ]);
  });

  it('keeps one draft per company per month: a co-founder’s Save replaces it', async () => {
    const { company, founder, coFounder } = await companyWithTwoFounders();
    await saveDraft(founder, company.id, { highlights: 'Signed two pilots' });

    await saveDraft(coFounder, company.id, { highlights: 'Signed three pilots' }, LATER);

    expect(await readDrafts(founder, company)).toEqual([
      { answers: { highlights: 'Signed three pilots' } },
    ]);
    const [draft] = await asServiceInTest(db, (sql) =>
      sql.query<{ saved_by: string; drafts: number }>(
        `select d.saved_by, count(*) over ()::int as drafts
         from os.monthly_update_drafts d where d.company_id = $1`,
        [company.id],
      ),
    );
    expect(draft).toEqual({ saved_by: coFounder.id, drafts: 1 });
  });

  it('refuses a draft that carries a field of the Founders Circle, and keeps the draft it had (privacy rule 5)', async () => {
    const { company, founder } = await companyWithTwoFounders();
    await saveDraft(founder, company.id, { highlights: 'Signed three pilots' });

    const refusal = await refusalOf(
      saveDraft(founder, company.id, {
        highlights: 'Signed four pilots',
        'network-new-blocker-1': 'Acme Robotics will not sign',
      }),
    );

    expect(refusal).toBe('monthly_update_drafts_hold_nothing_of_the_network');
    expect(await readDrafts(founder, company)).toEqual([
      { answers: { highlights: 'Signed three pilots' } },
    ]);
  });

  it('refuses answers that are not a set of fields', async () => {
    const { company, founder } = await companyWithTwoFounders();

    const refusal = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(SAVE_DRAFT, [company.id, UPDATE_MONTH, '["a list"]', NOW, founder.id]),
      ),
    );

    expect(refusal).toBe('monthly_update_drafts_answers_are_fields');
  });

  it('shows a draft to both founders of the company and to nobody outside it: not another founder, a coach or staff', async () => {
    const { company, founder, coFounder } = await companyWithTwoFounders();
    const { founder: otherFounder } = await companyWithTwoFounders();
    await saveDraft(founder, company.id, { highlights: 'Ours only' });

    const seen = {
      founder: (await readDrafts(founder, company)).length,
      coFounder: (await readDrafts(coFounder, company)).length,
      otherFounder: (await readDrafts(otherFounder, company)).length,
      coach: (await readDrafts(coach, company)).length,
      staff: (await readDrafts(staff, company)).length,
    };

    expect(seen).toEqual({ founder: 1, coFounder: 1, otherFounder: 0, coach: 0, staff: 0 });
  });

  it('refuses a draft saved for another company, or in someone else’s name', async () => {
    const { company, founder, coFounder } = await companyWithTwoFounders();
    const { founder: otherFounder } = await companyWithTwoFounders();

    expect(await refusalOf(saveDraft(otherFounder, company.id, { highlights: 'x' }))).toBe(
      NOT_PERMITTED,
    );
    expect(
      await refusalOf(
        asPersonInTest(db, founder.id, (sql) =>
          sql.query(SAVE_DRAFT, [company.id, UPDATE_MONTH, '{}', NOW, coFounder.id]),
        ),
      ),
    ).toBe(NOT_PERMITTED);
  });

  it('refuses a draft from a coach or staff: they have no update to write', async () => {
    const { company } = await companyWithTwoFounders();

    expect(await refusalOf(saveDraft(coach, company.id, { highlights: 'x' }))).toBe(NOT_PERMITTED);
    expect(await refusalOf(saveDraft(staff, company.id, { highlights: 'x' }))).toBe(NOT_PERMITTED);
  });

  it('lets nobody signed in delete a draft or set its bookkeeping date', async () => {
    const { company, founder } = await companyWithTwoFounders();
    await saveDraft(founder, company.id, { highlights: 'Kept' });

    expect(
      await refusalOf(
        asPersonInTest(db, founder.id, (sql) =>
          sql.query(`delete from os.monthly_update_drafts where company_id = $1`, [company.id]),
        ),
      ),
    ).toBe(NOT_PERMITTED);
    expect(
      await refusalOf(
        asPersonInTest(db, founder.id, (sql) =>
          sql.query(`update os.monthly_update_drafts set created_at = $2 where company_id = $1`, [
            company.id,
            LATER,
          ]),
        ),
      ),
    ).toBe(NOT_PERMITTED);
    expect(await readDrafts(founder, company)).toHaveLength(1);
  });
});
