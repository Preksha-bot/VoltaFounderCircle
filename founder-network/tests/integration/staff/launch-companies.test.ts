/**
 * Switching the launch companies on, against a real (in-memory) database (F14; ASSUMPTIONS I3;
 * Preksha, 12 Dec 2026): the founders of every company the OS holds under a launch name go on
 * the pilot list, a second run changes nothing, and nobody else is touched.
 *
 * The launch names here are made up (privacy rule 8): the service takes the list as an argument.
 * The features the staff service imports for the flag check and for a blocker's page are
 * replaced; this step calls none of them.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runAs } from '@/db/actor';
import { switchOnLaunchCompanies, type LaunchCompany } from '@/features/staff';

import { createTestContext, TEST_NOW, type TestContext } from '../../support/context';
import {
  insertCompany,
  insertFounder,
  insertTeamMember,
  type TestPerson,
} from '../../support/factories';

import { personHasNetwork, readPilotListIds } from './staff-fixtures';

vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

const MADE_UP_LAUNCH: readonly LaunchCompany[] = [
  { name: 'Harbour Loop' },
  { name: 'Tidewater Tools (Sam)', alsoKnownAs: ['Tidewater Tools'] },
  { name: 'Quiet Kettle' },
  { name: 'Nobody Home' },
];

let ctx: TestContext;
let harbourFounders: TestPerson[];
let tidewaterFounder: TestPerson;
let alreadyOn: TestPerson;
let outsider: TestPerson;

beforeAll(async () => {
  ctx = await createTestContext();
  // Stored with other case and spacing than the launch list has.
  const harbour = await insertCompany(ctx, { name: 'harbour  LOOP' });
  harbourFounders = [
    await insertFounder(ctx, harbour, { onPilotList: false }),
    await insertFounder(ctx, harbour, { onPilotList: false }),
  ];
  alreadyOn = await insertFounder(ctx, harbour, { onPilotList: true });
  await insertTeamMember(ctx, harbour);
  // Stored under the other spelling.
  const tidewater = await insertCompany(ctx, { name: 'Tidewater Tools' });
  tidewaterFounder = await insertFounder(ctx, tidewater, { onPilotList: false });
  // In the OS, with nobody who can sign in.
  await insertCompany(ctx, { name: 'Nobody Home' });
  // Not a launch company.
  const other = await insertCompany(ctx, { name: 'Harbour Loop Labs' });
  outsider = await insertFounder(ctx, other, { onPilotList: false });
});

afterAll(async () => {
  await ctx.db.close();
});

describe('switching the launch companies on', () => {
  it('puts every founder of a launch company on the pilot list and reports each company', async () => {
    const outcomes = await switchOnLaunchCompanies(ctx, MADE_UP_LAUNCH);

    expect(outcomes).toEqual([
      {
        name: 'Harbour Loop',
        status: 'switched_on',
        companiesMatched: 1,
        founders: 3,
        foundersAdded: 2,
      },
      {
        name: 'Tidewater Tools (Sam)',
        status: 'switched_on',
        companiesMatched: 1,
        founders: 1,
        foundersAdded: 1,
      },
      {
        name: 'Quiet Kettle',
        status: 'not_found',
        companiesMatched: 0,
        founders: 0,
        foundersAdded: 0,
      },
      {
        name: 'Nobody Home',
        status: 'no_founders',
        companiesMatched: 1,
        founders: 0,
        foundersAdded: 0,
      },
    ]);
    const onTheList = await readPilotListIds(ctx);
    for (const founder of [...harbourFounders, tidewaterFounder, alreadyOn]) {
      expect(onTheList).toContain(founder.id);
      expect(await personHasNetwork(ctx, founder.id)).toBe(true);
    }
  });

  it('records the run time as the day each new founder was switched on', async () => {
    const rows = await runAs(ctx.db, { kind: 'service' }, (sql) =>
      sql.query<{ added_at: Date }>(
        `select p.added_at from network.pilot_list p where p.person_id = $1`,
        [tidewaterFounder.id],
      ),
    );
    expect(rows[0]?.added_at.toISOString()).toBe(TEST_NOW);
  });

  it('leaves a founder of any other company off the list', async () => {
    expect(await readPilotListIds(ctx)).not.toContain(outsider.id);
    expect(await personHasNetwork(ctx, outsider.id)).toBe(false);
  });

  it('changes nothing when it is run again', async () => {
    const before = await readPilotListIds(ctx);
    const outcomes = await switchOnLaunchCompanies(ctx, MADE_UP_LAUNCH);

    expect(outcomes.map((outcome) => outcome.foundersAdded)).toEqual([0, 0, 0, 0]);
    expect(outcomes[0]).toMatchObject({ status: 'switched_on', founders: 3 });
    expect(await readPilotListIds(ctx)).toEqual(before);
  });

  it('switches nobody on when the list is empty', async () => {
    expect(await switchOnLaunchCompanies(ctx, [])).toEqual([]);
  });
});

describe('finding a launch company by its name (the key built in SQL and in TypeScript)', () => {
  it.each([
    ['a tab before it and two spaces inside it', '\tLantern  Works'],
    ['a tab inside it and a line break after it', 'Lantern\tWorks\n'],
    ['spaces around it and other capitals', '  lantern WORKS  '],
  ])(
    'finds a company stored with %s, and reports it under its launch name',
    async (_what, stored) => {
      const company = await insertCompany(ctx, { name: stored });
      const founder = await insertFounder(ctx, company, { onPilotList: false });

      const [outcome] = await switchOnLaunchCompanies(ctx, [{ name: 'Lantern Works' }]);

      expect(outcome).toMatchObject({ name: 'Lantern Works', status: 'switched_on' });
      expect(outcome?.foundersAdded).toBe(1);
      expect(await readPilotListIds(ctx)).toContain(founder.id);
    },
  );

  it('agrees with the database about a non-breaking space: found by neither, so reported as not found', async () => {
    const company = await insertCompany(ctx, { name: 'Gull\u00a0Rock Studio' });
    const founder = await insertFounder(ctx, company, { onPilotList: false });

    const outcomes = await switchOnLaunchCompanies(ctx, [{ name: 'Gull Rock Studio' }]);

    expect(outcomes).toEqual([
      {
        name: 'Gull Rock Studio',
        status: 'not_found',
        companiesMatched: 0,
        founders: 0,
        foundersAdded: 0,
      },
    ]);
    expect(await readPilotListIds(ctx)).not.toContain(founder.id);
  });
});

describe('two companies of the OS that share a launch name', () => {
  it('switches both on, counts their founders together, and says that two companies matched', async () => {
    const first = await insertCompany(ctx, { name: 'Twin Pines' });
    const second = await insertCompany(ctx, { name: 'twin  pines' });
    const founders = [
      await insertFounder(ctx, first, { onPilotList: false }),
      await insertFounder(ctx, second, { onPilotList: false }),
    ];

    const outcomes = await switchOnLaunchCompanies(ctx, [{ name: 'Twin Pines' }]);

    expect(outcomes).toEqual([
      {
        name: 'Twin Pines',
        status: 'switched_on',
        companiesMatched: 2,
        founders: 2,
        foundersAdded: 2,
      },
    ]);
    const onTheList = await readPilotListIds(ctx);
    for (const founder of founders) expect(onTheList).toContain(founder.id);
  });
});
