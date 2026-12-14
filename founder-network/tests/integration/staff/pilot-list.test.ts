/**
 * The pilot list against a real (in-memory) database: who may read it, who may change it, and
 * that a change takes effect at once and deletes nothing (F14; spec 08 H5, H6; ASSUMPTIONS I3).
 *
 * The features the staff service imports for the flag check and for a blocker's page are replaced
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3); the pilot list calls none of them.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runAs } from '@/db/actor';
import { listPilotMembers, setPilotMembership } from '@/features/staff';
import { staffCopy } from '@/features/staff/copy';
import { addDays } from '@/lib/clock';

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
  insertStartingTopics,
  postBlocker,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { personHasNetwork, readPilotListIds } from './staff-fixtures';

vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

const NOW = new Date(TEST_NOW);

let ctx: TestContext;
let staff: TestPerson;
let coach: TestPerson;
let zebraCompany: TestCompany;
let alphaCompany: TestCompany;
let zoe: TestPerson;
let adaAtAlpha: TestPerson;
let benAtAlpha: TestPerson;

/** A founder of a new company who is not on the pilot list. */
async function founderOffThePilot(): Promise<TestPerson> {
  return insertFounder(ctx, await insertCompany(ctx), { onPilotList: false });
}

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
  staff = await insertStaff(ctx);
  coach = await insertCoach(ctx);
  zebraCompany = await insertCompany(ctx, { name: 'Zebra Mussel Labs' });
  alphaCompany = await insertCompany(ctx, { name: 'Alewife Analytics' });
  zoe = await insertFounder(ctx, zebraCompany, { fullName: 'Zoe Arsenault' });
  benAtAlpha = await insertFounder(ctx, alphaCompany, { fullName: 'Ben Comeau' });
  adaAtAlpha = await insertFounder(ctx, alphaCompany, { fullName: 'Ada LeBlanc' });
});

afterAll(async () => {
  await ctx.db.close();
});

describe('reading the pilot list (I3)', () => {
  it('shows Volta staff who is on it, by company name and then by name', async () => {
    const members = await listPilotMembers(await personContext(ctx, staff.id));

    expect(members.slice(0, 3)).toEqual([
      {
        founder: {
          personId: adaAtAlpha.id,
          fullName: 'Ada LeBlanc',
          companyName: 'Alewife Analytics',
        },
        addedAt: NOW,
      },
      {
        founder: {
          personId: benAtAlpha.id,
          fullName: 'Ben Comeau',
          companyName: 'Alewife Analytics',
        },
        addedAt: NOW,
      },
      {
        founder: { personId: zoe.id, fullName: 'Zoe Arsenault', companyName: 'Zebra Mussel Labs' },
        addedAt: NOW,
      },
    ]);
  });

  it('shows a coach nothing', async () => {
    expect(await listPilotMembers(await personContext(ctx, coach.id))).toEqual([]);
  });

  it('shows a founder nothing, not even their own row', async () => {
    expect(await listPilotMembers(await personContext(ctx, zoe.id))).toEqual([]);
  });
});

