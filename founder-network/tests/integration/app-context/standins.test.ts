/**
 * The stand-ins behind the ports, one by one: the sign-in cookie (J1), the email outbox (H1),
 * the placeholder AI provider (C8), the movable clock (J5), the one file of OS reads (spec 08
 * V9) and the development secrets (G4).
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createAdjustableClock } from '@/app-context/adjustable-clock';
import {
  DEVELOPMENT_SECRETS_FILE,
  developmentSecretsFor,
  loadOrCreateDevelopmentSecrets,
} from '@/app-context/dev-secrets';
import { buildStandinConnections } from '@/connections';
import { createStandinTidyProvider, MissingAiServiceKeyError } from '@/connections/ai';
import { createStandinOutbox } from '@/connections/email/standin-outbox';
import {
  listPeopleForSignIn,
  readCompanyPeople,
  readCompanyProfile,
  readCompanyProfiles,
  readFounderNames,
  readStaffPeople,
} from '@/connections/os/os-data';
import {
  createStandinSession,
  STANDIN_SESSION_COOKIE,
  type SessionCookieStore,
} from '@/connections/os/standin-session';
import type { EmailMessage } from '@/connections/types';
import { addDays, fixedClock } from '@/lib/clock';
import { loadConfig } from '@/lib/config';
import { createTokenSigner } from '@/lib/signed-token';

import { asPersonInTest, asServiceInTest } from '../../support/database';
import { createTestContext, TEST_NOW, TEST_SECRETS, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertTeamMember,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

/** A cookie jar in memory, shaped like the part of Next.js's cookie store the stand-in uses. */
function createCookieJar(): SessionCookieStore & {
  readonly cookies: Map<string, { value: string; options: Record<string, unknown> }>;
} {
  const cookies = new Map<string, { value: string; options: Record<string, unknown> }>();
  return {
    cookies,
    get: (name) => cookies.get(name),
    set: (name, value, options) => cookies.set(name, { value, options: { ...options } }),
    delete: (name) => cookies.delete(name),
  };
}

const PERSON_ID = '5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11';
const SESSION_SECRET = new Uint8Array(32).fill(3);

