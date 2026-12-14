/**
 * STAND-IN. The stand-in Founder OS's menu and sign-in against a real (in-memory) database:
 * which rows the menu shows to whom (connections C4 and C7; I3; spec 08 H6, H7), and picking a
 * made-up person (ASSUMPTIONS J1, J2; spec 07 A1.5).
 *
 * The board feature is replaced by a test double (CONTRACTS, section 0, rule 3): whether the
 * "Founders Circle" row exists is its answer, and the shell must only pass it on. The seed is
 * another builder's module and is replaced too.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getNetworkMenuItem } from '@/features/board';
import { ensureSeeded } from '@/prototype/seed';
import {
  getShellView,
  getSignInPage,
  signInAsMadeUpPerson,
  signOutOfStandin,
} from '@/shell/service';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

vi.mock('@/features/board', () => ({ getNetworkMenuItem: vi.fn() }));
vi.mock('@/features/matching', () => ({ atlanticMonthOf: vi.fn() }));
vi.mock('@/prototype/seed', () => ({ ensureSeeded: vi.fn() }));

const NETWORK_ITEM = { href: '/network', beenThereCount: 3 } as const;

/** A stand-in session that records what the service asked of it. */
function recordingSession(): {
  readonly signedInAs: string[];
  signOutCount: number;
  signInAs(personId: string): Promise<void>;
  signOut(): Promise<void>;
} {
  const signedInAs: string[] = [];
  return {
    signedInAs,
    signOutCount: 0,
    signInAs(personId) {
      signedInAs.push(personId);
      return Promise.resolve();
    },
    signOut() {
      this.signOutCount += 1;
      return Promise.resolve();
    },
  };
}

