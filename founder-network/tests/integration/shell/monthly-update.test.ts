/**
 * STAND-IN. The stand-in monthly form's own state, its Save and its own Submit against a real
 * (in-memory) database (ASSUMPTIONS J3; connection C3's host; CONTRACTS, section 4, "The
 * stand-in form's Save"): one update per company per month, a draft that holds nothing of the
 * Founders Circle (privacy rule 5), and the stand-in OS's row rules tried as the wrong person.
 *
 * The matching feature gives the month (CONTRACTS, position 10). Its one pure function is used
 * as it is, so the form's month is seen to be the Atlantic month (E2), the month the blocker
 * section counts in too; the rest of the feature is not loaded.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { asPerson, asService } from '@/app-context/database';
import { selectUpdateDraft, upsertUpdateDraft } from '@/shell/repository';
import { EMPTY_UPDATE_ANSWERS } from '@/shell/schemas';
import {
  getMonthlyUpdateState,
  saveUpdateDraft,
  submitUpdateWithoutNetwork,
} from '@/shell/service';
import type { SaveUpdateDraftInput, UpdateAnswers } from '@/shell/types';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

vi.mock('@/features/board', () => ({ getNetworkMenuItem: vi.fn() }));
// The rest of the matching feature is not loaded, but the month IS its real rule: a double that
// read the month in UTC could not tell the Atlantic month from the UTC one (CONTRACTS, position
// 10; E2).
vi.mock('@/features/matching', async () => {
  const { atlanticMonthOf } = await import('@/features/matching/calendar');
  return { atlanticMonthOf };
});
vi.mock('@/prototype/seed', () => ({ ensureSeeded: vi.fn() }));

/** The month `TEST_NOW` falls in. */
const THIS_MONTH = '2026-11';

interface StoredDraft {
  answers: Record<string, unknown>;
  saved_by: string;
}

/** The form's answers: every question empty but the ones given. */
function answers(given: Partial<UpdateAnswers> = {}): UpdateAnswers {
  return { ...EMPTY_UPDATE_ANSWERS, ...given };
}

