/**
 * The Founder directory's company card against a real (in-memory) database (F6; Preksha, 30 Nov:
 * logo, description, website and founder photo, each only when given; departs from Laura 20 Nov,
 * L4; connection C2 in `0016_directory_profiles.sql`; I3).
 *
 * The companies of this file cover each case: everything given; logo only; website and
 * description; a profile that hides the description; no profile at all; one of two listed
 * founders with a photo; a founder with a photo who is not on the consent list.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getFounderDirectory, type DirectoryEntry } from '@/features/board';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

/** What a company chose to show, as the stand-in OS keeps it. */
interface ProfileChoice {
  readonly logoUrl?: string | null;
  readonly websiteUrl?: string | null;
  readonly showsDescription?: boolean;
}

/** Writes a company's directory profile in the made-up OS, as the OS would. */
function insertProfile(
  ctx: TestContext,
  company: TestCompany,
  choice: ProfileChoice,
): Promise<unknown> {
  return asServiceInTest(ctx.db, (sql) =>
    sql.query(
      `insert into os.company_directory_profiles
         (company_id, logo_url, website_url, shows_description)
       values ($1, $2, $3, $4)`,
      [
        company.id,
        choice.logoUrl ?? null,
        choice.websiteUrl ?? null,
        choice.showsDescription ?? false,
      ],
    ),
  );
}

/** Gives a person a photo in the made-up OS. */
function setPhoto(ctx: TestContext, person: TestPerson, photoUrl: string): Promise<unknown> {
  return asServiceInTest(ctx.db, (sql) =>
    sql.query(`update os.people set photo_url = $2 where id = $1`, [person.id, photoUrl]),
  );
}

/** Counts the rows `person` can read from a view of ours. */
async function countRowsAs(ctx: TestContext, person: TestPerson, view: string): Promise<number> {
  // The view's name is a constant of this file, never input.
  const rows = await asPersonInTest(ctx.db, person.id, (sql) =>
    sql.query<{ row_count: number }>(`select count(*)::int as row_count from ${view}`),
  );
  return rows[0]?.row_count ?? 0;
}

/** The entry of one company, by name. */
function entryNamed(entries: readonly DirectoryEntry[], companyName: string): DirectoryEntry {
  const entry = entries.find((candidate) => candidate.companyName === companyName);
  if (entry === undefined) throw new Error(`${companyName} is not in the directory.`);
  return entry;
}

const FERRYBILL_DESCRIPTION = 'Invoices and bookings for small ferry operators';
const BRINEWATER_DESCRIPTION = 'Underwater acoustic sensors for fish farms';
const SPATWELL_DESCRIPTION = 'Grows oyster seed for small farms';
const GRANTWRIGHT_DESCRIPTION = 'Writes grant applications with founders';
const EMBER_DESCRIPTION = 'Heat pumps for northern homes';

