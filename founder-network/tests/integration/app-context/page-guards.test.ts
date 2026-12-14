/**
 * Who a request is made by, and the page guards built on it: a signed-out person is sent to
 * sign-in and comes back to the page they asked for; a signed-in person who may not be there
 * gets a result the page can render (spec 07 A1.5; spec 08 H6, H7; I3).
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { loadCurrentPerson, resolvePersonContext } from '@/app-context/current-person';
import { createPageGuards, type PageGuards } from '@/app-context/page';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

describe('who is asking', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let guards: PageGuards;
  let guardsWhenOff: PageGuards;
  let company: TestCompany;
  let founder: TestPerson;
  let founderOffThePilot: TestPerson;
  let coach: TestPerson;
  let staff: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    guards = createPageGuards(() => resolvePersonContext(ctx));
    guardsWhenOff = createPageGuards(() => resolvePersonContext(offCtx));
    company = await insertCompany(ctx);
    founder = await insertFounder(ctx, company);
    founderOffThePilot = await insertFounder(ctx, company, { onPilotList: false });
    coach = await insertCoach(ctx);
    staff = await insertStaff(ctx);
  });

  beforeEach(() => {
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('loadCurrentPerson', () => {
    it('reads a founder with their company and their access to the network', async () => {
      expect(await loadCurrentPerson(ctx, founder.id)).toEqual({
        personId: founder.id,
        fullName: founder.fullName,
        email: founder.email,
        companyId: company.id,
        companyName: company.name,
        role: 'founder',
        hasNetworkAccess: true,
      });
    });

    it('says a founder who is not on the pilot list has no access', async () => {
      const person = await loadCurrentPerson(ctx, founderOffThePilot.id);

      expect(person).toMatchObject({ role: 'founder', hasNetworkAccess: false });
    });

    it.each([
      ['coach', () => coach],
      ['staff', () => staff],
    ] as const)('reads a %s: no company, always with access', async (role, person) => {
      expect(await loadCurrentPerson(ctx, person().id)).toMatchObject({
        role,
        companyId: null,
        companyName: null,
        hasNetworkAccess: true,
      });
    });

    it.each([
      '5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11',
      'not-a-uuid',
      '',
      "'; drop table os.people; --",
    ])('gives nobody for the id %j', async (personId) => {
      expect(await loadCurrentPerson(ctx, personId)).toBeNull();
    });
  });

  describe('getPersonContext', () => {
    it('is null when nobody is signed in', async () => {
      expect(await guards.getPersonContext()).toBeNull();
    });

    it('carries the signed-in person and the whole app context', async () => {
      ctx.connections.session.signIn(founder.id);

      const personCtx = await guards.getPersonContext();

      expect(personCtx?.person.personId).toBe(founder.id);
      expect(personCtx?.db).toBe(ctx.db);
      expect(personCtx?.clock).toBe(ctx.clock);
    });
  });

  describe('requirePerson', () => {
    it('sends a signed-out person to sign-in, to come back to the page they asked for', async () => {
      const target = await redirectTargetOf(guards.requirePerson('/settings#digest'));

      expect(target).toBe('/sign-in?returnTo=%2Fsettings%23digest');
    });

    it('never carries another site as the page to come back to', async () => {
      const target = await redirectTargetOf(guards.requirePerson('https://evil.example/x'));

      expect(target).toBe('/sign-in?returnTo=%2Fdashboard');
    });

    it('lets any signed-in person through, even with the network switched off', async () => {
      offCtx.connections.session.signIn(founderOffThePilot.id);

      const personCtx = await guardsWhenOff.requirePerson('/dashboard');

      expect(personCtx.person.personId).toBe(founderOffThePilot.id);
    });
  });

  describe('requireFounderWithNetwork', () => {
    it('sends a signed-out person to sign-in', async () => {
      const target = await redirectTargetOf(guards.requireFounderWithNetwork('/network?tab=help'));

      expect(target).toBe('/sign-in?returnTo=%2Fnetwork%3Ftab%3Dhelp');
    });

    it('allows a founder who has the network', async () => {
      ctx.connections.session.signIn(founder.id);

      const access = await guards.requireFounderWithNetwork('/network');

      expect(access.kind).toBe('allowed');
      expect(access.ctx.person.personId).toBe(founder.id);
    });

    it('tells the page a founder off the pilot list cannot use it yet', async () => {
      ctx.connections.session.signIn(founderOffThePilot.id);

      const access = await guards.requireFounderWithNetwork('/network');

      expect(access).toMatchObject({ kind: 'not_available', reason: 'network_not_enabled' });
    });

    it.each([
      ['a coach', () => coach],
      ['a member of staff', () => staff],
    ])('tells the page it is for founders when %s opens it', async (_who, person) => {
      ctx.connections.session.signIn(person().id);

      const access = await guards.requireFounderWithNetwork('/network');

      expect(access).toMatchObject({ kind: 'not_available', reason: 'founders_only' });
    });

    it('tells the page the network is switched off, for a founder who would otherwise have it', async () => {
      offCtx.connections.session.signIn(founder.id);

      const access = await guardsWhenOff.requireFounderWithNetwork('/network');

      expect(access).toMatchObject({ kind: 'not_available', reason: 'network_off' });
    });
  });

  describe('requireStaffOrCoach', () => {
    it.each([
      ['a coach', () => coach],
      ['a member of staff', () => staff],
    ])('allows %s', async (_who, person) => {
      ctx.connections.session.signIn(person().id);

      expect((await guards.requireStaffOrCoach('/staff/dashboard')).kind).toBe('allowed');
    });

    it('tells the page it is for Volta when a founder opens it', async () => {
      ctx.connections.session.signIn(founder.id);

      const access = await guards.requireStaffOrCoach('/staff/dashboard');

      expect(access).toMatchObject({ kind: 'not_available', reason: 'staff_or_coach_only' });
    });

    it('tells the page the network is switched off', async () => {
      offCtx.connections.session.signIn(staff.id);

      const access = await guardsWhenOff.requireStaffOrCoach('/staff/dashboard');

      expect(access).toMatchObject({ kind: 'not_available', reason: 'network_off' });
    });

    it('sends a signed-out person to sign-in', async () => {
      const target = await redirectTargetOf(guards.requireStaffOrCoach('/staff/dashboard'));

      expect(target).toBe('/sign-in?returnTo=%2Fstaff%2Fdashboard');
    });
  });
});