describe('the stand-in monthly form', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let coach: TestPerson;
  let staff: TestPerson;

  /** A company of its own for one test, with two founders, so no test depends on another. */
  async function companyWithTwoFounders(): Promise<{
    company: TestCompany;
    founder: TestPerson;
    coFounder: TestPerson;
  }> {
    const company = await insertCompany(ctx);
    const founder = await insertFounder(ctx, company);
    const coFounder = await insertFounder(ctx, company);
    return { company, founder, coFounder };
  }

  /** Puts a submitted update on record, as the OS's own Submit would have. */
  async function submitUpdate(
    company: TestCompany,
    submittedBy: TestPerson,
    answers: Record<string, unknown>,
  ): Promise<void> {
    await asService(ctx, (sql) =>
      sql.query(
        `insert into os.monthly_updates (company_id, month, answers, submitted_at, submitted_by)
         values ($1, $2, $3::jsonb, $4, $5)`,
        [company.id, THIS_MONTH, JSON.stringify(answers), TEST_NOW, submittedBy.id],
      ),
    );
  }

  async function readStoredDrafts(company: TestCompany): Promise<StoredDraft[]> {
    return asService(ctx, (sql) =>
      sql.query<StoredDraft>(
        `select d.answers, d.saved_by from os.monthly_update_drafts d where d.company_id = $1`,
        [company.id],
      ),
    );
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    coach = await insertCoach(ctx);
    staff = await insertStaff(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('getMonthlyUpdateState', () => {
    it.each([
      ['staff', () => staff],
      ['a coach', () => coach],
    ] as const)('gives %s no update to write', async (_who, person) => {
      const state = await getMonthlyUpdateState(await personContext(ctx, person().id));

      expect(state).toEqual({ kind: 'not_a_founder' });
    });

    it('starts the month open, with empty answers and the company in the title', async () => {
      const { company, founder } = await companyWithTwoFounders();

      const state = await getMonthlyUpdateState(await personContext(ctx, founder.id));

      expect(state).toEqual({
        kind: 'open',
        month: THIS_MONTH,
        companyName: company.name,
        draft: answers(),
        draftSavedAt: null,
      });
    });

    it('takes the month from the clock', async () => {
      const { founder } = await companyWithTwoFounders();
      const decemberCtx = await createTestContext({ db: ctx.db, now: '2026-12-03T15:00:00.000Z' });

      const state = await getMonthlyUpdateState(await personContext(decemberCtx, founder.id));

      expect(state).toMatchObject({ kind: 'open', month: '2026-12' });
    });

    it('takes the month in Atlantic time: the first hours of 1 December in UTC are still November', async () => {
      const { founder } = await companyWithTwoFounders();
      // 10 pm on 30 November in Halifax. The blocker section counts its month the same way, so
      // the form and the section it carries can never disagree on the last evening of a month.
      const lastEveningCtx = await createTestContext({
        db: ctx.db,
        now: '2026-12-01T02:00:00.000Z',
      });

      const state = await getMonthlyUpdateState(await personContext(lastEveningCtx, founder.id));

      expect(state).toMatchObject({ kind: 'open', month: '2026-11' });
    });

    it('shows the update as submitted to both co-founders once it is in', async () => {
      const { company, founder, coFounder } = await companyWithTwoFounders();
      await submitUpdate(company, founder, answers({ traction: 'A pilot signed' }));

      const mine = await getMonthlyUpdateState(await personContext(ctx, founder.id));
      const theirs = await getMonthlyUpdateState(await personContext(ctx, coFounder.id));

      expect(mine).toEqual({
        kind: 'submitted',
        month: THIS_MONTH,
        answers: answers({ traction: 'A pilot signed' }),
        submittedAt: new Date(TEST_NOW),
        submittedByName: founder.fullName,
        wasSubmittedByMe: true,
        canOpenNetwork: true,
      });
      expect(theirs).toMatchObject({
        kind: 'submitted',
        submittedByName: founder.fullName,
        wasSubmittedByMe: false,
      });
    });

    it('ignores a saved draft once the update is submitted', async () => {
      const { company, founder } = await companyWithTwoFounders();
      const founderCtx = await personContext(ctx, founder.id);
      await saveUpdateDraft(founderCtx, {
        answers: answers({ traction: 'A draft', volta_help: 'Still a draft' }),
      });
      await submitUpdate(company, founder, answers({ traction: 'The real one' }));

      const state = await getMonthlyUpdateState(founderCtx);

      expect(state).toMatchObject({
        kind: 'submitted',
        answers: answers({ traction: 'The real one' }),
      });
    });

    it('reads a submitted update with answers it does not know as no answer', async () => {
      const { company, founder } = await companyWithTwoFounders();
      await submitUpdate(company, founder, { an_older_question: 'Something' });

      const state = await getMonthlyUpdateState(await personContext(ctx, founder.id));

      expect(state).toMatchObject({
        kind: 'submitted',
        answers: answers(),
      });
    });

    it('does not offer the network to a founder who is not on the pilot list', async () => {
      const company = await insertCompany(ctx);
      const founder = await insertFounder(ctx, company, { onPilotList: false });
      await submitUpdate(company, founder, {});

      const state = await getMonthlyUpdateState(await personContext(ctx, founder.id));

      expect(state).toMatchObject({ kind: 'submitted', canOpenNetwork: false });
    });

    it('does not offer the network while the off switch is set', async () => {
      const { company, founder } = await companyWithTwoFounders();
      await submitUpdate(company, founder, {});

      const state = await getMonthlyUpdateState(await personContext(offCtx, founder.id));

      expect(state).toMatchObject({ kind: 'submitted', canOpenNetwork: false });
    });

    it("never shows another company's update", async () => {
      const { company, founder } = await companyWithTwoFounders();
      const { founder: outsider } = await companyWithTwoFounders();
      await submitUpdate(company, founder, answers({ traction: 'Ours only' }));

      const state = await getMonthlyUpdateState(await personContext(ctx, outsider.id));

      expect(state).toMatchObject({ kind: 'open', draft: { traction: '' } });
    });
  });

  describe('saveUpdateDraft', () => {
    it("keeps the form's own answers for this month", async () => {
      const { company, founder } = await companyWithTwoFounders();
      const founderCtx = await personContext(ctx, founder.id);

      const saved = await saveUpdateDraft(founderCtx, {
        answers: answers({ traction: 'We signed a pilot.', volta_help: 'A second one.' }),
      });

      expect(saved).toEqual({
        ok: true,
        value: { month: THIS_MONTH, savedAt: new Date(TEST_NOW) },
      });
      expect(await getMonthlyUpdateState(founderCtx)).toEqual({
        kind: 'open',
        month: THIS_MONTH,
        companyName: company.name,
        draft: answers({ traction: 'We signed a pilot.', volta_help: 'A second one.' }),
        draftSavedAt: new Date(TEST_NOW),
      });
    });

    it('keeps a Save made on the last evening of the month under that month, in Atlantic time', async () => {
      const { company, founder } = await companyWithTwoFounders();
      const lastEveningCtx = await createTestContext({
        db: ctx.db,
        now: '2026-12-01T02:00:00.000Z',
      });

      const saved = await saveUpdateDraft(await personContext(lastEveningCtx, founder.id), {
        answers: answers({ traction: 'Closed the month' }),
      });

      expect(saved).toMatchObject({ ok: true, value: { month: '2026-11' } });
      const months = await asService(ctx, (sql) =>
        sql.query<{ month: string }>(
          `select d.month from os.monthly_update_drafts d where d.company_id = $1`,
          [company.id],
        ),
      );
      expect(months).toEqual([{ month: '2026-11' }]);
    });

    it('keeps one draft per company: a second Save, by either co-founder, replaces the first', async () => {
      const { company, founder, coFounder } = await companyWithTwoFounders();
      await saveUpdateDraft(await personContext(ctx, founder.id), {
        answers: answers({ traction: 'First' }),
      });

      await saveUpdateDraft(await personContext(ctx, coFounder.id), {
        answers: answers({ traction: 'Second', volta_help: 'Next' }),
      });

      expect(await readStoredDrafts(company)).toEqual([
        { answers: answers({ traction: 'Second', volta_help: 'Next' }), saved_by: coFounder.id },
      ]);
      expect(await getMonthlyUpdateState(await personContext(ctx, founder.id))).toMatchObject({
        draft: answers({ traction: 'Second', volta_help: 'Next' }),
      });
    });

    it('stores nothing of the blocker section, whatever it is handed', async () => {
      const { company, founder } = await companyWithTwoFounders();
      // What a caller that skipped the schema could hand over: the service must still name the
      // questions one by one (privacy rule 5).
      const smuggled = {
        answers: {
          ...answers({ traction: 'Fine', volta_help: 'More' }),
          'network-new-blocker-1': 'An unfinished blocker about a named customer',
        },
      } as SaveUpdateDraftInput;

      const saved = await saveUpdateDraft(await personContext(ctx, founder.id), smuggled);

      expect(saved.ok).toBe(true);
      const [stored] = await readStoredDrafts(company);
      expect(Object.keys(stored?.answers ?? {}).sort()).toEqual(Object.keys(answers()).sort());
      expect(JSON.stringify(stored)).not.toContain('unfinished blocker');
    });

    it.each([
      ['staff', () => staff],
      ['a coach', () => coach],
    ] as const)('refuses %s: only a founder has an update', async (_who, person) => {
      const saved = await saveUpdateDraft(await personContext(ctx, person().id), {
        answers: answers({ traction: 'x' }),
      });

      expect(saved).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'founders_only' },
      });
    });

    it('refuses a Save once the update is submitted, and keeps nothing', async () => {
      const { company, founder, coFounder } = await companyWithTwoFounders();
      await submitUpdate(company, founder, answers({ traction: 'In' }));

      const saved = await saveUpdateDraft(await personContext(ctx, coFounder.id), {
        answers: answers({ traction: 'Too late' }),
      });

      expect(saved).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'update_already_submitted' },
      });
      expect(await readStoredDrafts(company)).toEqual([]);
    });

    it('saves for a founder who does not have the network, and while the off switch is set', async () => {
      const company = await insertCompany(ctx);
      const founder = await insertFounder(ctx, company, { onPilotList: false });

      const saved = await saveUpdateDraft(await personContext(offCtx, founder.id), {
        answers: answers({ traction: 'The form is the OS’s own' }),
      });

      expect(saved.ok).toBe(true);
      expect(await readStoredDrafts(company)).toHaveLength(1);
    });
  });

  describe('submitUpdateWithoutNetwork', () => {
    it("records the form's own answers as this month's update, from the app's clock", async () => {
      const company = await insertCompany(ctx);
      const founder = await insertFounder(ctx, company, { onPilotList: false });
      const founderCtx = await personContext(offCtx, founder.id);
      const given = answers({ mrr_cad: '5000', paying_customers: '12', coaching_interest: 'yes' });

      const submitted = await submitUpdateWithoutNetwork(founderCtx, { answers: given });

      expect(submitted).toEqual({ ok: true, value: { month: THIS_MONTH, wasMine: true } });
      expect(await getMonthlyUpdateState(founderCtx)).toMatchObject({
        kind: 'submitted',
        answers: given,
        submittedAt: new Date(TEST_NOW),
        wasSubmittedByMe: true,
      });
    });

    it("keeps a co-founder's update that was already in, and says these answers were dropped", async () => {
      const { company, founder, coFounder } = await companyWithTwoFounders();
      await submitUpdate(company, founder, answers({ traction: 'Theirs' }));

      const submitted = await submitUpdateWithoutNetwork(await personContext(ctx, coFounder.id), {
        answers: answers({ traction: 'Mine' }),
      });

      expect(submitted).toEqual({ ok: true, value: { month: THIS_MONTH, wasMine: false } });
      expect(await getMonthlyUpdateState(await personContext(ctx, coFounder.id))).toMatchObject({
        answers: { traction: 'Theirs' },
      });
    });

    it('is safe to press twice: the first Submit stays on record', async () => {
      const { founder } = await companyWithTwoFounders();
      const founderCtx = await personContext(ctx, founder.id);

      await submitUpdateWithoutNetwork(founderCtx, { answers: answers({ traction: 'First' }) });
      const again = await submitUpdateWithoutNetwork(founderCtx, {
        answers: answers({ traction: 'Second' }),
      });

      expect(again).toEqual({ ok: true, value: { month: THIS_MONTH, wasMine: true } });
      expect(await getMonthlyUpdateState(founderCtx)).toMatchObject({
        answers: { traction: 'First' },
      });
    });

    it('stores nothing of the blocker section, whatever it is handed', async () => {
      const { company, founder } = await companyWithTwoFounders();
      const smuggled = {
        answers: {
          ...answers({ traction: 'Fine' }),
          'network-new-blocker-1': 'An unfinished blocker about a named customer',
        },
      } as SaveUpdateDraftInput;

      await submitUpdateWithoutNetwork(await personContext(ctx, founder.id), smuggled);

      const [stored] = await asService(ctx, (sql) =>
        sql.query<{ answers: Record<string, unknown> }>(
          `select u.answers from os.monthly_updates u where u.company_id = $1`,
          [company.id],
        ),
      );
      expect(Object.keys(stored?.answers ?? {}).sort()).toEqual(Object.keys(answers()).sort());
    });

    it.each([
      ['staff', () => staff],
      ['a coach', () => coach],
    ] as const)('refuses %s: only a founder has an update', async (_who, person) => {
      const submitted = await submitUpdateWithoutNetwork(await personContext(ctx, person().id), {
        answers: answers(),
      });

      expect(submitted).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'founders_only' },
      });
    });
  });

  describe('the stand-in OS row rules, tried as the wrong person', () => {
    it("does not let a founder read another company's draft", async () => {
      const { company, founder } = await companyWithTwoFounders();
      const { founder: outsider } = await companyWithTwoFounders();
      await saveUpdateDraft(await personContext(ctx, founder.id), {
        answers: answers({ traction: 'Private to our company' }),
      });

      const seen = await asPerson(await personContext(ctx, outsider.id), (sql) =>
        selectUpdateDraft(sql, company.id, THIS_MONTH),
      );

      expect(seen).toBeNull();
    });

    it.each([
      ['staff', () => staff],
      ['a coach', () => coach],
    ] as const)('does not let %s read a draft', async (_who, person) => {
      const { company, founder } = await companyWithTwoFounders();
      await saveUpdateDraft(await personContext(ctx, founder.id), {
        answers: answers({ traction: 'Not submitted yet' }),
      });

      const seen = await asPerson(await personContext(ctx, person().id), (sql) =>
        selectUpdateDraft(sql, company.id, THIS_MONTH),
      );

      expect(seen).toBeNull();
    });

    it("does not let a founder save a draft for another company, or in a co-founder's name", async () => {
      const { company, founder, coFounder } = await companyWithTwoFounders();
      const { founder: outsider } = await companyWithTwoFounders();
      const draft = {
        companyId: company.id,
        month: THIS_MONTH,
        answers: { traction: 'Forged' },
        savedAt: new Date(TEST_NOW),
      };

      await expect(
        asPerson(await personContext(ctx, outsider.id), (sql) =>
          upsertUpdateDraft(sql, { ...draft, savedBy: outsider.id }),
        ),
      ).rejects.toMatchObject({ code: '42501' });
      await expect(
        asPerson(await personContext(ctx, founder.id), (sql) =>
          upsertUpdateDraft(sql, { ...draft, savedBy: coFounder.id }),
        ),
      ).rejects.toMatchObject({ code: '42501' });
      expect(await readStoredDrafts(company)).toEqual([]);
    });
  });
});
