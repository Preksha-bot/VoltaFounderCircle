/**
 * The `action()` helper, end to end without Next.js: who is let through, what an invalid
 * argument and a failure come back as, and what is (and is not) written to the log.
 *
 * Spec 08 S11: a Server Action can be reached by a direct POST, so every one of these checks
 * has to hold on every call, whatever a page showed.
 */

import { redirect } from 'next/navigation';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createActionBuilder } from '@/app-context/action';
import type { AppContext, PersonContext } from '@/app-context/types';
import { appError } from '@/lib/errors';
import type { LogFields, Logger } from '@/lib/logger';
import { err, ok } from '@/lib/result';

import { createTestContext, redirectTargetOf, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  type TestPerson,
} from '../../support/factories';

interface LoggedLine {
  readonly level: 'info' | 'warn' | 'error';
  readonly event: string;
  readonly fields: LogFields;
}

function recordingLogger(lines: LoggedLine[]): Logger {
  return {
    info: (event, fields = {}) => void lines.push({ level: 'info', event, fields }),
    warn: (event, fields = {}) => void lines.push({ level: 'warn', event, fields }),
    error: (event, fields = {}) => void lines.push({ level: 'error', event, fields }),
  };
}

const noteSchema = z.object({ note: z.string().trim().min(1).max(20) });