describe('the stand-in sign-in (J1)', () => {
  function sessionAt(now: Date | string, jar = createCookieJar(), secret = SESSION_SECRET) {
    const session = createStandinSession({
      secret,
      isSecure: false,
      clock: fixedClock(now),
      cookieStore: () => Promise.resolve(jar),
    });
    return { session, jar };
  }

  it('says nobody is signed in when there is no cookie', async () => {
    expect(await sessionAt(TEST_NOW).session.getSignedInPersonId()).toBeNull();
  });

  it('remembers the person who was picked', async () => {
    const { session } = sessionAt(TEST_NOW);

    await session.signInAs(PERSON_ID);

    expect(await session.getSignedInPersonId()).toBe(PERSON_ID);
  });

  it('keeps the pick in a cookie no script can read and no other site can send', async () => {
    const { session, jar } = sessionAt(TEST_NOW);

    await session.signInAs(PERSON_ID);

    const cookie = jar.cookies.get(STANDIN_SESSION_COOKIE);
    expect(cookie?.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      expires: addDays(new Date(TEST_NOW), 7),
    });
    expect(cookie?.value).not.toContain(PERSON_ID);
  });

  it('marks the cookie secure when the app is served over https', async () => {
    const jar = createCookieJar();
    const config = loadConfig(
      { APP_BASE_URL: 'https://os.volta.example', AI_SERVICE: 'standin' },
      TEST_SECRETS,
    );
    const secureSession = createStandinSession({
      secret: config.secrets.sessionSecret,
      isSecure: config.appBaseUrl.startsWith('https://'),
      cookieStore: () => Promise.resolve(jar),
    });

    await secureSession.signInAs(PERSON_ID);

    expect(jar.cookies.get(STANDIN_SESSION_COOKIE)?.options.secure).toBe(true);
  });

  it('signs out', async () => {
    const { session } = sessionAt(TEST_NOW);
    await session.signInAs(PERSON_ID);

    await session.signOut();

    expect(await session.getSignedInPersonId()).toBeNull();
  });

  it('ignores a cookie that was edited to name someone else', async () => {
    const { session, jar } = sessionAt(TEST_NOW);
    await session.signInAs(PERSON_ID);
    const genuine = jar.cookies.get(STANDIN_SESSION_COOKIE)?.value ?? '';
    const [version = '', , signature = ''] = genuine.split('.');
    const forgedBody = Buffer.from(
      JSON.stringify({
        p: { kind: 'standin_session', personId: '0d9a4e52-3a61-4f0e-8a44-6c3f8f1b7c22' },
        e: 4102444800,
      }),
    ).toString('base64url');
    jar.cookies.set(STANDIN_SESSION_COOKIE, {
      value: [version, forgedBody, signature].join('.'),
      options: {},
    });

    expect(await session.getSignedInPersonId()).toBeNull();
  });

  it('ignores a cookie signed with another secret', async () => {
    const jar = createCookieJar();
    await sessionAt(TEST_NOW, jar, new Uint8Array(32).fill(9)).session.signInAs(PERSON_ID);

    expect(await sessionAt(TEST_NOW, jar).session.getSignedInPersonId()).toBeNull();
  });

  it('ignores a cookie that is past its seven days', async () => {
    const jar = createCookieJar();
    await sessionAt(TEST_NOW, jar).session.signInAs(PERSON_ID);

    const sixDaysOn = sessionAt(addDays(new Date(TEST_NOW), 6), jar).session;
    const eightDaysOn = sessionAt(addDays(new Date(TEST_NOW), 8), jar).session;

    expect(await sixDaysOn.getSignedInPersonId()).toBe(PERSON_ID);
    expect(await eightDaysOn.getSignedInPersonId()).toBeNull();
  });

  it('ignores a link token that was put in the cookie', async () => {
    const jar = createCookieJar();
    const linkToken = createTokenSigner(SESSION_SECRET).sign(
      { kind: 'stop_digest', personId: PERSON_ID },
      addDays(new Date(TEST_NOW), 90),
    );
    jar.cookies.set(STANDIN_SESSION_COOKIE, { value: linkToken, options: {} });

    expect(await sessionAt(TEST_NOW, jar).session.getSignedInPersonId()).toBeNull();
  });

  it('will not sign in as something that is not a person id', async () => {
    await expect(sessionAt(TEST_NOW).session.signInAs('laura')).rejects.toThrow();
  });
});

