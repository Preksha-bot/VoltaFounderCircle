/**
 * The two settings functions that run as the service, against a real (in-memory) database:
 * "Stop these emails" (spec 07 A1.3, A1.9, A3.10; ASSUMPTIONS I4) and the read the weekly job
 * uses to know who gets which part (spec 07 A3.11).
 *
 * Neither has a signed-in person. `stopDigest` is called by the digest feature once it has
 * verified the signed link; these tests call it the same way, with the person's id only.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  getMyContactDetails,
  getNetworkSettingsSection,
  listDigestPreferencesForJob,
  setDigestSwitch,
  setDirectoryListing,
  stopDigest,
  updateContactDetails,
} from '@/features/settings';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { insertCompanyWithFounder, type TestPerson } from '../../support/factories';

import { countStoredSettings, defaultSettingsRow, readStoredSettings } from './settings-rows';

vi.mock('@/features/board', () => ({
  listMyBeenThere: () => Promise.resolve([]),
  MyBeenThereList: () => null,
}));

const ALL_ON = {
  isDigestOn: true,
  isRepliesPartOn: true,
  isAsksPartOn: true,
  isThanksPartOn: true,
  isStatusPartOn: true,
};

describe('the settings feature, as the service', () => {
  let ctx: TestContext;
  let offCtx: TestContext;

  async function newFounder(): Promise<TestPerson> {
    return (await insertCompanyWithFounder(ctx)).founder;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('"Stop these emails" (spec 07 A1.3)', () => {
    it('turns the whole email off and nothing else', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      await setDigestSwitch(founderCtx, { name: 'thanks_part', isOn: false });
      await setDirectoryListing(founderCtx, { isListed: true });
      await updateContactDetails(founderCtx, {
        slackMemberId: 'U1H63D8SZ',
        bookingUrl: 'https://cal.example/mei',
        videoUrl: 'https://video.example/mei',
      });
      const before = await readStoredSettings(ctx, founder.id);

      const result = await stopDigest(ctx, { personId: founder.id });

      expect(result).toEqual({ ok: true, value: { wasAlreadyOff: false } });
      expect(await readStoredSettings(ctx, founder.id)).toEqual({ ...before, is_digest_on: false });
    });

    it('works for a founder who has no settings row yet', async () => {
      const founder = await newFounder();
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();

      const result = await stopDigest(ctx, { personId: founder.id });

      expect(result).toEqual({ ok: true, value: { wasAlreadyOff: false } });
      // A job cannot read a person's email address, so the row starts without one.
      expect(await readStoredSettings(ctx, founder.id)).toEqual({
        ...defaultSettingsRow(null),
        is_digest_on: false,
      });
    });

    it("leaves the directory to Volta's consent list when it makes the row (F6; L4)", async () => {
      const { founder } = await insertCompanyWithFounder(ctx, { saidYesToDirectory: true });

      await stopDigest(ctx, { personId: founder.id });

      // The row the stop link made holds no choice of the founder's, so they stay shown.
      expect((await readStoredSettings(ctx, founder.id))?.directory_choice).toBe('none');
      const view = await getNetworkSettingsSection(await personContext(ctx, founder.id));
      expect(view?.settings.directory).toEqual({
        choice: 'none',
        isOnConsentList: true,
        isListed: true,
      });
    });

    it('changes nothing when Confirm is pressed again (spec 07 A1.9)', async () => {
      const founder = await newFounder();
      await stopDigest(ctx, { personId: founder.id });
      const afterFirst = await readStoredSettings(ctx, founder.id);

      const second = await stopDigest(ctx, { personId: founder.id });

      expect(second).toEqual({ ok: true, value: { wasAlreadyOff: true } });
      expect(await readStoredSettings(ctx, founder.id)).toEqual(afterFirst);
    });

    it('says the email was already off when the founder had switched it off in Settings', async () => {
      const founder = await newFounder();
      await setDigestSwitch(await personContext(ctx, founder.id), { name: 'digest', isOn: false });

      const result = await stopDigest(ctx, { personId: founder.id });

      expect(result).toEqual({ ok: true, value: { wasAlreadyOff: true } });
    });

    it("stops only that person's email", async () => {
      const founder = await newFounder();
      const other = await newFounder();
      await getNetworkSettingsSection(await personContext(ctx, other.id));

      await stopDigest(ctx, { personId: founder.id });

      expect(await readStoredSettings(ctx, other.id)).toEqual(defaultSettingsRow(other.email));
    });

    it('keeps working while the off switch is set (I4)', async () => {
      const founder = await newFounder();

      const result = await stopDigest(offCtx, { personId: founder.id });

      expect(result).toEqual({ ok: true, value: { wasAlreadyOff: false } });
      expect((await readStoredSettings(ctx, founder.id))?.is_digest_on).toBe(false);
    });

    it('applies to the very next digest: the job reads the email as off at once (spec 07 A3.10)', async () => {
      const founder = await newFounder();

      await stopDigest(ctx, { personId: founder.id });
      const [preferences] = await listDigestPreferencesForJob(ctx, { personIds: [founder.id] });

      expect(preferences).toEqual({
        personId: founder.id,
        switches: { ...ALL_ON, isDigestOn: false },
      });
    });

    it('lets the founder switch the email back on in Settings afterwards', async () => {
      const founder = await newFounder();
      await stopDigest(ctx, { personId: founder.id });

      const result = await setDigestSwitch(await personContext(ctx, founder.id), {
        name: 'digest',
        isOn: true,
      });

      expect(result).toEqual({ ok: true, value: ALL_ON });
    });

    it('fills in the email address of a row the stop link made, the next time they are signed in', async () => {
      const founder = await newFounder();
      await stopDigest(ctx, { personId: founder.id });

      const contact = await getMyContactDetails(await personContext(ctx, founder.id));

      expect(contact?.email).toBe(founder.email);
      expect(await readStoredSettings(ctx, founder.id)).toEqual({
        ...defaultSettingsRow(founder.email),
        is_digest_on: false,
      });
    });

    it('refuses an id that is not a sign-in id, and writes nothing', async () => {
      const rowsBefore = await countStoredSettings(ctx);

      const result = await stopDigest(ctx, { personId: 'not-a-person' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'person_id_invalid' },
      });
      expect(await countStoredSettings(ctx)).toBe(rowsBefore);
    });
  });

  describe('who gets which part of the weekly email (spec 07 A3.11)', () => {
    it('reads every switch as on for a person with no settings row', async () => {
      const founder = await newFounder();

      const preferences = await listDigestPreferencesForJob(ctx, { personIds: [founder.id] });

      expect(preferences).toEqual([{ personId: founder.id, switches: ALL_ON }]);
      expect(await readStoredSettings(ctx, founder.id)).toBeNull();
    });

    it('reads the switches as they are at that moment, one entry per id, in the order given', async () => {
      const withAsksOff = await newFounder();
      const withNoRow = await newFounder();
      const withEmailOff = await newFounder();
      await setDigestSwitch(await personContext(ctx, withAsksOff.id), {
        name: 'asks_part',
        isOn: false,
      });
      await setDigestSwitch(await personContext(ctx, withEmailOff.id), {
        name: 'digest',
        isOn: false,
      });

      const preferences = await listDigestPreferencesForJob(ctx, {
        personIds: [withEmailOff.id, withNoRow.id, withAsksOff.id],
      });

      expect(preferences).toEqual([
        { personId: withEmailOff.id, switches: { ...ALL_ON, isDigestOn: false } },
        { personId: withNoRow.id, switches: ALL_ON },
        { personId: withAsksOff.id, switches: { ...ALL_ON, isAsksPartOn: false } },
      ]);
    });

    it('sees a switch flipped just before the run', async () => {
      const founder = await newFounder();
      const founderCtx = await personContext(ctx, founder.id);
      await setDigestSwitch(founderCtx, { name: 'status_part', isOn: false });
      const [before] = await listDigestPreferencesForJob(ctx, { personIds: [founder.id] });

      await setDigestSwitch(founderCtx, { name: 'status_part', isOn: true });
      const [after] = await listDigestPreferencesForJob(ctx, { personIds: [founder.id] });

      expect(before?.switches.isStatusPartOn).toBe(false);
      expect(after?.switches.isStatusPartOn).toBe(true);
    });

    it('gives back switches only: never an email address or another contact detail', async () => {
      const founder = await newFounder();
      await updateContactDetails(await personContext(ctx, founder.id), {
        slackMemberId: 'U1H63D8SZ',
        bookingUrl: 'https://cal.example/mei',
      });

      const [preferences] = await listDigestPreferencesForJob(ctx, { personIds: [founder.id] });

      expect(Object.keys(preferences ?? {}).sort()).toEqual(['personId', 'switches']);
      expect(Object.keys(preferences?.switches ?? {}).sort()).toEqual(Object.keys(ALL_ON).sort());
      expect(JSON.stringify(preferences)).not.toContain(founder.email);
    });

    it('answers an empty list with an empty list', async () => {
      expect(await listDigestPreferencesForJob(ctx, { personIds: [] })).toEqual([]);
    });

    it('answers an id that is not a sign-in id with the defaults, without failing the run', async () => {
      const founder = await newFounder();
      await setDigestSwitch(await personContext(ctx, founder.id), { name: 'digest', isOn: false });

      const preferences = await listDigestPreferencesForJob(ctx, {
        personIds: ['not-a-person', founder.id],
      });

      expect(preferences).toEqual([
        { personId: 'not-a-person', switches: ALL_ON },
        { personId: founder.id, switches: { ...ALL_ON, isDigestOn: false } },
      ]);
    });

    it('finds a person whose id is given in capitals or twice, and answers under the id as given', async () => {
      const founder = await newFounder();
      await setDigestSwitch(await personContext(ctx, founder.id), {
        name: 'thanks_part',
        isOn: false,
      });
      const inCapitals = founder.id.toUpperCase();
      const thanksOff = { ...ALL_ON, isThanksPartOn: false };

      const preferences = await listDigestPreferencesForJob(ctx, {
        personIds: [inCapitals, founder.id, founder.id],
      });

      // A switch that is off must never be read as on because of how the id was written.
      expect(preferences).toEqual([
        { personId: inCapitals, switches: thanksOff },
        { personId: founder.id, switches: thanksOff },
        { personId: founder.id, switches: thanksOff },
      ]);
    });

    it('works while the off switch is set, so the stop page can still say "already stopped" (I4)', async () => {
      const founder = await newFounder();
      await stopDigest(offCtx, { personId: founder.id });

      const [preferences] = await listDigestPreferencesForJob(offCtx, { personIds: [founder.id] });

      expect(preferences?.switches.isDigestOn).toBe(false);
    });
  });
});