describe('changing the pilot list (I3; spec 08 H5)', () => {
  it('lets Volta staff add a founder, and the network is on for them at once', async () => {
    const newcomer = await founderOffThePilot();
    ctx.clock.set(addDays(NOW, 2));

    const result = await setPilotMembership(await personContext(ctx, staff.id), {
      personId: newcomer.id,
      isOnPilot: true,
    });
    ctx.clock.set(NOW);

    expect(result).toEqual({
      ok: true,
      value: { personId: newcomer.id, isOnPilot: true, changed: true },
    });
    expect(await personHasNetwork(ctx, newcomer.id)).toBe(true);
    expect((await personContext(ctx, newcomer.id)).person.hasNetworkAccess).toBe(true);
    const members = await listPilotMembers(await personContext(ctx, staff.id));
    expect(members.find((member) => member.founder.personId === newcomer.id)?.addedAt).toEqual(
      addDays(NOW, 2),
    );
  });

  it('lets Volta staff remove a founder: the network is off for them at once and nothing they posted is deleted', async () => {
    const leaver = await insertFounder(ctx, await insertCompany(ctx));
    const { blockerId } = await postBlocker(ctx, leaver);

    const result = await setPilotMembership(await personContext(ctx, staff.id), {
      personId: leaver.id,
      isOnPilot: false,
    });

    expect(result).toEqual({
      ok: true,
      value: { personId: leaver.id, isOnPilot: false, changed: true },
    });
    expect(await personHasNetwork(ctx, leaver.id)).toBe(false);
    expect((await personContext(ctx, leaver.id)).person.hasNetworkAccess).toBe(false);
    const kept = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ id: string }>(`select b.id from network.blockers b where b.id = $1`, [blockerId]),
    );
    expect(kept).toHaveLength(1);
  });

  it('is safe to press twice: a repeat changes nothing and says so', async () => {
    const newcomer = await founderOffThePilot();
    const staffCtx = await personContext(ctx, staff.id);

    await setPilotMembership(staffCtx, { personId: newcomer.id, isOnPilot: true });
    const addedAgain = await setPilotMembership(staffCtx, {
      personId: newcomer.id,
      isOnPilot: true,
    });
    await setPilotMembership(staffCtx, { personId: newcomer.id, isOnPilot: false });
    const removedAgain = await setPilotMembership(staffCtx, {
      personId: newcomer.id,
      isOnPilot: false,
    });

    expect(addedAgain).toMatchObject({ ok: true, value: { isOnPilot: true, changed: false } });
    expect(removedAgain).toMatchObject({ ok: true, value: { isOnPilot: false, changed: false } });
    expect((await readPilotListIds(ctx)).filter((id) => id === newcomer.id)).toEqual([]);
  });

  it('lets Volta staff remove a founder the Founder OS no longer knows, whose row is still on the list', async () => {
    // On the list, and in no connection view: as after the OS removed the person.
    const goneId = randomUUID();
    await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query(`insert into network.pilot_list (person_id, added_at) values ($1, $2)`, [
        goneId,
        NOW.toISOString(),
      ]),
    );
    const staffCtx = await personContext(ctx, staff.id);
    const listed = await listPilotMembers(staffCtx);

    const result = await setPilotMembership(staffCtx, { personId: goneId, isOnPilot: false });

    expect(listed.find((member) => member.founder.personId === goneId)?.founder.fullName).toBe(
      staffCopy.unknownFounder,
    );
    expect(result).toEqual({
      ok: true,
      value: { personId: goneId, isOnPilot: false, changed: true },
    });
    expect(await readPilotListIds(ctx)).not.toContain(goneId);
  });

  it('changes nothing, and says so, when asked to remove an id that is on no row', async () => {
    const listBefore = await readPilotListIds(ctx);

    const result = await setPilotMembership(await personContext(ctx, staff.id), {
      personId: randomUUID(),
      isOnPilot: false,
    });

    expect(result).toMatchObject({ ok: true, value: { isOnPilot: false, changed: false } });
    expect(await readPilotListIds(ctx)).toEqual(listBefore);
  });

  it('still answers "founder not found" for a removal whose id is not an id at all', async () => {
    const result = await setPilotMembership(await personContext(ctx, staff.id), {
      personId: 'zoe',
      isOnPilot: false,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'founder_not_found' },
    });
  });

  it('refuses a coach: a coach cannot manage the pilot list', async () => {
    const newcomer = await founderOffThePilot();
    const coachCtx = await personContext(ctx, coach.id);
    const listBefore = await readPilotListIds(ctx);

    const adding = await setPilotMembership(coachCtx, { personId: newcomer.id, isOnPilot: true });
    const removing = await setPilotMembership(coachCtx, { personId: zoe.id, isOnPilot: false });

    expect(adding).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(removing).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(await readPilotListIds(ctx)).toEqual(listBefore);
  });

  it('refuses a founder, who can neither add themselves nor remove another founder', async () => {
    const outsider = await founderOffThePilot();
    const listBefore = await readPilotListIds(ctx);

    const addingSelf = await setPilotMembership(await personContext(ctx, outsider.id), {
      personId: outsider.id,
      isOnPilot: true,
    });
    const removingOther = await setPilotMembership(await personContext(ctx, zoe.id), {
      personId: adaAtAlpha.id,
      isOnPilot: false,
    });

    expect(addingSelf).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
    expect(removingOther).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
    expect(await readPilotListIds(ctx)).toEqual(listBefore);
  });

  it('is refused by the row rules too, whatever the context says about the role (spec 08 H6)', async () => {
    const newcomer = await founderOffThePilot();
    const coachCtx = await personContext(ctx, coach.id);
    const claimsToBeStaff = { ...coachCtx, person: { ...coachCtx.person, role: 'staff' as const } };
    const listBefore = await readPilotListIds(ctx);

    const adding = await setPilotMembership(claimsToBeStaff, {
      personId: newcomer.id,
      isOnPilot: true,
    });
    const removing = await setPilotMembership(claimsToBeStaff, {
      personId: zoe.id,
      isOnPilot: false,
    });

    expect(adding).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    // A delete the row rule hides is not an error in Postgres: it finds no row to remove.
    expect(removing).toMatchObject({ ok: true, value: { changed: false } });
    expect(await readPilotListIds(ctx)).toEqual(listBefore);
    expect(await listPilotMembers(claimsToBeStaff)).toEqual([]);
  });

  it.each([
    ['an id the Founder OS does not know', (): string => randomUUID()],
    ['a coach', (): string => coach.id],
    ['a member of Volta staff', (): string => staff.id],
    ['something that is not an id', (): string => 'zoe'],
  ])('answers "founder not found" when switching on %s', async (_what, personIdOf) => {
    const listBefore = await readPilotListIds(ctx);

    const result = await setPilotMembership(await personContext(ctx, staff.id), {
      personId: personIdOf(),
      isOnPilot: true,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'founder_not_found' },
    });
    expect(await readPilotListIds(ctx)).toEqual(listBefore);
  });
});