describe('the directory card: what each company and founder gave', () => {
  let ctx: TestContext;
  let viewer: TestPerson;
  let founderOffThePilot: TestPerson;
  let colm: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    // A listed founder of a company with no profile: the one looking at the directory.
    viewer = await insertFounder(
      ctx,
      await insertCompany(ctx, { name: 'Ember North', description: EMBER_DESCRIPTION }),
      { fullName: 'Luc Thibodeau', saidYesToDirectory: true },
    );

    // Everything given; one listed founder with a photo, one with a photo who is not listed.
    const ferrybill = await insertCompany(ctx, {
      name: 'Ferrybill',
      description: FERRYBILL_DESCRIPTION,
    });
    await insertProfile(ctx, ferrybill, {
      logoUrl: '/directory/logos/ferrybill.svg',
      websiteUrl: 'https://ferrybill.example',
      showsDescription: true,
    });
    const leila = await insertFounder(ctx, ferrybill, {
      fullName: 'Leila Rahimi',
      saidYesToDirectory: true,
    });
    await setPhoto(ctx, leila, '/directory/photos/leila-rahimi.svg');
    colm = await insertFounder(ctx, ferrybill, { fullName: 'Colm Byrne' });
    await setPhoto(ctx, colm, '/directory/photos/colm-byrne.svg');

    // Logo only: no website, and the description is hidden.
    const brinewater = await insertCompany(ctx, {
      name: 'Brinewater Acoustics',
      description: BRINEWATER_DESCRIPTION,
    });
    await insertProfile(ctx, brinewater, { logoUrl: '/directory/logos/brinewater-acoustics.svg' });
    await insertFounder(ctx, brinewater, {
      fullName: 'Mira Kowalczyk',
      saidYesToDirectory: true,
    });

    // Website and description, no logo; one of two listed founders with a photo.
    const spatwell = await insertCompany(ctx, {
      name: 'Spatwell',
      description: SPATWELL_DESCRIPTION,
    });
    await insertProfile(ctx, spatwell, {
      websiteUrl: 'https://spatwell.example',
      showsDescription: true,
    });
    const ana = await insertFounder(ctx, spatwell, {
      fullName: 'Ana Lund',
      saidYesToDirectory: true,
    });
    await setPhoto(ctx, ana, '/directory/photos/ana-lund.svg');
    await insertFounder(ctx, spatwell, { fullName: 'Theo Marchand', saidYesToDirectory: true });

    // Logo and website, description hidden.
    const grantwright = await insertCompany(ctx, {
      name: 'Grantwright',
      description: GRANTWRIGHT_DESCRIPTION,
    });
    await insertProfile(ctx, grantwright, {
      logoUrl: '/directory/logos/grantwright.svg',
      websiteUrl: 'https://grantwright.example',
      showsDescription: false,
    });
    await insertFounder(ctx, grantwright, { fullName: 'Leah Morin', saidYesToDirectory: true });

    // Off the pilot list, on the consent list, with a profile: never shown, and sees nothing.
    const saltmarsh = await insertCompany(ctx, { name: 'Saltmarsh Analytics' });
    await insertProfile(ctx, saltmarsh, {
      logoUrl: '/directory/logos/saltmarsh.svg',
      showsDescription: true,
    });
    founderOffThePilot = await insertFounder(ctx, saltmarsh, {
      fullName: 'Ines Okafor',
      onPilotList: false,
      saidYesToDirectory: true,
    });
    await setPhoto(ctx, founderOffThePilot, '/directory/photos/ines-okafor.svg');
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  async function directoryOf(person: TestPerson): Promise<DirectoryEntry[]> {
    return getFounderDirectory(await personContext(ctx, person.id));
  }

  describe('getFounderDirectory', () => {
    it('gives a company that gave everything its logo, website, description and founder’s photo', async () => {
      expect(entryNamed(await directoryOf(viewer), 'Ferrybill')).toEqual({
        companyName: 'Ferrybill',
        companyDescription: FERRYBILL_DESCRIPTION,
        logoUrl: '/directory/logos/ferrybill.svg',
        websiteUrl: 'https://ferrybill.example',
        founders: [{ fullName: 'Leila Rahimi', photoUrl: '/directory/photos/leila-rahimi.svg' }],
      });
    });

    it('leaves out a founder who is not on the consent list, photo or not', async () => {
      const entries = await directoryOf(viewer);

      expect(entryNamed(entries, 'Ferrybill').founders.map((founder) => founder.fullName)).toEqual([
        'Leila Rahimi',
      ]);
      expect(JSON.stringify(entries)).not.toContain('Colm Byrne');
      expect(JSON.stringify(entries)).not.toContain('colm-byrne');
    });

    it('gives null for every detail that was not given: a logo-only company', async () => {
      expect(entryNamed(await directoryOf(viewer), 'Brinewater Acoustics')).toEqual({
        companyName: 'Brinewater Acoustics',
        companyDescription: null,
        logoUrl: '/directory/logos/brinewater-acoustics.svg',
        websiteUrl: null,
        founders: [{ fullName: 'Mira Kowalczyk', photoUrl: null }],
      });
    });

    it('puts both listed founders of one company on one entry, each with their own photo or none', async () => {
      expect(entryNamed(await directoryOf(viewer), 'Spatwell')).toEqual({
        companyName: 'Spatwell',
        companyDescription: SPATWELL_DESCRIPTION,
        logoUrl: null,
        websiteUrl: 'https://spatwell.example',
        founders: [
          { fullName: 'Ana Lund', photoUrl: '/directory/photos/ana-lund.svg' },
          { fullName: 'Theo Marchand', photoUrl: null },
        ],
      });
    });

    it('shows what a company does only when the company chose to show it', async () => {
      const entries = await directoryOf(viewer);
      const everything = JSON.stringify(entries);

      expect(entryNamed(entries, 'Grantwright').companyDescription).toBeNull();
      expect(entryNamed(entries, 'Ember North').companyDescription).toBeNull();
      expect(everything).not.toContain(GRANTWRIGHT_DESCRIPTION);
      expect(everything).not.toContain(BRINEWATER_DESCRIPTION);
      expect(everything).not.toContain(EMBER_DESCRIPTION);
    });

    it('lists a company with no profile by its name and founders only', async () => {
      expect(entryNamed(await directoryOf(viewer), 'Ember North')).toEqual({
        companyName: 'Ember North',
        companyDescription: null,
        logoUrl: null,
        websiteUrl: null,
        founders: [{ fullName: 'Luc Thibodeau', photoUrl: null }],
      });
    });

    it('lists companies by name, once each', async () => {
      const names = (await directoryOf(viewer)).map((entry) => entry.companyName);

      expect(names).toEqual([
        'Brinewater Acoustics',
        'Ember North',
        'Ferrybill',
        'Grantwright',
        'Spatwell',
      ]);
    });

    it('never shows the company or photo of a founder off the pilot list, and shows them nothing', async () => {
      const everything = JSON.stringify(await directoryOf(viewer));

      expect(everything).not.toContain('Saltmarsh Analytics');
      expect(everything).not.toContain('ines-okafor');
      expect(await directoryOf(founderOffThePilot)).toEqual([]);
    });
  });

  describe('the connection views (C2)', () => {
    it.each([
      'network.company_directory_profiles',
      'network.founder_photos',
      'network.directory_entries',
    ])('show nobody without the network anything: %s', async (view) => {
      expect(await countRowsAs(ctx, founderOffThePilot, view)).toBe(0);
    });

    it('show a founder with the network every profile and every founder’s photo', async () => {
      expect(await countRowsAs(ctx, viewer, 'network.company_directory_profiles')).toBe(5);
      expect(await countRowsAs(ctx, viewer, 'network.founder_photos')).toBe(4);
    });

    it('show Volta staff and coaches what founders see', async () => {
      const staff = await insertStaff(ctx);
      const coach = await insertCoach(ctx);

      for (const person of [staff, coach]) {
        expect(await countRowsAs(ctx, person, 'network.company_directory_profiles')).toBe(5);
      }
    });

    it('carry a description only for a company that chose to show it', async () => {
      const rows = await asPersonInTest(ctx.db, viewer.id, (sql) =>
        sql.query<{ description: string | null }>(
          `select p.description from network.company_directory_profiles p
           where p.description is not null order by p.description`,
        ),
      );

      // Spatwell, Ferrybill and Saltmarsh Analytics chose to show theirs; the view says nothing
      // of who is listed, which is the directory's own view's rule.
      expect(rows.map((row) => row.description)).toEqual([
        SPATWELL_DESCRIPTION,
        FERRYBILL_DESCRIPTION,
        'Makes a made-up product for made-up customers',
      ]);
    });

    it('give a signed-in person no way to write what a company shows or a founder’s photo', async () => {
      await expect(
        asPersonInTest(ctx.db, viewer.id, (sql) =>
          sql.query(
            `insert into os.company_directory_profiles (company_id, logo_url)
             select c.id, '/x.svg' from os.companies c where c.name = 'Ember North'`,
          ),
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        asPersonInTest(ctx.db, viewer.id, (sql) =>
          sql.query(`update os.people set photo_url = '/x.svg' where id = $1`, [viewer.id]),
        ),
      ).rejects.toThrow(/permission denied/);
    });
  });

  describe('the stand-in OS', () => {
    it.each([
      ['a logo', 'logo_url', 'javascript:alert(1)'],
      ['a logo', 'logo_url', '//elsewhere.example/logo.svg'],
      ['a website', 'website_url', 'http://ferrybill.example'],
      ['a website', 'website_url', '/about'],
    ])(
      'refuses %s at an address that is not safe to show: %s = %s',
      async (_what, column, address) => {
        const company = await insertCompany(ctx);

        await expect(
          asServiceInTest(ctx.db, (sql) =>
            sql.query(
              // The column name is one of this test's two constants, never input.
              `insert into os.company_directory_profiles (company_id, ${column}) values ($1, $2)`,
              [company.id, address],
            ),
          ),
        ).rejects.toThrow(/check constraint/);
      },
    );

    it('refuses a photo at an address that is not safe to show', async () => {
      await expect(setPhoto(ctx, viewer, 'data:image/svg+xml,<svg/>')).rejects.toThrow(
        /people_photo_url_is_a_picture_address/,
      );
    });
  });
});
