/**
 * PROTOTYPE ONLY. The outbox page's use cases and its one Server Action, against a real
 * (in-memory) database and the real stand-in sender (connection C5; ASSUMPTIONS H1).
 *
 * For the action, the app's composition is replaced by a test context, so it runs its whole path
 * (who is asking, the access rule, the Zod schema, the service) without Next.js or a cookie.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AppContextModule from '@/app-context';
import { createStandinOutbox, type StandinOutbox } from '@/connections/email/standin-outbox';
import type { EmailMessage } from '@/connections/types';
import { clearOutboxFromForm } from '@/prototype/emails/actions';
import { clearOutbox, getOutboxPage } from '@/prototype/emails/service';

import {
  createTestContext,
  personContext,
  redirectTargetOf,
  type TestContext,
} from '../../support/context';
import { asServiceInTest } from '../../support/database';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  type TestPerson,
} from '../../support/factories';

/** What the mocked composition hands out. Set per test: the app with the network on, or off. */
const harness = vi.hoisted((): { ctx: TestContext | null; outbox: StandinOutbox | null } => ({
  ctx: null,
  outbox: null,
}));

vi.mock('@/app-context', async (importOriginal) => ({
  ...(await importOriginal<typeof AppContextModule>()),
  getAppContext: () => Promise.resolve(harness.ctx),
  getPrototypeStandins: () => Promise.resolve({ outbox: harness.outbox }),
}));

const STOP_LINK = 'http://localhost:4330/email/stop/made-up.token';
const BOARD_LINK = 'http://localhost:4330/network/board/0b0e8a5e-3f0e-4c57-9d8e-5a3f6d1c2b7a';

