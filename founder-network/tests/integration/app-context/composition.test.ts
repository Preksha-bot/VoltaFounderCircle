/**
 * The composition root, started for real on a throwaway data folder: it wires every part, gives
 * one instance per process, does not keep a failed start, and makes its own development
 * secrets. This is the only test that opens an on-disk database.
 */

import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { closeAppContext, getAppContext, getPrototypeStandins, loadAppConfig } from '@/app-context';
import { DEVELOPMENT_SECRETS_FILE } from '@/app-context/dev-secrets';
import { DEVELOPMENT_SLACK_TEAM_ID } from '@/app-context/dev-settings';
import { ConfigError } from '@/lib/config';
import { addDays } from '@/lib/clock';

const SETTINGS = ['DATA_DIRECTORY', 'APP_BASE_URL', 'NETWORK_ENABLED'] as const;

describe('getAppContext', () => {
  let dataDirectory: string;
  const settingsBefore = new Map<string, string | undefined>();

  beforeAll(() => {
    dataDirectory = mkdtempSync(join(tmpdir(), 'founder-network-data-'));
    for (const name of SETTINGS) settingsBefore.set(name, process.env[name]);
    process.env.DATA_DIRECTORY = dataDirectory;
  });

  afterAll(async () => {
    await closeAppContext();
    for (const [name, value] of settingsBefore) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    rmSync(dataDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('does not keep a start that failed: the next call tries again', async () => {
    // Whatever ran before: a context that is already built would never read the bad setting.
    await closeAppContext();
    process.env.APP_BASE_URL = 'not an address';
    try {
      await expect(getAppContext()).rejects.toBeInstanceOf(ConfigError);
    } finally {
      // Put back even when the expectation fails, so the setting cannot leak into another test.
      delete process.env.APP_BASE_URL;
    }

    const ctx = await getAppContext();

    expect(ctx.config.appBaseUrl).toBe('http://localhost:4330');
  });

  it('gives the same context on every call', async () => {
    const [first, second] = await Promise.all([getAppContext(), getAppContext()]);

    expect(second).toBe(first);
    expect(second.db).toBe(first.db);
  });

  it('opens a database with the whole schema applied, under the data folder', async () => {
    const ctx = await getAppContext();

    const tables = await ctx.db.query<{ total: number }>(
      `select count(*)::int as total from information_schema.tables
       where table_schema = 'network' and table_type = 'BASE TABLE'`,
    );

    expect(tables[0]?.total).toBeGreaterThanOrEqual(19);
    expect(existsSync(join(dataDirectory, 'pgdata'))).toBe(true);
  });

  it('makes its own development secrets, and a link signer that works with them', async () => {
    const ctx = await getAppContext();

    const token = ctx.linkSigner.sign({ kind: 'stop' }, addDays(ctx.clock.now(), 1));

    expect(existsSync(join(dataDirectory, DEVELOPMENT_SECRETS_FILE))).toBe(true);
    expect(
      ctx.linkSigner.verify(token, z.object({ kind: z.literal('stop') }), ctx.clock.now()).ok,
    ).toBe(true);
  });

  // Laura 20 Nov, L2: reply text is plain text Volta staff may read, so nothing encrypts it.
  it('carries no cipher for reply text', async () => {
    const ctx = await getAppContext();

    expect(Object.keys(ctx).sort()).toEqual([
      'clock',
      'config',
      'connections',
      'db',
      'linkSigner',
      'logger',
    ]);
  });

  it('wires the stand-ins: no email leaves, the AI seam is the local stand-in the configuration names, nobody is signed in without a pick', async () => {
    const ctx = await getAppContext();
    const standins = await getPrototypeStandins();

    // Tests run with AI_SERVICE=standin (vitest.config.mts), so never a real provider: `rules`
    // by default (C9); `unavailable` when AI_STANDIN says so.
    expect(ctx.config.aiService).toBe('standin');
    expect(['rules', 'unavailable']).toContain(ctx.config.aiStandin);
    expect(ctx.connections.ai.name).toBe(`standin-${ctx.config.aiStandin}`);
    expect(ctx.connections.email).toBe(standins.outbox);
    expect(ctx.connections.session).toBe(standins.session);
    expect(ctx.clock).toBe(standins.clock);
    expect(await standins.outbox.listOutbox()).toEqual([]);
  });

  it("moves the app's clock when the prototype's control does", async () => {
    const ctx = await getAppContext();
    const { clock } = await getPrototypeStandins();
    const startedAt = ctx.clock.now().getTime();

    await clock.setOffsetSeconds(clock.offsetSeconds() + 7 * 24 * 60 * 60);

    expect(ctx.clock.now().getTime() - startedAt).toBeGreaterThanOrEqual(7 * 24 * 60 * 60 * 1000);
  });

  it('runs with a made-up Slack workspace id outside production, and with none in production (G14)', () => {
    const secret = Buffer.alloc(32, 9).toString('base64');
    const production = {
      NODE_ENV: 'production',
      DATA_DIRECTORY: dataDirectory,
      LINK_SIGNING_SECRET: secret,
      SESSION_SECRET: secret,
      JOB_SECRET: secret,
      ANTHROPIC_API_KEY: 'made-up-test-key',
    };

    expect(
      loadAppConfig({ NODE_ENV: 'development', DATA_DIRECTORY: dataDirectory }).slackTeamId,
    ).toBe(DEVELOPMENT_SLACK_TEAM_ID);
    expect(loadAppConfig(production).slackTeamId).toBeNull();
    expect(loadAppConfig({ ...production, SLACK_TEAM_ID: 'T024BE7LD' }).slackTeamId).toBe(
      'T024BE7LD',
    );
  });

  it('can be closed and started again, keeping what was saved', async () => {
    const offsetBefore = (await getPrototypeStandins()).clock.offsetSeconds();
    const first = await getAppContext();

    await closeAppContext();
    const second = await getAppContext();

    expect(second).not.toBe(first);
    expect((await getPrototypeStandins()).clock.offsetSeconds()).toBe(offsetBefore);
  });
});
