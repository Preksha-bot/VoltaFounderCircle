/**
 * The digest feature's own table, `network.digests_sent`, through its repository: one row per
 * founder per week, the claim that inserts nothing the second time, the row removed after a
 * failed hand-over, and that no signed-in person can read or write it (F8; spec 07 A4.4, A4.5,
 * D5; `docs/database.md`, sections 5, 6 and 10).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runAs } from '@/db/actor';
import type { SqlExecutor } from '@/db/types';
import {
  claimDigest,
  releaseDigestClaim,
  selectRecipientStates,
} from '@/features/digest/repository';
import { addDays } from '@/lib/clock';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  type TestPerson,
} from '../../support/factories';

const NOW = new Date(TEST_NOW);
const THIS_WEEK = '2026-W47';
const LAST_WEEK = '2026-W46';

/** Postgres's code for "the role may not do this to the table". */
const INSUFFICIENT_PRIVILEGE = '42501';

describe('network.digests_sent', () => {
  let ctx: TestContext;

  function asTheService<T>(work: (sql: SqlExecutor) => Promise<T>): Promise<T> {
    return runAs(ctx.db, { kind: 'service' }, work);
  }

  function asThePerson<T>(person: TestPerson, work: (sql: SqlExecutor) => Promise<T>): Promise<T> {
    return runAs(ctx.db, { kind: 'person', personId: person.id }, work);
  }

  async function newFounder(): Promise<TestPerson> {
    return (await insertCompanyWithFounder(ctx)).founder;
  }

  function claim(person: TestPerson, week: string, sentAt: Date = NOW): Promise<string | null> {
    return asTheService((sql) =>
      claimDigest(sql, { personId: person.id, week, contents: { askIds: [] }, sentAt }),
    );
  }

  async function rowCountOf(person: TestPerson): Promise<number> {
    const rows = await asTheService((sql) =>
      sql.query<{ id: string }>(`select d.id from network.digests_sent d where d.person_id = $1`, [
        person.id,
      ]),
    );
    return rows.length;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('claims a founder once for a week: the second claim inserts nothing', async () => {
    const founder = await newFounder();

    const first = await claim(founder, THIS_WEEK);
    const second = await claim(founder, THIS_WEEK);

    expect(first).toEqual(expect.any(String));
    expect(second).toBeNull();
    expect(await rowCountOf(founder)).toBe(1);
  });

  it('lets two runs at the same moment claim a founder only once', async () => {
    const founder = await newFounder();

    const claims = await Promise.all([claim(founder, THIS_WEEK), claim(founder, THIS_WEEK)]);

    expect(claims.filter((id) => id !== null)).toHaveLength(1);
    expect(await rowCountOf(founder)).toBe(1);
  });

  it('claims the same founder again for another week, and another founder for the same week', async () => {
    const founder = await newFounder();
    const other = await newFounder();

    expect(await claim(founder, LAST_WEEK, addDays(NOW, -7))).not.toBeNull();
    expect(await claim(founder, THIS_WEEK)).not.toBeNull();
    expect(await claim(other, THIS_WEEK)).not.toBeNull();
  });

  it('keeps the time of the run and the ids and counts it was given', async () => {
    const founder = await newFounder();
    const contents = { askIds: ['a'], thanksCount: 2 };

    await asTheService((sql) =>
      claimDigest(sql, { personId: founder.id, week: THIS_WEEK, contents, sentAt: NOW }),
    );

    const rows = await asTheService((sql) =>
      sql.query<{ sent_at: Date; contents: unknown }>(
        `select d.sent_at, d.contents from network.digests_sent d where d.person_id = $1`,
        [founder.id],
      ),
    );
    expect(rows).toEqual([{ sent_at: NOW, contents }]);
  });

  it('removes a claimed row, so the founder can be claimed again', async () => {
    const founder = await newFounder();
    const digestId = await claim(founder, THIS_WEEK);
    if (digestId === null) throw new Error('The first claim should have inserted a row.');

    await asTheService((sql) => releaseDigestClaim(sql, digestId));

    expect(await rowCountOf(founder)).toBe(0);
    expect(await claim(founder, THIS_WEEK)).not.toBeNull();
  });

  it('reads, for several founders at once and in the order asked, what the job needs to know', async () => {
    const hadThisWeek = await newFounder();
    const hadLastWeekOnly = await newFounder();
    const neverHadOne = await newFounder();
    const company = await insertCompany(ctx);
    const offThePilot = await insertFounder(ctx, company, { onPilotList: false });
    await claim(hadThisWeek, LAST_WEEK, addDays(NOW, -7));
    await claim(hadThisWeek, THIS_WEEK);
    await claim(hadLastWeekOnly, LAST_WEEK, addDays(NOW, -7));

    const states = await asTheService((sql) =>
      selectRecipientStates(
        sql,
        [neverHadOne.id, hadThisWeek.id, offThePilot.id, hadLastWeekOnly.id],
        THIS_WEEK,
      ),
    );

    expect(states).toEqual([
      {
        personId: neverHadOne.id,
        hasNetwork: true,
        hasThisWeeksDigest: false,
        lastSentAt: null,
      },
      { personId: hadThisWeek.id, hasNetwork: true, hasThisWeeksDigest: true, lastSentAt: NOW },
      {
        personId: offThePilot.id,
        hasNetwork: false,
        hasThisWeeksDigest: false,
        lastSentAt: null,
      },
      {
        personId: hadLastWeekOnly.id,
        hasNetwork: true,
        hasThisWeeksDigest: false,
        lastSentAt: addDays(NOW, -7),
      },
    ]);
  });

  it('reads nothing when no founder is asked about', async () => {
    expect(await asTheService((sql) => selectRecipientStates(sql, [], THIS_WEEK))).toEqual([]);
  });

  describe('as a signed-in person', () => {
    it('shows no row to anyone: not the founder it is about, not a coach, not staff', async () => {
      const founder = await newFounder();
      await claim(founder, THIS_WEEK);

      for (const person of [founder, await insertCoach(ctx), await insertStaff(ctx)]) {
        await expect(
          asThePerson(person, (sql) => sql.query(`select d.id from network.digests_sent d`)),
        ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
      }
    });

    it('refuses a claim made as a founder, so nobody can stop their own or another email', async () => {
      const founder = await newFounder();
      const other = await newFounder();

      for (const target of [founder, other]) {
        await expect(
          asThePerson(founder, (sql) =>
            claimDigest(sql, { personId: target.id, week: THIS_WEEK, contents: {}, sentAt: NOW }),
          ),
        ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
      }
      expect(await rowCountOf(founder)).toBe(0);
      expect(await rowCountOf(other)).toBe(0);
    });

    it('refuses removing a row as a founder, so nobody can make the job send twice', async () => {
      const founder = await newFounder();
      const digestId = await claim(founder, THIS_WEEK);
      if (digestId === null) throw new Error('The claim should have inserted a row.');

      await expect(
        asThePerson(founder, (sql) => releaseDigestClaim(sql, digestId)),
      ).rejects.toMatchObject({ code: INSUFFICIENT_PRIVILEGE });
      expect(await rowCountOf(founder)).toBe(1);
    });
  });
});