describe('the outbox page', () => {
  let ctx: TestContext;
  let outbox: StandinOutbox;
  let founder: TestPerson;
  let offPilotFounder: TestPerson;
  let coach: TestPerson;

  function digestFor(person: TestPerson, subject: string): EmailMessage {
    return {
      kind: 'weekly_digest',
      toPersonId: person.id,
      toName: person.fullName,
      toAddress: person.email,
      fromAddress: 'network@made-up.example',
      subject,
      textBody: `Someone could use your help: ${BOARD_LINK}\nStop these emails: ${STOP_LINK}`,
      htmlBody: `<p>Someone could use your help.</p><a href="${STOP_LINK}">Stop these emails</a><script>window.top.location = 'https://elsewhere.example'</script>`,
      headers: {
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        'List-Unsubscribe': `<${STOP_LINK}/one-click>`,
      },
    };
  }

  /** Keeps an email at a set time: the outbox orders by when it kept each one. */
  async function keepAt(message: EmailMessage, keptAt: string): Promise<string> {
    await outbox.send(message);
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ id: string }>(
        `update prototype.outbox set created_at = $1 where subject = $2 returning id`,
        [keptAt, message.subject],
      ),
    );
    const [row] = rows;
    if (row === undefined) throw new Error('The email was not kept.');
    return row.id;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    outbox = createStandinOutbox(ctx.db);
    const company = await insertCompany(ctx);
    founder = await insertFounder(ctx, company);
    offPilotFounder = await insertFounder(ctx, company, { onPilotList: false });
    coach = await insertCoach(ctx);
  });
  afterAll(() => ctx.db.close());

  beforeEach(async () => {
    await outbox.clearOutbox();
    ctx.connections.session.signOut();
    harness.ctx = ctx;
    harness.outbox = outbox;
  });

  it('lists every kept email, newest first, with nothing open', async () => {
    await keepAt(digestFor(founder, 'The older email'), '2026-11-17T13:00:00.000Z');
    await keepAt(digestFor(coach, 'The newer email'), '2026-11-18T07:00:00.000Z');

    const view = await getOutboxPage(outbox, { openEmailId: null });

    expect(view.opened).toEqual({ kind: 'none' });
    expect(view.emails.map((email) => email.subject)).toEqual([
      'The newer email',
      'The older email',
    ]);
    expect(view.emails.map((email) => email.isOpen)).toEqual([false, false]);
    expect(view.emails[1]).toMatchObject({
      kind: 'weekly_digest',
      toName: founder.fullName,
      toAddress: founder.email,
    });
  });

  it('opens the email the address names, with its text and HTML bodies and its headers', async () => {
    const id = await keepAt(digestFor(founder, 'Opened'), '2026-11-17T13:00:00.000Z');
    await keepAt(digestFor(coach, 'Not opened'), '2026-11-18T07:00:00.000Z');

    const view = await getOutboxPage(outbox, { openEmailId: id });

    expect(view.opened.kind).toBe('open');
    if (view.opened.kind !== 'open') return;
    expect(view.opened.email).toMatchObject({
      id,
      subject: 'Opened',
      fromAddress: 'network@made-up.example',
      toAddress: founder.email,
    });
    expect(view.opened.email.textBody).toContain('Someone could use your help');
    // The HTML body is handed on untouched: the page shows it in a locked frame, never in itself.
    expect(view.opened.email.htmlBody).toContain('<script>');
    expect(view.opened.email.headers.map((header) => header.name)).toEqual([
      'List-Unsubscribe',
      'List-Unsubscribe-Post',
    ]);
    expect(view.emails.map((email) => [email.subject, email.isOpen])).toEqual([
      ['Not opened', false],
      ['Opened', true],
    ]);
  });

  it('lists the links of an opened email as real links, so a Confirm page can be opened', async () => {
    const id = await keepAt(digestFor(founder, 'With links'), '2026-11-17T13:00:00.000Z');

    const view = await getOutboxPage(outbox, { openEmailId: id });

    expect(view.opened.kind === 'open' && view.opened.email.links).toEqual([BOARD_LINK, STOP_LINK]);
  });

  it('opens an email whose id the address writes in capitals', async () => {
    const id = await keepAt(digestFor(founder, 'Capitals'), '2026-11-17T13:00:00.000Z');

    const view = await getOutboxPage(outbox, { openEmailId: id.toUpperCase() });

    expect(view.opened.kind).toBe('open');
  });

  it('opens nothing, and says so, for an id the outbox does not hold or that is no id at all', async () => {
    await keepAt(digestFor(founder, 'Kept'), '2026-11-17T13:00:00.000Z');

    for (const asked of ['3f2b6c1e-8a57-4d0b-9c61-2e7a5b9d4f10', 'not-an-id', '']) {
      const view = await getOutboxPage(outbox, { openEmailId: asked });
      expect(view.opened).toEqual({ kind: 'not_found' });
      expect(view.emails.map((email) => email.isOpen)).toEqual([false]);
    }
  });

  it('clears the outbox and says how many emails it held; a second press finds nothing', async () => {
    await keepAt(digestFor(founder, 'One'), '2026-11-17T13:00:00.000Z');
    await keepAt(digestFor(coach, 'Two'), '2026-11-18T07:00:00.000Z');
    const personCtx = await personContext(ctx, founder.id);

    expect(await clearOutbox(personCtx, outbox)).toEqual({ ok: true, value: { clearedCount: 2 } });
    expect(await clearOutbox(personCtx, outbox)).toEqual({ ok: true, value: { clearedCount: 0 } });
    expect((await getOutboxPage(outbox, { openEmailId: null })).emails).toEqual([]);
  });

  describe('the "Clear" action', () => {
    it('clears nothing when nobody is signed in', async () => {
      await keepAt(digestFor(founder, 'Still here'), '2026-11-17T13:00:00.000Z');

      expect(await redirectTargetOf(clearOutboxFromForm())).toBe('/prototype/emails');

      expect(await outbox.listOutbox()).toHaveLength(1);
    });

    it('clears for any signed-in person, whatever their role: a coach', async () => {
      await keepAt(digestFor(founder, 'To clear'), '2026-11-17T13:00:00.000Z');
      ctx.connections.session.signIn(coach.id);

      expect(await redirectTargetOf(clearOutboxFromForm())).toBe('/prototype/emails');

      expect(await outbox.listOutbox()).toEqual([]);
    });

    it('clears for a founder who is not on the pilot list, with the off switch set', async () => {
      await keepAt(digestFor(founder, 'To clear'), '2026-11-17T13:00:00.000Z');
      harness.ctx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
      harness.ctx.connections.session.signIn(offPilotFounder.id);

      expect(await redirectTargetOf(clearOutboxFromForm())).toBe('/prototype/emails');

      expect(await outbox.listOutbox()).toEqual([]);
    });
  });
});