describe('the stand-in Founder OS: menu and sign-in', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let firstCompany: TestCompany;
  let secondCompany: TestCompany;
  let founder: TestPerson;
  let coFounderOffThePilot: TestPerson;
  let otherFounder: TestPerson;
  let coach: TestPerson;
  let staff: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    firstCompany = await insertCompany(ctx, { name: 'Alder Analytics' });
    secondCompany = await insertCompany(ctx, { name: 'Birch Biotech' });
    founder = await insertFounder(ctx, firstCompany, { fullName: 'Mei Tanaka' });
    coFounderOffThePilot = await insertFounder(ctx, firstCompany, {
      fullName: 'Noor Haddad',
      onPilotList: false,
    });
    otherFounder = await insertFounder(ctx, secondCompany, { fullName: 'Owen Clarke' });
    coach = await insertCoach(ctx, 'Priya Raman');
    staff = await insertStaff(ctx, 'Quinn Mercer');
  });

  beforeEach(() => {
    vi.mocked(getNetworkMenuItem).mockReset().mockResolvedValue(null);
    vi.mocked(ensureSeeded).mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('getShellView', () => {
    it('shows the Founders Circle row when the board feature gives an item', async () => {
      vi.mocked(getNetworkMenuItem).mockResolvedValue(NETWORK_ITEM);

      const view = await getShellView(await personContext(ctx, founder.id));

      expect(view.menu.find((row) => row.kind === 'network')).toEqual({
        kind: 'network',
        id: 'network',
        item: NETWORK_ITEM,
      });
    });

    it('hides the Founders Circle row when the board feature gives none', async () => {
      const personCtx = await personContext(ctx, coFounderOffThePilot.id);

      const view = await getShellView(personCtx);

      expect(getNetworkMenuItem).toHaveBeenCalledWith(personCtx);
      expect(view.menu.some((row) => row.kind === 'network')).toBe(false);
    });

    it('names a founder with their company', async () => {
      const view = await getShellView(await personContext(ctx, founder.id));

      expect(view).toMatchObject({
        fullName: 'Mei Tanaka',
        accountLine: 'Alder Analytics',
        topBarAccount: 'Alder Analytics',
      });
    });

    it.each([
      ['a member of Volta staff', () => staff, 'Volta staff', 'Quinn Mercer · Volta'],
      ['a coach', () => coach, 'Coach', 'Priya Raman · Volta'],
    ] as const)('names %s as Volta', async (_who, person, accountLine, topBarAccount) => {
      const view = await getShellView(await personContext(ctx, person().id));

      expect(view).toMatchObject({ accountLine, topBarAccount });
    });

    it.each([
      ['staff', () => staff],
      ['coach', () => coach],
    ] as const)('shows the Staff dashboard row to a %s', async (_role, person) => {
      const view = await getShellView(await personContext(ctx, person().id));

      expect(view.menu).toContainEqual({
        kind: 'link',
        id: 'staff-dashboard',
        label: 'Staff dashboard',
        href: '/staff/dashboard',
      });
    });

    it('never shows the Staff dashboard row to a founder', async () => {
      const view = await getShellView(await personContext(ctx, founder.id));

      expect(view.menu.some((row) => row.id === 'staff-dashboard')).toBe(false);
    });

    it('hides the Staff dashboard row while the off switch is set', async () => {
      const view = await getShellView(await personContext(offCtx, staff.id));

      expect(view.menu.map((row) => row.id)).toEqual(['dashboard', 'settings']);
    });
  });

  describe('getSignInPage', () => {
    it('makes sure the prototype has its made-up data before it lists anyone', async () => {
      await getSignInPage(ctx);

      expect(ensureSeeded).toHaveBeenCalledTimes(1);
      expect(ensureSeeded).toHaveBeenCalledWith(ctx);
    });

    it('lists founders by company, then Volta staff, then coaches', async () => {
      const view = await getSignInPage(ctx);

      expect(view.companies.map((company) => company.companyName)).toEqual([
        'Alder Analytics',
        'Birch Biotech',
      ]);
      expect(view.companies[0]?.founders.map((person) => person.fullName)).toEqual([
        'Mei Tanaka',
        'Noor Haddad',
      ]);
      expect(view.companies[1]?.founders).toEqual([
        { personId: otherFounder.id, fullName: 'Owen Clarke', hasNetwork: true },
      ]);
      expect(view.staff).toEqual([
        { personId: staff.id, fullName: 'Quinn Mercer', hasNetwork: true },
      ]);
      expect(view.coaches).toEqual([
        { personId: coach.id, fullName: 'Priya Raman', hasNetwork: true },
      ]);
    });

    it('marks a founder who is not on the pilot list', async () => {
      const view = await getSignInPage(ctx);

      const people = view.companies.flatMap((company) => company.founders);
      expect(people.find((person) => person.personId === coFounderOffThePilot.id)).toMatchObject({
        hasNetwork: false,
      });
    });

    it('carries no email address', async () => {
      const view = await getSignInPage(ctx);

      const everything = JSON.stringify(view);
      expect(everything).not.toContain('@');
      expect(everything).not.toContain(founder.email);
    });
  });

  describe('signInAsMadeUpPerson', () => {
    it('signs in the person picked and goes to the page the link named', async () => {
      const session = recordingSession();

      const result = await signInAsMadeUpPerson(ctx, session, {
        personId: founder.id,
        returnTo: '/network?tab=find',
      });

      expect(result).toEqual({ ok: true, value: { redirectTo: '/network?tab=find' } });
      expect(session.signedInAs).toEqual([founder.id]);
    });

    it('goes to the dashboard when no page was named', async () => {
      const result = await signInAsMadeUpPerson(ctx, recordingSession(), {
        personId: staff.id,
        returnTo: null,
      });

      expect(result).toEqual({ ok: true, value: { redirectTo: '/dashboard' } });
    });

    it.each(['https://elsewhere.example/steal', '//elsewhere.example', '/\\elsewhere.example'])(
      'never sends the person to another site (%s)',
      async (returnTo) => {
        const result = await signInAsMadeUpPerson(ctx, recordingSession(), {
          personId: founder.id,
          returnTo,
        });

        expect(result).toEqual({ ok: true, value: { redirectTo: '/dashboard' } });
      },
    );

    it('signs a person in while the off switch is set', async () => {
      const session = recordingSession();

      const result = await signInAsMadeUpPerson(offCtx, session, {
        personId: founder.id,
        returnTo: '/settings',
      });

      expect(result).toEqual({ ok: true, value: { redirectTo: '/settings' } });
      expect(session.signedInAs).toEqual([founder.id]);
    });

    it('refuses somebody the stand-in OS does not know, and signs nobody in', async () => {
      const session = recordingSession();

      const result = await signInAsMadeUpPerson(ctx, session, {
        personId: randomUUID(),
        returnTo: '/network',
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'person_not_found' },
      });
      expect(session.signedInAs).toEqual([]);
    });

    it('refuses an id that is not an id', async () => {
      const session = recordingSession();

      const result = await signInAsMadeUpPerson(ctx, session, {
        personId: "'; drop table os.people; --",
        returnTo: null,
      });

      expect(result).toMatchObject({ ok: false, error: { reason: 'person_not_found' } });
      expect(session.signedInAs).toEqual([]);
    });
  });

  describe('signOutOfStandin', () => {
    it('ends the session and goes to the sign-in page', async () => {
      const session = recordingSession();

      const result = await signOutOfStandin(session);

      expect(result).toEqual({ ok: true, value: { redirectTo: '/sign-in' } });
      expect(session.signOutCount).toBe(1);
    });
  });
});
