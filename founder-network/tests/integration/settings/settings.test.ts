/**
 * The settings feature against a real (in-memory) database, as the signed-in founder: the
 * section of the Settings page (C9), the weekly email's switches (spec 01 E-3, E-6), the contact
 * details for hand-offs (spec 04 M4 to M6, C3, C4; G12, G17, G18) and the directory switch, which
 * starts from Volta's consent list (F6; spec 01 P-10; connection C11; Laura 20 Nov, L4).
 *
 * The board feature is replaced by plain data of its contract's types (CONTRACTS, section 0,
 * rule 3): the been-there list is the board's to build and to test.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PersonContext } from '@/app-context/types';
import type { BeenThereTopic } from '@/features/board';
import {
  getMyContactDetails,
  getNetworkSettingsSection,
  setDigestSwitch,
  setDirectoryListing,
  updateContactDetails,
  type DigestSwitchName,
  type DirectoryChoice,
} from '@/features/settings';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';
import {
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  setDirectoryConsent,
  type InsertFounderOptions,
  type TestPerson,
} from '../../support/factories';

import { defaultSettingsRow, readStoredSettings } from './settings-rows';

const board = vi.hoisted(() => ({ listMyBeenThere: vi.fn() }));

vi.mock('@/features/board', () => ({
  listMyBeenThere: board.listMyBeenThere,
  MyBeenThereList: () => null,
}));

const BEEN_THERE: readonly BeenThereTopic[] = [
  {
    topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
    sources: ['solved', 'tapped'],
    since: new Date('2026-10-02T12:00:00.000Z'),
  },
];

describe('the settings feature, as the signed-in founder', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let founderOffThePilot: TestPerson;
  let coach: TestPerson;
  let staff: TestPerson;

  /**
   * A founder nobody has used yet, so each test starts from "no settings row". With no option
   * given they never answered Volta's consent form, so they are not on the consent list.
   */
  async function newFounder(
    options: Pick<InsertFounderOptions, 'saidYesToDirectory'> = {},
  ): Promise<{ person: TestPerson; personCtx: PersonContext }> {
    const { founder } = await insertCompanyWithFounder(ctx, options);
    return { person: founder, personCtx: await personContext(ctx, founder.id) };
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    const company = await insertCompany(ctx);
    founderOffThePilot = await insertFounder(ctx, company, { onPilotList: false });
    coach = await insertCoach(ctx);
    staff = await insertStaff(ctx);
  });

  beforeEach(() => {
    board.listMyBeenThere.mockReset();
    board.listMyBeenThere.mockResolvedValue([]);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('the section of the Settings page (C9)', () => {
    it('creates the row on first use: every switch on, no directory choice, the email from the OS', async () => {
      const { person, personCtx } = await newFounder();
      expect(await readStoredSettings(ctx, person.id)).toBeNull();

      const view = await getNetworkSettingsSection(personCtx);

      expect(view?.settings).toEqual({
        switches: {
          isDigestOn: true,
          isRepliesPartOn: true,
          isAsksPartOn: true,
          isThanksPartOn: true,
          isStatusPartOn: true,
        },
        contact: { email: person.email, slackMemberId: null, bookingUrl: null, videoUrl: null },
        directory: { choice: 'none', isOnConsentList: false, isListed: false },
      });
      expect(await readStoredSettings(ctx, person.id)).toEqual(defaultSettingsRow(person.email));
    });

    it('shows what is saved when it is opened again, and changes nothing by opening', async () => {
      const { person, personCtx } = await newFounder();
      await setDigestSwitch(personCtx, { name: 'thanks_part', isOn: false });
      await setDirectoryListing(personCtx, { isListed: true });
      const before = await readStoredSettings(ctx, person.id);

      const view = await getNetworkSettingsSection(personCtx);

      expect(view?.settings.switches.isThanksPartOn).toBe(false);
      expect(view?.settings.directory).toEqual({
        choice: 'listed',
        isOnConsentList: false,
        isListed: true,
      });
      expect(await readStoredSettings(ctx, person.id)).toEqual(before);
    });

    it("carries the founder's been-there list from the board feature", async () => {
      const { personCtx } = await newFounder();
      board.listMyBeenThere.mockResolvedValue(BEEN_THERE);

      const view = await getNetworkSettingsSection(personCtx);

      expect(view?.beenThere).toEqual(BEEN_THERE);
      expect(board.listMyBeenThere).toHaveBeenCalledExactlyOnceWith(personCtx);
    });

    it("says a Slack button can be shown only when Volta's workspace ID is set (G14)", async () => {
      const { person, personCtx } = await newFounder();
      const withSlack = await createTestContext({
        db: ctx.db,
        config: { slackTeamId: 'T024BE7LD' },
      });
      const withoutSlack = await createTestContext({ db: ctx.db, config: { slackTeamId: null } });

      const available = await getNetworkSettingsSection(await personContext(withSlack, person.id));
      const notAvailable = await getNetworkSettingsSection({
        ...withoutSlack,
        person: personCtx.person,
      });

      expect(available?.isSlackLinkAvailable).toBe(true);
      expect(notAvailable?.isSlackLinkAvailable).toBe(false);
    });

    it('is not shown to a founder who is not on the pilot list, and makes no row for them', async () => {
      const view = await getNetworkSettingsSection(await personContext(ctx, founderOffThePilot.id));

      expect(view).toBeNull();
      expect(await readStoredSettings(ctx, founderOffThePilot.id)).toBeNull();
      expect(board.listMyBeenThere).not.toHaveBeenCalled();
    });

    it('is not shown to a coach or to staff, and makes no row for them', async () => {
      expect(await getNetworkSettingsSection(await personContext(ctx, coach.id))).toBeNull();
      expect(await getNetworkSettingsSection(await personContext(ctx, staff.id))).toBeNull();

      expect(await readStoredSettings(ctx, coach.id)).toBeNull();
      expect(await readStoredSettings(ctx, staff.id)).toBeNull();
    });

    it('is not shown while the off switch is set, and makes no row (I3)', async () => {
      const { person } = await newFounder();

      const view = await getNetworkSettingsSection(await personContext(offCtx, person.id));

      expect(view).toBeNull();
      expect(await readStoredSettings(ctx, person.id)).toBeNull();
    });
  });

  describe("the weekly email's switches (spec 01 E-3)", () => {
    const COLUMN_BY_SWITCH = {
      digest: 'is_digest_on',
      replies_part: 'is_replies_part_on',
      asks_part: 'is_asks_part_on',
      thanks_part: 'is_thanks_part_on',
      status_part: 'is_status_part_on',
    } as const satisfies Readonly<Record<DigestSwitchName, string>>;
    const SWITCH_NAMES = Object.keys(COLUMN_BY_SWITCH) as DigestSwitchName[];

    it.each(SWITCH_NAMES)(
      'switches "%s" off in one tap and leaves everything else as it was',
      async (name) => {
        const { person, personCtx } = await newFounder();

        const result = await setDigestSwitch(personCtx, { name, isOn: false });

        expect(result.ok).toBe(true);
        expect(await readStoredSettings(ctx, person.id)).toEqual({
          ...defaultSettingsRow(person.email),
          [COLUMN_BY_SWITCH[name]]: false,
        });
      },
    );

    it('returns all five switches as they now are', async () => {
      const { personCtx } = await newFounder();
      await setDigestSwitch(personCtx, { name: 'asks_part', isOn: false });

      const result = await setDigestSwitch(personCtx, { name: 'status_part', isOn: false });

      expect(result).toEqual({
        ok: true,
        value: {
          isDigestOn: true,
          isRepliesPartOn: true,
          isAsksPartOn: false,
          isThanksPartOn: true,
          isStatusPartOn: false,
        },
      });
    });

    it('switches a part back on', async () => {
      const { person, personCtx } = await newFounder();
      await setDigestSwitch(personCtx, { name: 'replies_part', isOn: false });

      const result = await setDigestSwitch(personCtx, { name: 'replies_part', isOn: true });

      expect(result.ok).toBe(true);
      expect(await readStoredSettings(ctx, person.id)).toEqual(defaultSettingsRow(person.email));
    });

    it('accepts a switch set to the value it already has', async () => {
      const { person, personCtx } = await newFounder();

      const first = await setDigestSwitch(personCtx, { name: 'digest', isOn: false });
      const second = await setDigestSwitch(personCtx, { name: 'digest', isOn: false });

      expect(second).toEqual(first);
      expect((await readStoredSettings(ctx, person.id))?.is_digest_on).toBe(false);
    });

    it('keeps the part switches when the whole email is switched off and on again', async () => {
      const { person, personCtx } = await newFounder();
      await setDigestSwitch(personCtx, { name: 'thanks_part', isOn: false });

      await setDigestSwitch(personCtx, { name: 'digest', isOn: false });
      await setDigestSwitch(personCtx, { name: 'digest', isOn: true });

      expect(await readStoredSettings(ctx, person.id)).toEqual({
        ...defaultSettingsRow(person.email),
        is_thanks_part_on: false,
      });
    });

    it('refuses a founder who is not on the pilot list', async () => {
      const result = await setDigestSwitch(await personContext(ctx, founderOffThePilot.id), {
        name: 'digest',
        isOn: false,
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_not_enabled' },
      });
      expect(await readStoredSettings(ctx, founderOffThePilot.id)).toBeNull();
    });

    it('refuses a coach and staff', async () => {
      for (const person of [coach, staff]) {
        const result = await setDigestSwitch(await personContext(ctx, person.id), {
          name: 'digest',
          isOn: false,
        });

        expect(result).toMatchObject({
          ok: false,
          error: { code: 'not_allowed', reason: 'founders_only' },
        });
        expect(await readStoredSettings(ctx, person.id)).toBeNull();
      }
    });

    it('refuses while the off switch is set (I3)', async () => {
      const { person } = await newFounder();

      const result = await setDigestSwitch(await personContext(offCtx, person.id), {
        name: 'digest',
        isOn: false,
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_off' },
      });
      expect(await readStoredSettings(ctx, person.id)).toBeNull();
    });
  });

  describe('contact details for hand-offs (spec 04 M4 to M6)', () => {
    it("reads the founder's contact details, creating the row with their OS email (M4)", async () => {
      const { person, personCtx } = await newFounder();

      const contact = await getMyContactDetails(personCtx);

      expect(contact).toEqual({
        email: person.email,
        slackMemberId: null,
        bookingUrl: null,
        videoUrl: null,
      });
      expect(await readStoredSettings(ctx, person.id)).toEqual(defaultSettingsRow(person.email));
    });

    it('gives no contact details to someone who may not have settings, and makes no row', async () => {
      const { person } = await newFounder();

      expect(await getMyContactDetails(await personContext(ctx, founderOffThePilot.id))).toBeNull();
      expect(await getMyContactDetails(await personContext(ctx, coach.id))).toBeNull();
      expect(await getMyContactDetails(await personContext(offCtx, person.id))).toBeNull();

      expect(await readStoredSettings(ctx, founderOffThePilot.id)).toBeNull();
      expect(await readStoredSettings(ctx, coach.id)).toBeNull();
      expect(await readStoredSettings(ctx, person.id)).toBeNull();
    });

    it('saves all four details with one Save, and nothing else changes', async () => {
      const { person, personCtx } = await newFounder();
      const details = {
        email: 'mei@brightwater.example',
        slackMemberId: 'U1H63D8SZ',
        bookingUrl: 'https://cal.example/mei/30min',
        videoUrl: 'https://video.example/mei',
      };

      const result = await updateContactDetails(personCtx, details);

      expect(result).toEqual({ ok: true, value: details });
      expect(await readStoredSettings(ctx, person.id)).toEqual({
        ...defaultSettingsRow(details.email),
        slack_member_id: details.slackMemberId,
        booking_url: details.bookingUrl,
        video_url: details.videoUrl,
      });
      expect(await getMyContactDetails(personCtx)).toEqual(details);
    });

    it('changes only the fields that are given', async () => {
      const { person, personCtx } = await newFounder();
      await updateContactDetails(personCtx, {
        slackMemberId: 'W012A3CDE',
        bookingUrl: 'https://cal.example/first',
      });

      const result = await updateContactDetails(personCtx, {
        videoUrl: 'http://video.example/room',
      });

      expect(result).toEqual({
        ok: true,
        value: {
          email: person.email,
          slackMemberId: 'W012A3CDE',
          bookingUrl: 'https://cal.example/first',
          videoUrl: 'http://video.example/room',
        },
      });
    });

    it('trims what was typed', async () => {
      const { personCtx } = await newFounder();

      const result = await updateContactDetails(personCtx, {
        email: '  mei@brightwater.example ',
        slackMemberId: ' U1H63D8SZ\n',
        bookingUrl: '  https://cal.example/mei ',
        videoUrl: '\thttps://video.example/mei',
      });

      expect(result).toEqual({
        ok: true,
        value: {
          email: 'mei@brightwater.example',
          slackMemberId: 'U1H63D8SZ',
          bookingUrl: 'https://cal.example/mei',
          videoUrl: 'https://video.example/mei',
        },
      });
    });

    it('clears an optional detail that is sent blank or null', async () => {
      const { person, personCtx } = await newFounder();
      await updateContactDetails(personCtx, {
        slackMemberId: 'U1H63D8SZ',
        bookingUrl: 'https://cal.example/mei',
        videoUrl: 'https://video.example/mei',
      });

      const result = await updateContactDetails(personCtx, {
        slackMemberId: '',
        bookingUrl: '   ',
        videoUrl: null,
      });

      expect(result.ok).toBe(true);
      expect(await readStoredSettings(ctx, person.id)).toEqual(defaultSettingsRow(person.email));
    });

    it.each([
      ['empty', ''],
      ['only spaces', '   '],
      ['without an @', 'mei.brightwater.example'],
      ['with a space in it', 'mei tanaka@brightwater.example'],
      ['with nothing after the @', 'mei@'],
      ['longer than 254 characters', `${'m'.repeat(250)}@b.example`],
    ])('refuses an email address that is %s, and says what to enter', async (_case, email) => {
      const { person, personCtx } = await newFounder();

      const result = await updateContactDetails(personCtx, { email });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'email_invalid' },
      });
      expect(result.ok ? '' : result.error.message).toMatch(/email address/i);
      expect((await readStoredSettings(ctx, person.id))?.email ?? person.email).toBe(person.email);
    });

    it.each([
      ['a display name', '@mei'],
      ['a plain name', 'Mei Tanaka'],
      ['lower case', 'u1h63d8sz'],
      ['too short', 'U1H6'],
      ['a different first letter', 'T024BE7LD'],
    ])(
      'refuses a Slack member ID that is %s, and says what one looks like (spec 07 A2.4)',
      async (_case, slackMemberId) => {
        const { person, personCtx } = await newFounder();

        const result = await updateContactDetails(personCtx, { slackMemberId });

        expect(result).toMatchObject({
          ok: false,
          error: { code: 'invalid_input', reason: 'slack_member_id_invalid' },
        });
        expect(result.ok ? '' : result.error.message).toMatch(/starts with U or W/);
        expect((await readStoredSettings(ctx, person.id))?.slack_member_id ?? null).toBeNull();
      },
    );

    it.each([
      ['has no http(s):// in front', 'cal.example/mei'],
      ['is a script', 'javascript:alert(1)'],
      ['is an email link', 'mailto:mei@brightwater.example'],
      ['is a file link', 'ftp://cal.example/mei'],
      ['has a space in it', 'https://cal.example/mei tanaka'],
      ['is only the scheme', 'https://'],
      ['is longer than 500 characters', `https://cal.example/${'m'.repeat(490)}`],
    ])('refuses a booking link that %s, with a clear message', async (_case, bookingUrl) => {
      const { person, personCtx } = await newFounder();

      const result = await updateContactDetails(personCtx, { bookingUrl });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'booking_url_invalid' },
      });
      expect(result.ok ? '' : result.error.message).toMatch(/booking link.*https:\/\//i);
      expect((await readStoredSettings(ctx, person.id))?.booking_url ?? null).toBeNull();
    });

    it('refuses a video link that is not a web link, with a clear message', async () => {
      const { person, personCtx } = await newFounder();

      const result = await updateContactDetails(personCtx, { videoUrl: 'video.example/mei' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'video_url_invalid' },
      });
      expect(result.ok ? '' : result.error.message).toMatch(/video link.*https:\/\//i);
      expect((await readStoredSettings(ctx, person.id))?.video_url ?? null).toBeNull();
    });

    it.each([
      ['an email address', 'email', 'mei\u0000@brightwater.example', 'email_invalid'],
      ['a booking link', 'bookingUrl', 'https://cal.example/mei\u0000', 'booking_url_invalid'],
      ['a video link', 'videoUrl', 'https://video.example/\u0007mei', 'video_url_invalid'],
    ] as const)(
      'refuses %s that carries a control character with its own reason, and does not fail the save',
      async (_case, field, value, reason) => {
        const { person, personCtx } = await newFounder();

        // The database cannot store NUL: without the check this call would throw, not answer.
        const result = await updateContactDetails(personCtx, { [field]: value });

        expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input', reason } });
        expect(await readStoredSettings(ctx, person.id)).toBeNull();
      },
    );

    it('never repeats what was typed in its message (privacy rule 6)', async () => {
      const { personCtx } = await newFounder();

      const result = await updateContactDetails(personCtx, {
        email: 'not-an-address',
        bookingUrl: 'cal.example/secret-room',
      });

      expect(result.ok).toBe(false);
      const message = result.ok ? '' : result.error.message;
      expect(message).not.toContain('not-an-address');
      expect(message).not.toContain('secret-room');
    });

    it('saves none of the fields when one of them is refused', async () => {
      const { person, personCtx } = await newFounder();

      const result = await updateContactDetails(personCtx, {
        email: 'mei@brightwater.example',
        slackMemberId: 'U1H63D8SZ',
        bookingUrl: 'https://cal.example/mei',
        videoUrl: 'not a link',
      });

      expect(result).toMatchObject({ ok: false, error: { reason: 'video_url_invalid' } });
      expect(await readStoredSettings(ctx, person.id)).toBeNull();
    });

    it('reports the first field at fault, in the order of the form', async () => {
      const { personCtx } = await newFounder();

      const result = await updateContactDetails(personCtx, {
        videoUrl: 'not a link',
        bookingUrl: 'not a link either',
        slackMemberId: '@mei',
      });

      expect(result).toMatchObject({ ok: false, error: { reason: 'slack_member_id_invalid' } });
    });

    it('validates its own input: something that is not contact details at all is refused', async () => {
      const { person, personCtx } = await newFounder();
      // Another feature calls this function, so it must not trust the caller's types.
      const notContactDetails = { bookingUrl: 42 } as unknown as { bookingUrl: string };

      const result = await updateContactDetails(personCtx, notContactDetails);

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'booking_url_invalid' },
      });
      expect(await readStoredSettings(ctx, person.id)).toBeNull();
    });

    it('refuses someone who may not have settings', async () => {
      const { person } = await newFounder();
      const details = { bookingUrl: 'https://cal.example/mei' };

      const offThePilot = await updateContactDetails(
        await personContext(ctx, founderOffThePilot.id),
        details,
      );
      const asCoach = await updateContactDetails(await personContext(ctx, coach.id), details);
      const whileOff = await updateContactDetails(await personContext(offCtx, person.id), details);

      expect(offThePilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
      expect(asCoach).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(whileOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readStoredSettings(ctx, person.id)).toBeNull();
    });
  });

  describe("the directory switch, which starts from Volta's consent list (F6; L4)", () => {
    async function directoryIdsSeenBy(viewer: TestPerson): Promise<string[]> {
      const rows = await asPersonInTest(ctx.db, viewer.id, (sql) =>
        sql.query<{ person_id: string }>(`select d.person_id from network.directory_entries d`),
      );
      return rows.map((row) => row.person_id);
    }

    /** The founder's answer on Volta's consent form as the made-up OS holds it. Null: no answer. */
    async function consentAnswerOf(person: TestPerson): Promise<boolean | null> {
      const [row] = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ said_yes: boolean }>(
          `select c.said_yes from os.directory_consents c where c.person_id = $1`,
          [person.id],
        ),
      );
      return row?.said_yes ?? null;
    }

    it('starts shown for a founder on the consent list, before they have used the switch', async () => {
      const { person, personCtx } = await newFounder({ saidYesToDirectory: true });
      const { person: viewer } = await newFounder();
      const seenBeforeSettingsWereOpened = await directoryIdsSeenBy(viewer);

      const view = await getNetworkSettingsSection(personCtx);

      expect(seenBeforeSettingsWereOpened).toContain(person.id);
      expect(view?.settings.directory).toEqual({
        choice: 'none',
        isOnConsentList: true,
        isListed: true,
      });
      // Opening Settings is not a choice: the consent list goes on deciding.
      expect((await readStoredSettings(ctx, person.id))?.directory_choice).toBe('none');
      expect(await directoryIdsSeenBy(viewer)).toContain(person.id);
    });

    it.each([
      ['never answered the consent form', undefined],
      ['said no on the consent form', false],
    ])('starts hidden for a founder who %s', async (_case, saidYesToDirectory) => {
      const { person, personCtx } = await newFounder({ saidYesToDirectory });
      const { person: viewer } = await newFounder();

      const view = await getNetworkSettingsSection(personCtx);

      expect(view?.settings.directory).toEqual({
        choice: 'none',
        isOnConsentList: false,
        isListed: false,
      });
      expect(await directoryIdsSeenBy(viewer)).not.toContain(person.id);
    });

    it('lets a founder on the consent list switch themselves off in one tap', async () => {
      const { person, personCtx } = await newFounder({ saidYesToDirectory: true });
      const { person: viewer } = await newFounder();

      const result = await setDirectoryListing(personCtx, { isListed: false });

      expect(result).toEqual({ ok: true, value: false });
      expect((await readStoredSettings(ctx, person.id))?.directory_choice).toBe('hidden');
      expect((await getNetworkSettingsSection(personCtx))?.settings.directory).toEqual({
        choice: 'hidden',
        isOnConsentList: true,
        isListed: false,
      });
      expect(await directoryIdsSeenBy(viewer)).not.toContain(person.id);
    });

    it('lets a founder who is not on the consent list switch themselves on in one tap', async () => {
      const { person, personCtx } = await newFounder({ saidYesToDirectory: false });
      const { person: viewer } = await newFounder();

      const result = await setDirectoryListing(personCtx, { isListed: true });

      expect(result).toEqual({ ok: true, value: true });
      expect((await readStoredSettings(ctx, person.id))?.directory_choice).toBe('listed');
      expect((await getNetworkSettingsSection(personCtx))?.settings.directory).toEqual({
        choice: 'listed',
        isOnConsentList: false,
        isListed: true,
      });
      expect(await directoryIdsSeenBy(viewer)).toContain(person.id);
    });

    it('never hands the decision back to the consent list: every tap is saved as a choice', async () => {
      const { person, personCtx } = await newFounder({ saidYesToDirectory: true });
      const choices: (string | undefined)[] = [];

      // On although the switch already shows on, then off, then on again.
      for (const isListed of [true, false, true]) {
        await setDirectoryListing(personCtx, { isListed });
        choices.push((await readStoredSettings(ctx, person.id))?.directory_choice);
      }

      expect(choices).toEqual(['listed', 'hidden', 'listed']);
    });

    it("keeps a founder's own choice when their answer on the consent form changes later", async () => {
      const { person: switchedOff, personCtx: switchedOffCtx } = await newFounder();
      const { person: switchedOn, personCtx: switchedOnCtx } = await newFounder({
        saidYesToDirectory: true,
      });
      const { person: viewer } = await newFounder();
      await setDirectoryListing(switchedOffCtx, { isListed: false });
      await setDirectoryListing(switchedOnCtx, { isListed: true });

      await setDirectoryConsent(ctx, switchedOff, true);
      await setDirectoryConsent(ctx, switchedOn, false);

      expect((await getNetworkSettingsSection(switchedOffCtx))?.settings.directory).toEqual({
        choice: 'hidden',
        isOnConsentList: true,
        isListed: false,
      });
      expect((await getNetworkSettingsSection(switchedOnCtx))?.settings.directory).toEqual({
        choice: 'listed',
        isOnConsentList: false,
        isListed: true,
      });
      const seen = await directoryIdsSeenBy(viewer);
      expect(seen).not.toContain(switchedOff.id);
      expect(seen).toContain(switchedOn.id);
    });

    it('follows the consent list while a founder has made no choice, when their answer changes', async () => {
      const { person, personCtx } = await newFounder();
      await getNetworkSettingsSection(personCtx);

      await setDirectoryConsent(ctx, person, true);
      const afterYes = await getNetworkSettingsSection(personCtx);
      await setDirectoryConsent(ctx, person, false);
      const afterNo = await getNetworkSettingsSection(personCtx);

      expect(afterYes?.settings.directory).toEqual({
        choice: 'none',
        isOnConsentList: true,
        isListed: true,
      });
      expect(afterNo?.settings.directory).toEqual({
        choice: 'none',
        isOnConsentList: false,
        isListed: false,
      });
    });

    const EVERY_STATE: readonly (readonly [DirectoryChoice, boolean])[] = [
      ['none', true],
      ['none', false],
      ['listed', true],
      ['listed', false],
      ['hidden', true],
      ['hidden', false],
    ];

    it.each(EVERY_STATE)(
      'shows the switch as other founders see the directory: choice "%s", on the consent list: %s',
      async (choice, saidYesToDirectory) => {
        const { person, personCtx } = await newFounder({ saidYesToDirectory });
        const { person: viewer } = await newFounder();
        if (choice !== 'none') {
          await setDirectoryListing(personCtx, { isListed: choice === 'listed' });
        }

        const view = await getNetworkSettingsSection(personCtx);
        const isSeenByOthers = (await directoryIdsSeenBy(viewer)).includes(person.id);

        expect(view?.settings.directory.choice).toBe(choice);
        expect(view?.settings.directory.isOnConsentList).toBe(saidYesToDirectory);
        expect(view?.settings.directory.isListed).toBe(isSeenByOthers);
      },
    );

    it("never writes Volta's consent list: a tap leaves the founder's answer on the form as it was", async () => {
      const { person: saidYes, personCtx: saidYesCtx } = await newFounder({
        saidYesToDirectory: true,
      });
      const { person: neverAnswered, personCtx: neverAnsweredCtx } = await newFounder();

      await setDirectoryListing(saidYesCtx, { isListed: false });
      await setDirectoryListing(neverAnsweredCtx, { isListed: true });

      expect(await consentAnswerOf(saidYes)).toBe(true);
      expect(await consentAnswerOf(neverAnswered)).toBeNull();
    });

    it('shows no section to a founder on the consent list who is off the pilot list, and lists them nowhere', async () => {
      const company = await insertCompany(ctx);
      const offThePilot = await insertFounder(ctx, company, {
        onPilotList: false,
        saidYesToDirectory: true,
      });
      const { person: viewer } = await newFounder();

      const view = await getNetworkSettingsSection(await personContext(ctx, offThePilot.id));

      expect(view).toBeNull();
      expect(await directoryIdsSeenBy(viewer)).not.toContain(offThePilot.id);
    });

    it('lists the founder for other founders in one tap, and takes them off again', async () => {
      const { person, personCtx } = await newFounder();
      const { person: viewer } = await newFounder();

      const listed = await setDirectoryListing(personCtx, { isListed: true });
      const seenWhileListed = await directoryIdsSeenBy(viewer);
      const unlisted = await setDirectoryListing(personCtx, { isListed: false });
      const seenAfterwards = await directoryIdsSeenBy(viewer);

      expect(listed).toEqual({ ok: true, value: true });
      expect(seenWhileListed).toContain(person.id);
      expect(unlisted).toEqual({ ok: true, value: false });
      expect(seenAfterwards).not.toContain(person.id);
    });

    it('changes the directory choice and nothing else', async () => {
      const { person, personCtx } = await newFounder();

      await setDirectoryListing(personCtx, { isListed: true });

      expect(await readStoredSettings(ctx, person.id)).toEqual({
        ...defaultSettingsRow(person.email),
        directory_choice: 'listed',
      });
    });

    it('refuses someone who may not have settings', async () => {
      const { person } = await newFounder();

      const offThePilot = await setDirectoryListing(
        await personContext(ctx, founderOffThePilot.id),
        {
          isListed: true,
        },
      );
      const asStaff = await setDirectoryListing(await personContext(ctx, staff.id), {
        isListed: true,
      });
      const whileOff = await setDirectoryListing(await personContext(offCtx, person.id), {
        isListed: true,
      });

      expect(offThePilot).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
      expect(asStaff).toMatchObject({ ok: false, error: { reason: 'founders_only' } });
      expect(whileOff).toMatchObject({ ok: false, error: { reason: 'network_off' } });
      expect(await readStoredSettings(ctx, staff.id)).toBeNull();
    });
  });

  describe('a founder taken off the pilot list while their page was open (I3)', () => {
    /**
     * Opens Settings as a founder who has the network, then takes them off the pilot list. The
     * context still says they have it: it was resolved before the change, as it is for a request
     * that was already on its way.
     */
    async function founderTakenOffThePilot(): Promise<{
      person: TestPerson;
      staleCtx: PersonContext;
    }> {
      const { person, personCtx } = await newFounder();
      await getNetworkSettingsSection(personCtx);
      await asServiceInTest(ctx.db, (sql) =>
        sql.query(`delete from network.pilot_list where person_id = $1`, [person.id]),
      );
      return { person, staleCtx: personCtx };
    }

    it('refuses every write with the reason for "not on the pilot list", and saves nothing', async () => {
      const { person, staleCtx } = await founderTakenOffThePilot();
      expect(staleCtx.person.hasNetworkAccess).toBe(true);

      const switched = await setDigestSwitch(staleCtx, { name: 'digest', isOn: false });
      const listed = await setDirectoryListing(staleCtx, { isListed: true });
      const saved = await updateContactDetails(staleCtx, {
        bookingUrl: 'https://cal.example/mei',
      });

      for (const result of [switched, listed, saved]) {
        expect(result).toMatchObject({
          ok: false,
          error: { code: 'not_allowed', reason: 'network_not_enabled' },
        });
      }
      expect(await readStoredSettings(ctx, person.id)).toEqual(defaultSettingsRow(person.email));
    });

    it('shows them no section and no contact details: the row rules decide, not the page', async () => {
      const { staleCtx } = await founderTakenOffThePilot();
      board.listMyBeenThere.mockClear();

      expect(await getNetworkSettingsSection(staleCtx)).toBeNull();
      expect(await getMyContactDetails(staleCtx)).toBeNull();
      expect(board.listMyBeenThere).not.toHaveBeenCalled();
    });
  });
});
