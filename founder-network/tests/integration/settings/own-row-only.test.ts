/**
 * The privacy rule of the settings feature, tried as the wrong person: a person reads and writes
 * their own settings row and no other (`docs/database.md`, section 6).
 *
 * A settings row holds an email address, a Slack member ID, two links, the email switches and the
 * founder's own choice about the directory. None of it may reach another founder, a co-founder, a
 * coach or staff through this feature. The service tests show that a use case touches the
 * caller's row; the tests here go one level down and name SOMEONE ELSE'S row in this feature's
 * own statements, as a request with a forged id would, and expect the row rules to leave it alone.
 *
 * The same holds for Volta's consent list (connection C11; Laura 20 Nov, L4): the settings
 * feature tells a founder their OWN answer on the consent form and their own choice, and nothing
 * it returns to anyone says what another founder answered or chose. Other founders see only who
 * is in the directory, never why.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { PersonContext } from '@/app-context/types';
import { readOwnDirectoryConsent } from '@/connections/os/os-data';
import {
  getMyContactDetails,
  getNetworkSettingsSection,
  listDigestPreferencesForJob,
  setDigestSwitch,
  setDirectoryListing,
  stopDigest,
  updateContactDetails,
} from '@/features/settings';
import {
  ensureMySettings,
  selectDigestSwitches,
  switchDigestOff,
  updateContactDetails as saveContactDetails,
  updateDigestSwitches,
  updateDirectoryChoice,
} from '@/features/settings/repository';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest } from '../../support/database';
import {
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { readStoredSettings, type StoredSettingsRow } from './settings-rows';

vi.mock('@/features/board', () => ({
  listMyBeenThere: () => Promise.resolve([]),
  MyBeenThereList: () => null,
}));

const OWNER_DETAILS = {
  email: 'owner@brightwater.example',
  slackMemberId: 'U0OWNER123',
  bookingUrl: 'https://cal.example/owner',
  videoUrl: 'https://video.example/owner',
};

describe("a person's settings row is theirs alone", () => {
  let ctx: TestContext;
  let owner: TestPerson;
  let ownerCompany: TestCompany;
  let coFounder: TestPerson;
  let otherFounder: TestPerson;
  let founderOffThePilot: TestPerson;
  let coach: TestPerson;
  let staff: TestPerson;
  let ownerRow: StoredSettingsRow | null;

  /** Everyone who is not the owner, each with the reason they might expect to get in. */
  function everyoneElse(): readonly (readonly [string, TestPerson])[] {
    return [
      ['a founder of another company', otherFounder],
      ['a co-founder of the same company', coFounder],
      ['a founder who is not on the pilot list', founderOffThePilot],
      ['a coach', coach],
      ['a member of staff', staff],
    ];
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    const { company, founder } = await insertCompanyWithFounder(ctx);
    owner = founder;
    ownerCompany = company;
    coFounder = await insertFounder(ctx, company);
    founderOffThePilot = await insertFounder(ctx, company, { onPilotList: false });
    otherFounder = (await insertCompanyWithFounder(ctx)).founder;
    coach = await insertCoach(ctx);
    staff = await insertStaff(ctx);

    const ownerCtx = await personContext(ctx, owner.id);
    await updateContactDetails(ownerCtx, OWNER_DETAILS);
    await setDigestSwitch(ownerCtx, { name: 'asks_part', isOn: false });
    await setDirectoryListing(ownerCtx, { isListed: true });
    ownerRow = await readStoredSettings(ctx, owner.id);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('starts from an owner whose row holds something worth protecting', () => {
    expect(ownerRow).toEqual({
      is_digest_on: true,
      is_replies_part_on: true,
      is_asks_part_on: false,
      is_thanks_part_on: true,
      is_status_part_on: true,
      email: OWNER_DETAILS.email,
      slack_member_id: OWNER_DETAILS.slackMemberId,
      booking_url: OWNER_DETAILS.bookingUrl,
      video_url: OWNER_DETAILS.videoUrl,
      directory_choice: 'listed',
    });
  });

  describe('reading', () => {
    it("shows each founder their own settings, never another founder's", async () => {
      for (const person of [otherFounder, coFounder]) {
        const personCtx = await personContext(ctx, person.id);

        const view = await getNetworkSettingsSection(personCtx);
        const contact = await getMyContactDetails(personCtx);

        expect(view?.settings.contact.email).toBe(person.email);
        expect(view?.settings.switches.isAsksPartOn).toBe(true);
        expect(view?.settings.directory).toEqual({
          choice: 'none',
          isOnConsentList: false,
          isListed: false,
        });
        expect(contact).toEqual({
          email: person.email,
          slackMemberId: null,
          bookingUrl: null,
          videoUrl: null,
        });
        expect(JSON.stringify([view, contact])).not.toContain('owner');
      }
    });

    it("gives nobody else the owner's row, even when the statement names it", async () => {
      for (const [who, person] of everyoneElse()) {
        const rows = await asPersonInTest(ctx.db, person.id, (sql) =>
          sql.query<{ person_id: string }>(
            `select s.person_id from network.network_settings s where s.person_id = $1`,
            [owner.id],
          ),
        );

        expect(rows, who).toEqual([]);
      }
    });

    it('gives a signed-in person no rows but their own when the statement names none', async () => {
      for (const [who, person] of everyoneElse()) {
        const rows = await asPersonInTest(ctx.db, person.id, (sql) =>
          sql.query<{ person_id: string }>(`select s.person_id from network.network_settings s`),
        );

        expect(
          rows.every((row) => row.person_id === person.id),
          who,
        ).toBe(true);
      }
    });

    it("does not give a signed-in person the job's read of other people's switches", async () => {
      for (const [who, person] of everyoneElse()) {
        const switches = await asPersonInTest(ctx.db, person.id, (sql) =>
          selectDigestSwitches(sql, [owner.id]),
        );

        expect(switches, who).toEqual([]);
      }
    });

    it("returns the caller's own row from the ensure function, whoever else has one", async () => {
      const mine = await asPersonInTest(ctx.db, otherFounder.id, ensureMySettings);

      expect(mine?.contact.email).toBe(otherFounder.email);
    });

    it('lists a founder in the directory with nothing of their settings row beside them', async () => {
      const rows = await asPersonInTest(ctx.db, otherFounder.id, (sql) =>
        sql.query<Record<string, unknown>>(
          `select d.person_id, d.full_name, d.company_id, d.company_name, d.company_description
           from network.directory_entries d
           where d.person_id = $1`,
          [owner.id],
        ),
      );

      expect(rows).toHaveLength(1);
      const shown = JSON.stringify(rows);
      expect(shown).not.toContain(OWNER_DETAILS.email);
      expect(shown).not.toContain(OWNER_DETAILS.slackMemberId);
      expect(shown).not.toContain(OWNER_DETAILS.bookingUrl);
      expect(shown).not.toContain(OWNER_DETAILS.videoUrl);
    });
  });

  describe('writing', () => {
    it("leaves the owner's row alone when another founder changes their own settings", async () => {
      // Two founders of this test's own, so no other test sees what they change here.
      const newCoFounder = await insertFounder(ctx, ownerCompany);
      const { founder: newOtherFounder } = await insertCompanyWithFounder(ctx);

      for (const person of [newOtherFounder, newCoFounder]) {
        const personCtx: PersonContext = await personContext(ctx, person.id);

        await setDigestSwitch(personCtx, { name: 'digest', isOn: false });
        await setDirectoryListing(personCtx, { isListed: true });
        await updateContactDetails(personCtx, { bookingUrl: 'https://cal.example/someone-else' });
      }

      expect(await readStoredSettings(ctx, owner.id)).toEqual(ownerRow);
    });

    it("changes nothing when a switch statement names the owner's row", async () => {
      for (const [who, person] of everyoneElse()) {
        const changed = await asPersonInTest(ctx.db, person.id, (sql) =>
          updateDigestSwitches(sql, owner.id, { isDigestOn: false, isAsksPartOn: true }),
        );

        expect(changed, who).toBeNull();
      }
      expect(await readStoredSettings(ctx, owner.id)).toEqual(ownerRow);
    });

    it("changes nothing when a contact statement names the owner's row", async () => {
      for (const [who, person] of everyoneElse()) {
        const changed = await asPersonInTest(ctx.db, person.id, (sql) =>
          saveContactDetails(sql, owner.id, {
            email: 'someone-else@intruder.example',
            slackMemberId: null,
            bookingUrl: 'https://cal.example/intruder',
            videoUrl: null,
          }),
        );

        expect(changed, who).toBeNull();
      }
      expect(await readStoredSettings(ctx, owner.id)).toEqual(ownerRow);
    });

    it("changes nothing when a directory statement names the owner's row", async () => {
      for (const [who, person] of everyoneElse()) {
        const changed = await asPersonInTest(ctx.db, person.id, (sql) =>
          updateDirectoryChoice(sql, owner.id, 'hidden'),
        );

        expect(changed, who).toBeNull();
      }
      expect(await readStoredSettings(ctx, owner.id)).toEqual(ownerRow);
    });

    it("refuses the stop statement from a signed-in person who names the owner's row", async () => {
      // "Stop these emails" runs as the service, for the person a verified link names. The same
      // statement sent by a signed-in person must not stop somebody else's email.
      for (const [who, person] of everyoneElse()) {
        const attempt = asPersonInTest(ctx.db, person.id, (sql) => switchDigestOff(sql, owner.id));

        await expect(attempt, who).rejects.toMatchObject({ code: '42501' });
      }
      expect(await readStoredSettings(ctx, owner.id)).toEqual(ownerRow);
    });

    it('refuses a row written in the name of someone else', async () => {
      const { founder: newcomer } = await insertCompanyWithFounder(ctx);

      const attempt = asPersonInTest(ctx.db, otherFounder.id, (sql) =>
        sql.query(
          `insert into network.network_settings (person_id, email, directory_choice)
           values ($1, $2, 'listed')`,
          [newcomer.id, 'someone-else@intruder.example'],
        ),
      );

      await expect(attempt).rejects.toMatchObject({ code: '42501' });
      expect(await readStoredSettings(ctx, newcomer.id)).toBeNull();
    });
  });

  describe("Volta's consent list and the directory choice (C11; L4)", () => {
    let company: TestCompany;
    /** Said yes on the consent form, then switched themselves off. */
    let saidYesThenHid: TestPerson;
    /** Said no on the consent form, then switched themselves on. */
    let saidNoThenListed: TestPerson;
    /** Said yes on the consent form and never used the switch. */
    let saidYesOnly: TestPerson;

    beforeAll(async () => {
      company = await insertCompany(ctx);
      saidYesThenHid = await insertFounder(ctx, company, { saidYesToDirectory: true });
      saidNoThenListed = await insertFounder(ctx, company, { saidYesToDirectory: false });
      saidYesOnly = await insertFounder(ctx, company, { saidYesToDirectory: true });
      await setDirectoryListing(await personContext(ctx, saidYesThenHid.id), { isListed: false });
      await setDirectoryListing(await personContext(ctx, saidNoThenListed.id), { isListed: true });
    });

    it("tells each founder their own answer and their own choice, never a co-founder's", async () => {
      const neverAnswered = await insertFounder(ctx, company);

      const views = await Promise.all(
        [saidYesThenHid, saidNoThenListed, saidYesOnly, neverAnswered].map(async (person) => {
          const view = await getNetworkSettingsSection(await personContext(ctx, person.id));
          return view?.settings.directory;
        }),
      );

      // Four founders of ONE company, each with a different answer: nobody's leaks into another's.
      expect(views).toEqual([
        { choice: 'hidden', isOnConsentList: true, isListed: false },
        { choice: 'listed', isOnConsentList: false, isListed: true },
        { choice: 'none', isOnConsentList: true, isListed: true },
        { choice: 'none', isOnConsentList: false, isListed: false },
      ]);
    });

    it("reads the consent list for the caller alone: the feature's one read says nothing of anyone else", async () => {
      expect(await asPersonInTest(ctx.db, saidYesOnly.id, readOwnDirectoryConsent)).toBe(true);

      for (const [who, person] of everyoneElse()) {
        const answer = await asPersonInTest(ctx.db, person.id, readOwnDirectoryConsent);

        expect(answer, who).toBe(false);
      }
    });

    it("gives no other founder and no coach a founder's answer on the consent form, even by name", async () => {
      // Staff keep the consent list, so the connection shows them every row. Nobody else.
      const people: readonly (readonly [string, TestPerson])[] = [
        ...everyoneElse().filter(([, person]) => person.id !== staff.id),
        ['a co-founder of theirs', await insertFounder(ctx, company)],
      ];

      for (const [who, person] of people) {
        const rows = await asPersonInTest(ctx.db, person.id, (sql) =>
          sql.query<{ person_id: string }>(
            `select c.person_id from network.directory_consents c where c.person_id = any($1::uuid[])`,
            [[saidYesThenHid.id, saidYesOnly.id]],
          ),
        );

        expect(rows, who).toEqual([]);
      }
    });

    it("gives nobody else a founder's directory choice, even when the statement names their row", async () => {
      const people: readonly (readonly [string, TestPerson])[] = [
        ...everyoneElse(),
        ['a co-founder of theirs', await insertFounder(ctx, company)],
      ];

      for (const [who, person] of people) {
        const rows = await asPersonInTest(ctx.db, person.id, (sql) =>
          sql.query<{ directory_choice: string }>(
            `select s.directory_choice from network.network_settings s
             where s.person_id = any($1::uuid[])`,
            [[saidYesThenHid.id, saidNoThenListed.id]],
          ),
        );

        expect(rows, who).toEqual([]);
      }
    });

    it('shows other founders who is in the directory, never why: by the consent list or by their own switch', async () => {
      const rows = await asPersonInTest(ctx.db, otherFounder.id, (sql) =>
        sql.query<{ person_id: string; entry: Record<string, unknown> }>(
          `select d.person_id, to_jsonb(d) as entry
           from network.directory_entries d
           where d.person_id = any($1::uuid[])`,
          [[saidYesThenHid.id, saidNoThenListed.id, saidYesOnly.id]],
        ),
      );

      // The founder who switched off is simply absent; the other two look exactly alike.
      expect(rows.map((row) => row.person_id).sort()).toEqual(
        [saidNoThenListed.id, saidYesOnly.id].sort(),
      );
      // The card's details (Preksha, 30 Nov) are what the company and founder gave: nothing of
      // the consent list or the switch.
      for (const row of rows) {
        expect(Object.keys(row.entry).sort()).toEqual([
          'company_description',
          'company_id',
          'company_logo_url',
          'company_name',
          'company_website_url',
          'full_name',
          'person_id',
          'photo_url',
        ]);
      }
    });

    it('hands the jobs and the other features nothing about the directory', async () => {
      const personCtx = await personContext(ctx, saidYesThenHid.id);

      const [preferences] = await listDigestPreferencesForJob(ctx, {
        personIds: [saidYesThenHid.id],
      });
      const contact = await getMyContactDetails(personCtx);
      const switched = await setDigestSwitch(personCtx, { name: 'status_part', isOn: true });
      const stopped = await stopDigest(ctx, { personId: saidYesOnly.id });

      const handedOver = JSON.stringify([preferences, contact, switched, stopped]);
      expect(handedOver).not.toMatch(/hidden|listed|consent|directory/i);
      expect(Object.keys(preferences ?? {}).sort()).toEqual(['personId', 'switches']);
      expect(Object.keys(contact ?? {}).sort()).toEqual([
        'bookingUrl',
        'email',
        'slackMemberId',
        'videoUrl',
      ]);
      expect(stopped).toEqual({ ok: true, value: { wasAlreadyOff: false } });
    });

    it('leaves the directory choice as it was when "Stop these emails" is confirmed', async () => {
      const before = await readStoredSettings(ctx, saidNoThenListed.id);

      await stopDigest(ctx, { personId: saidNoThenListed.id });

      expect(await readStoredSettings(ctx, saidNoThenListed.id)).toEqual({
        ...before,
        is_digest_on: false,
      });
      expect(before?.directory_choice).toBe('listed');
    });
  });
});