describe('the stand-ins that need the database', () => {
  let ctx: TestContext;
  let company: TestCompany;
  let otherCompany: TestCompany;
  let founder: TestPerson;
  let coFounder: TestPerson;
  let otherFounder: TestPerson;
  let coach: TestPerson;
  let staff: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    company = await insertCompany(ctx, { name: 'Brightwater AI' });
    otherCompany = await insertCompany(ctx, { name: 'Kelpline Systems' });
    founder = await insertFounder(ctx, company, { fullName: 'Mei Tanaka' });
    coFounder = await insertFounder(ctx, company, { fullName: 'Sam Oduya', onPilotList: false });
    otherFounder = await insertFounder(ctx, otherCompany, { fullName: 'Priya Raman' });
    coach = await insertCoach(ctx, 'Lucas Brandt');
    staff = await insertStaff(ctx, 'Noor Haddad');
    await insertTeamMember(ctx, company, 'Elena Petrova');
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('the email outbox (C5)', () => {
    function digestFor(person: TestPerson, subject: string): EmailMessage {
      return {
        kind: 'weekly_digest',
        toPersonId: person.id,
        toName: person.fullName,
        toAddress: person.email,
        fromAddress: ctx.config.emailFrom,
        subject,
        textBody: 'Plain body',
        htmlBody: '<p>HTML body</p>',
        headers: { 'List-Unsubscribe': '<https://os.volta.example/email/stop/abc>' },
      };
    }

    it('keeps each email exactly as it was handed over, newest first, and sends nothing', async () => {
      const outbox = createStandinOutbox(ctx.db);
      await outbox.clearOutbox();

      const first = await outbox.send(digestFor(founder, 'First'));
      const second = await outbox.send({ ...digestFor(staff, 'Second'), kind: 'staff_flag' });
      const kept = await outbox.listOutbox();

      expect([first, second]).toEqual([{ status: 'sent' }, { status: 'sent' }]);
      expect(kept).toHaveLength(2);
      expect(kept.find((email) => email.subject === 'First')).toMatchObject({
        kind: 'weekly_digest',
        toPersonId: founder.id,
        toName: 'Mei Tanaka',
        toAddress: founder.email,
        fromAddress: ctx.config.emailFrom,
        textBody: 'Plain body',
        htmlBody: '<p>HTML body</p>',
        headers: { 'List-Unsubscribe': '<https://os.volta.example/email/stop/abc>' },
      });
    });

    it('lists one kind of email when asked', async () => {
      const outbox = createStandinOutbox(ctx.db);
      await outbox.clearOutbox();
      await outbox.send(digestFor(founder, 'A digest'));
      await outbox.send({ ...digestFor(staff, 'A flag'), kind: 'staff_flag' });

      const flags = await outbox.listOutbox({ kind: 'staff_flag' });

      expect(flags.map((email) => email.subject)).toEqual(['A flag']);
    });

    it('empties the outbox and says how many emails it held', async () => {
      const outbox = createStandinOutbox(ctx.db);
      await outbox.clearOutbox();
      await outbox.send(digestFor(founder, 'One'));
      await outbox.send(digestFor(founder, 'Two'));

      expect(await outbox.clearOutbox()).toBe(2);
      expect(await outbox.listOutbox()).toEqual([]);
    });

    it('resolves a person to the name and address the made-up OS holds', async () => {
      const outbox = createStandinOutbox(ctx.db);

      expect(await outbox.findRecipient(staff.id)).toEqual({
        personId: staff.id,
        name: 'Noor Haddad',
        address: staff.email,
      });
      expect(await outbox.findRecipient(PERSON_ID)).toBeNull();
    });

    it('cannot be read by a signed-in person', async () => {
      await expect(
        asPersonInTest(ctx.db, founder.id, (sql) => sql.query(`select id from prototype.outbox`)),
      ).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('the AI seam: Claude, or a stand-in (C1, C8, C9)', () => {
    it('AI_STANDIN=unavailable is always unavailable, and says nothing of the request in its error', async () => {
      const provider = createStandinTidyProvider({ aiStandin: 'unavailable' });
      const request = {
        instructions: 'Tidy this.',
        blockerText: 'A private blocker about Acme Robotics',
        topicOptions: [],
        answerJsonSchema: {},
        signal: new AbortController().signal,
      };

      await expect(provider.complete(request)).rejects.toThrow('The AI service is not connected.');
      expect(provider.name).toBe('standin-unavailable');
    });

    it('wires the stand-in the setting names, and the rule-based one by default', () => {
      const unavailable = buildStandinConnections(ctx.db, {
        ...ctx.config,
        aiStandin: 'unavailable',
      });
      const byDefault = buildStandinConnections(ctx.db, ctx.config);

      expect(ctx.config.aiService).toBe('standin');
      expect(ctx.config.aiStandin).toBe('rules');
      expect(unavailable.ai.name).toBe('standin-unavailable');
      expect(byDefault.ai.name).toBe('standin-rules');
    });

    it('wires Claude Sonnet 5.5 when the configuration names Claude, without calling it', () => {
      const withClaude = buildStandinConnections(ctx.db, {
        ...ctx.config,
        aiService: 'claude',
        secrets: { ...ctx.config.secrets, anthropicApiKey: 'made-up-test-key' },
      });

      expect(withClaude.ai.name).toBe('claude-sonnet-5-5');
    });

    it('refuses to wire Claude with no key', () => {
      expect(() =>
        buildStandinConnections(ctx.db, {
          ...ctx.config,
          aiService: 'claude',
          secrets: { ...ctx.config.secrets, anthropicApiKey: null },
        }),
      ).toThrow(MissingAiServiceKeyError);
    });
  });

  describe('the movable clock (J5)', () => {
    const REAL_NOW = new Date('2026-11-20T15:00:00.000Z');

    it('starts at the real time and can be moved forward', async () => {
      const clock = await createAdjustableClock(ctx.db, fixedClock(REAL_NOW));
      await clock.setOffsetSeconds(0);

      expect(clock.now()).toEqual(REAL_NOW);

      await clock.setOffsetSeconds(30 * 24 * 60 * 60);

      expect(clock.offsetSeconds()).toBe(2_592_000);
      expect(clock.now()).toEqual(addDays(REAL_NOW, 30));
    });

    it('keeps the offset for the next start', async () => {
      const clock = await createAdjustableClock(ctx.db, fixedClock(REAL_NOW));
      await clock.setOffsetSeconds(7 * 24 * 60 * 60);

      const afterRestart = await createAdjustableClock(ctx.db, fixedClock(REAL_NOW));

      expect(afterRestart.now()).toEqual(addDays(REAL_NOW, 7));
    });

    it.each([-1, 1.5, Number.NaN])(
      'refuses the offset %j and keeps the old one',
      async (offset) => {
        const clock = await createAdjustableClock(ctx.db, fixedClock(REAL_NOW));
        await clock.setOffsetSeconds(60);

        await expect(clock.setOffsetSeconds(offset)).rejects.toThrow(RangeError);
        expect(clock.offsetSeconds()).toBe(60);
      },
    );
  });

  describe('the one file of OS reads (spec 08 V9)', () => {
    it('reads a company profile as a signed-in founder, their own or another', async () => {
      const [own, other, unknown] = await asPersonInTest(ctx.db, founder.id, async (sql) => [
        await readCompanyProfile(sql, company.id),
        await readCompanyProfile(sql, otherCompany.id),
        await readCompanyProfile(sql, PERSON_ID),
      ]);

      expect(own).toEqual({
        companyId: company.id,
        name: 'Brightwater AI',
        description: company.description,
      });
      expect(other?.name).toBe('Kelpline Systems');
      expect(unknown).toBeNull();
    });

    it('reads several company profiles in one go, by name', async () => {
      const profiles = await asPersonInTest(ctx.db, founder.id, (sql) =>
        readCompanyProfiles(sql, [otherCompany.id, company.id, PERSON_ID]),
      );

      expect(profiles.map((profile) => profile.name)).toEqual([
        'Brightwater AI',
        'Kelpline Systems',
      ]);
    });

    it("reads a company's people by name: founders, and team members with no login", async () => {
      const people = await asPersonInTest(ctx.db, founder.id, (sql) =>
        readCompanyPeople(sql, company.id),
      );

      expect(people).toEqual([
        { personId: null, companyId: company.id, fullName: 'Elena Petrova' },
        { personId: founder.id, companyId: company.id, fullName: 'Mei Tanaka' },
        { personId: coFounder.id, companyId: company.id, fullName: 'Sam Oduya' },
      ]);
    });

    it('reads founders by id for a job, leaving out staff, coaches and unknown ids', async () => {
      const names = await asServiceInTest(ctx.db, (sql) =>
        readFounderNames(sql, [otherFounder.id, founder.id, coach.id, staff.id, PERSON_ID]),
      );

      expect(names).toEqual([
        { personId: founder.id, companyId: company.id, fullName: 'Mei Tanaka' },
        { personId: otherFounder.id, companyId: otherCompany.id, fullName: 'Priya Raman' },
      ]);
    });

    it('reads who the flag email goes to: staff only', async () => {
      const staffPeople = await asServiceInTest(ctx.db, (sql) => readStaffPeople(sql));

      expect(staffPeople).toEqual([{ personId: staff.id, fullName: 'Noor Haddad' }]);
    });

    it('lists every made-up person for the stand-in sign-in page, founders first', async () => {
      const choices = await asServiceInTest(ctx.db, (sql) => listPeopleForSignIn(sql));

      expect(choices).toEqual([
        {
          personId: founder.id,
          fullName: 'Mei Tanaka',
          role: 'founder',
          companyName: 'Brightwater AI',
          hasNetwork: true,
        },
        {
          personId: coFounder.id,
          fullName: 'Sam Oduya',
          role: 'founder',
          companyName: 'Brightwater AI',
          hasNetwork: false,
        },
        {
          personId: otherFounder.id,
          fullName: 'Priya Raman',
          role: 'founder',
          companyName: 'Kelpline Systems',
          hasNetwork: true,
        },
        {
          personId: coach.id,
          fullName: 'Lucas Brandt',
          role: 'coach',
          companyName: null,
          hasNetwork: true,
        },
        {
          personId: staff.id,
          fullName: 'Noor Haddad',
          role: 'staff',
          companyName: null,
          hasNetwork: true,
        },
      ]);
    });
  });
});

describe('development secrets (G4)', () => {
  let folder: string;

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'founder-network-secrets-'));
  });

  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('makes three secrets once, keeps them in the data folder, and gives the same ones again', () => {
    const dataDirectory = join(folder, 'first');

    const made = loadOrCreateDevelopmentSecrets(dataDirectory);
    const again = loadOrCreateDevelopmentSecrets(dataDirectory);

    expect(again).toEqual(made);
    // No key for reply text: it is stored as plain text (Laura 20 Nov, L2).
    expect(Object.keys(made).sort()).toEqual([
      'JOB_SECRET',
      'LINK_SIGNING_SECRET',
      'SESSION_SECRET',
    ]);
    expect(new Set(Object.values(made)).size).toBe(3);
    expect(JSON.parse(readFileSync(join(dataDirectory, DEVELOPMENT_SECRETS_FILE), 'utf8'))).toEqual(
      made,
    );
  });

  it('makes secrets the configuration accepts', () => {
    const made = loadOrCreateDevelopmentSecrets(join(folder, 'usable'));

    const config = loadConfig({ AI_SERVICE: 'standin' }, made);

    expect(config.secrets.linkSigningSecret.byteLength).toBe(32);
    expect(config.secrets.sessionSecret.byteLength).toBe(32);
  });

  it('is never used in production: a missing secret then stops the app', () => {
    const dataDirectory = join(folder, 'production');

    const secrets = developmentSecretsFor({ NODE_ENV: 'production' }, dataDirectory);

    expect(secrets).toBeUndefined();
    expect(existsSync(dataDirectory)).toBe(false);
    expect(() => loadConfig({ NODE_ENV: 'production' }, secrets)).toThrow(
      /SESSION_SECRET is not set/,
    );
  });

  it('writes nothing when the environment already gives every secret', () => {
    const dataDirectory = join(folder, 'from-environment');

    const secrets = developmentSecretsFor(
      { NODE_ENV: 'development', ...TEST_SECRETS },
      dataDirectory,
    );

    expect(secrets).toBeUndefined();
    expect(existsSync(dataDirectory)).toBe(false);
  });

  it('is used in development when a secret is missing', () => {
    const dataDirectory = join(folder, 'development');

    const secrets = developmentSecretsFor({ NODE_ENV: 'development' }, dataDirectory);

    expect(secrets).toBeDefined();
    expect(existsSync(join(dataDirectory, DEVELOPMENT_SECRETS_FILE))).toBe(true);
  });

  it('refuses a damaged secrets file without quoting what is in it', () => {
    // A folder of its own, with a file made here: no other test's secrets are touched.
    const dataDirectory = join(folder, 'damaged');
    loadOrCreateDevelopmentSecrets(dataDirectory);
    const filePath = join(dataDirectory, DEVELOPMENT_SECRETS_FILE);
    writeFileSync(filePath, 'c2VjcmV0LXRoYXQtbXVzdC1ub3QtbGVhaw== is not json');
    let message = '';
    try {
      loadOrCreateDevelopmentSecrets(dataDirectory);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toContain(DEVELOPMENT_SECRETS_FILE);
    expect(message).not.toContain('c2VjcmV0');
  });
});