describe('action()', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let founder: TestPerson;
  let founderOffThePilot: TestPerson;
  let coach: TestPerson;
  let staff: TestPerson;

  const action = createActionBuilder(() => Promise.resolve(ctx));
  const actionWhenOff = createActionBuilder(() => Promise.resolve(offCtx));

  /** An action that reports who the handler was run for. */
  const whoAmI = (allow: 'founder_with_network' | 'staff_or_coach' | 'signed_in') =>
    action({ allow, input: noteSchema }, (personCtx: PersonContext, input) =>
      Promise.resolve(ok({ personId: personCtx.person.personId, note: input.note })),
    );

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    const { company, founder: firstFounder } = await insertCompanyWithFounder(ctx);
    founder = firstFounder;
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

  describe("allow: 'founder_with_network'", () => {
    it('runs the handler for a founder who has the network, with the validated input', async () => {
      ctx.connections.session.signIn(founder.id);

      const result = await whoAmI('founder_with_network')({ note: '  hello  ' });

      expect(result).toEqual({ ok: true, value: { personId: founder.id, note: 'hello' } });
    });

    it('refuses when nobody is signed in', async () => {
      const result = await whoAmI('founder_with_network')({ note: 'hello' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_signed_in', reason: 'not_signed_in' },
      });
    });

    it('refuses a founder who is not on the pilot list', async () => {
      ctx.connections.session.signIn(founderOffThePilot.id);

      const result = await whoAmI('founder_with_network')({ note: 'hello' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_not_enabled' },
      });
    });

    it.each([
      ['a coach', () => coach],
      ['a member of staff', () => staff],
    ])('refuses %s', async (_who, person) => {
      ctx.connections.session.signIn(person().id);

      const result = await whoAmI('founder_with_network')({ note: 'hello' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'founders_only' },
      });
    });

    it('refuses a session that names nobody the OS knows', async () => {
      ctx.connections.session.signIn('5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11');

      const result = await whoAmI('founder_with_network')({ note: 'hello' });

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
    });
  });

  describe("allow: 'staff_or_coach'", () => {
    it.each([
      ['a coach', () => coach],
      ['a member of staff', () => staff],
    ])('runs the handler for %s', async (_who, person) => {
      ctx.connections.session.signIn(person().id);

      const result = await whoAmI('staff_or_coach')({ note: 'hello' });

      expect(result).toEqual({ ok: true, value: { personId: person().id, note: 'hello' } });
    });

    it('refuses a founder', async () => {
      ctx.connections.session.signIn(founder.id);

      const result = await whoAmI('staff_or_coach')({ note: 'hello' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_or_coach_only' },
      });
    });
  });

  describe("allow: 'signed_in'", () => {
    it('runs the handler for any signed-in person, with or without the network', async () => {
      ctx.connections.session.signIn(founderOffThePilot.id);

      const result = await whoAmI('signed_in')({ note: 'hello' });

      expect(result).toMatchObject({ ok: true, value: { personId: founderOffThePilot.id } });
    });

    it('refuses when nobody is signed in', async () => {
      const result = await whoAmI('signed_in')({ note: 'hello' });

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
    });
  });

  describe("allow: 'anyone'", () => {
    it('runs the handler with no person, signed in or not', async () => {
      const seen: { hasPerson: boolean }[] = [];
      const confirm = action({ allow: 'anyone', input: noteSchema }, (appCtx: AppContext) => {
        seen.push({ hasPerson: 'person' in appCtx });
        return Promise.resolve(ok('confirmed'));
      });

      const signedOut = await confirm({ note: 'hello' });
      ctx.connections.session.signIn(founder.id);
      const signedIn = await confirm({ note: 'hello' });

      expect(signedOut).toEqual({ ok: true, value: 'confirmed' });
      expect(signedIn).toEqual({ ok: true, value: 'confirmed' });
      expect(seen).toEqual([{ hasPerson: false }, { hasPerson: false }]);
    });
  });

  describe("allow: 'anyone_always'", () => {
    it('runs the handler with no person, signed in or not', async () => {
      const seen: { hasPerson: boolean }[] = [];
      const signIn = action({ allow: 'anyone_always', input: noteSchema }, (appCtx: AppContext) => {
        seen.push({ hasPerson: 'person' in appCtx });
        return Promise.resolve(ok('signed in'));
      });

      const signedOut = await signIn({ note: 'hello' });
      ctx.connections.session.signIn(founderOffThePilot.id);
      const signedIn = await signIn({ note: 'hello' });

      expect(signedOut).toEqual({ ok: true, value: 'signed in' });
      expect(signedIn).toEqual({ ok: true, value: 'signed in' });
      expect(seen).toEqual([{ hasPerson: false }, { hasPerson: false }]);
    });

    it('still validates the input', async () => {
      const signIn = action({ allow: 'anyone_always', input: noteSchema }, () =>
        Promise.resolve(ok('signed in')),
      );

      expect(await signIn({ note: '' })).toMatchObject({
        ok: false,
        error: { code: 'invalid_input' },
      });
    });
  });

  describe('the off switch (I3)', () => {
    it.each([
      ['founder_with_network', () => founder],
      ['staff_or_coach', () => staff],
    ] as const)('refuses %s when the network is switched off', async (allow, person) => {
      offCtx.connections.session.signIn(person().id);
      const guarded = actionWhenOff({ allow, input: noteSchema }, () => Promise.resolve(ok('ran')));

      const result = await guarded({ note: 'hello' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'network_off' },
      });
    });

    it('refuses a no-login email action when the network is switched off', async () => {
      const confirm = actionWhenOff({ allow: 'anyone', input: noteSchema }, () =>
        Promise.resolve(ok('ran')),
      );

      expect(await confirm({ note: 'hello' })).toMatchObject({
        ok: false,
        error: { reason: 'network_off' },
      });
    });

    it("still runs an 'anyone_always' action, signed out: the stop link and sign-in (I4, J1)", async () => {
      const seen: { hasPerson: boolean }[] = [];
      const stop = actionWhenOff(
        { allow: 'anyone_always', input: noteSchema },
        (appCtx: AppContext) => {
          seen.push({ hasPerson: 'person' in appCtx });
          return Promise.resolve(ok('ran'));
        },
      );

      expect(await stop({ note: 'hello' })).toEqual({ ok: true, value: 'ran' });
      expect(seen).toEqual([{ hasPerson: false }]);
    });

    it("still runs a 'signed_in' action: the stand-in OS works without the network", async () => {
      offCtx.connections.session.signIn(founder.id);
      const osAction = actionWhenOff({ allow: 'signed_in', input: noteSchema }, () =>
        Promise.resolve(ok('ran')),
      );

      expect(await osAction({ note: 'hello' })).toEqual({ ok: true, value: 'ran' });
    });
  });

  describe('the person is resolved again on every call (spec 08 S11)', () => {
    it('refuses the second call after the person signs out', async () => {
      const guarded = whoAmI('founder_with_network');
      ctx.connections.session.signIn(founder.id);

      const first = await guarded({ note: 'hello' });
      ctx.connections.session.signOut();
      const second = await guarded({ note: 'hello' });

      expect(first.ok).toBe(true);
      expect(second).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
    });

    it('refuses the second call after the founder is taken off the pilot list', async () => {
      const { founder: pilotFounder } = await insertCompanyWithFounder(ctx);
      const guarded = whoAmI('founder_with_network');
      ctx.connections.session.signIn(pilotFounder.id);

      const first = await guarded({ note: 'hello' });
      await ctx.db.query(`delete from network.pilot_list where person_id = $1`, [pilotFounder.id]);
      const second = await guarded({ note: 'hello' });

      expect(first.ok).toBe(true);
      expect(second).toMatchObject({ ok: false, error: { reason: 'network_not_enabled' } });
    });
  });

  describe('the input', () => {
    it.each([
      ['a missing field', {}],
      ['a blank field', { note: '   ' }],
      ['a field that is too long', { note: 'x'.repeat(21) }],
      ['a field of the wrong type', { note: 42 }],
      ['no argument at all', undefined],
      ['something that is not an object', 'note=hello'],
    ])('returns invalid_input for %s and does not run the handler', async (_case, rawInput) => {
      ctx.connections.session.signIn(founder.id);
      let handlerRan = false;
      const guarded = action({ allow: 'founder_with_network', input: noteSchema }, () => {
        handlerRan = true;
        return Promise.resolve(ok('ran'));
      });

      const result = await guarded(rawInput);

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'invalid_input' },
      });
      expect(handlerRan).toBe(false);
    });

    it('does not echo an invalid argument back', async () => {
      ctx.connections.session.signIn(founder.id);

      const result = await whoAmI('founder_with_network')({
        note: 'Acme Robotics will not sign, says Mei Tanaka',
      });

      expect(JSON.stringify(result)).not.toContain('Acme');
      expect(JSON.stringify(result)).not.toContain('Mei');
    });

    it('checks who is asking before it looks at the input', async () => {
      const result = await whoAmI('founder_with_network')({ note: 42 });

      expect(result).toMatchObject({ ok: false, error: { code: 'not_signed_in' } });
    });
  });

  describe('the result', () => {
    it("hands a service's refusal back as plain code, reason and message", async () => {
      ctx.connections.session.signIn(founder.id);
      const refused = action({ allow: 'founder_with_network', input: noteSchema }, () =>
        Promise.resolve(
          err(appError('conflict', 'blocker_cap_reached', 'You already have 4 open blockers.')),
        ),
      );

      expect(await refused({ note: 'hello' })).toEqual({
        ok: false,
        error: {
          code: 'conflict',
          reason: 'blocker_cap_reached',
          message: 'You already have 4 open blockers.',
        },
      });
    });

    it('lets a redirect from the handler through to Next.js', async () => {
      ctx.connections.session.signIn(founder.id);
      const saveThenLeave = action({ allow: 'founder_with_network', input: noteSchema }, () =>
        redirect('/network'),
      );

      expect(await redirectTargetOf(saveThenLeave({ note: 'hello' }))).toBe('/network');
    });
  });

  describe('an unexpected failure', () => {
    const SECRET_WORDS = 'Acme Robotics has not paid Mei Tanaka';

    function failingAction(lines: LoggedLine[], thrown: unknown) {
      const loggedCtx: AppContext = { ...ctx, logger: recordingLogger(lines) };
      return createActionBuilder(() => Promise.resolve(loggedCtx))(
        { allow: 'founder_with_network', input: noteSchema, name: 'test.fail' },
        () => Promise.reject(thrown),
      );
    }

    it('comes back as a generic "unavailable" error, never as a throw', async () => {
      ctx.connections.session.signIn(founder.id);

      const result = await failingAction([], new TypeError(SECRET_WORDS))({ note: 'hello' });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'unavailable', reason: 'unexpected_error' },
      });
      expect(JSON.stringify(result)).not.toContain('Acme');
    });

    it('logs the kind of error and a request id, never the message or the input', async () => {
      ctx.connections.session.signIn(founder.id);
      const lines: LoggedLine[] = [];

      await failingAction(lines, new TypeError(SECRET_WORDS))({ note: 'private note' });

      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({
        level: 'error',
        event: 'action.failed',
        fields: { action: 'test.fail', errorKind: 'TypeError' },
      });
      expect(String(lines[0]?.fields.requestId)).toMatch(/^[0-9a-f-]{36}$/);
      const written = JSON.stringify(lines);
      expect(written).not.toContain('Acme');
      expect(written).not.toContain('Mei');
      expect(written).not.toContain('private note');
    });

    it('logs the name of a database rule that refused the write', async () => {
      ctx.connections.session.signIn(founder.id);
      const lines: LoggedLine[] = [];
      const databaseRefusal = Object.assign(new Error('blocker_cap_reached'), { code: 'P0001' });

      await failingAction(lines, databaseRefusal)({ note: 'hello' });

      expect(lines[0]?.fields).toMatchObject({
        databaseRule: 'blocker_cap_reached',
        sqlState: 'P0001',
      });
    });

    it('comes back as "unavailable" when the app itself cannot start', async () => {
      const broken = createActionBuilder(() => Promise.reject(new Error('no database')))(
        { allow: 'anyone', input: noteSchema },
        () => Promise.resolve(ok('ran')),
      );

      // With no context there is no logger to use but the console's: keep the test run quiet.
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        expect(await broken({ note: 'hello' })).toMatchObject({
          ok: false,
          error: { code: 'unavailable' },
        });
        expect(consoleError).toHaveBeenCalledTimes(1);
      } finally {
        consoleError.mockRestore();
      }
    });
  });
});
