/**
 * The two pure parts of what a command-line script calls first (`src/app-context/command-line.ts`; CONTRACTS,
 * section 0, rule 12): which import conditions a module is resolved with, and how `.env.local`
 * and `.env` reach a script. The whole chain, run for real through `tsx`, is tested in
 * `tests/integration/app-context/command-line.test.ts`.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { conditionsForScript, loadEnvFiles } from '@/app-context/command-line';

describe('conditionsForScript', () => {
  it('drops react-server for everything but server-only, so React loads in its ordinary build', () => {
    expect(conditionsForScript('react', ['node', 'import', 'react-server'])).toEqual([
      'node',
      'import',
    ]);
    expect(conditionsForScript('next/link', ['node', 'require'])).toEqual(['node', 'require']);
  });

  it('adds react-server for server-only, so it resolves to its empty module', () => {
    expect(conditionsForScript('server-only', ['node', 'require'])).toEqual([
      'node',
      'require',
      'react-server',
    ]);
    expect(conditionsForScript('server-only', ['react-server', 'node'])).toEqual([
      'node',
      'react-server',
    ]);
  });
});

describe('loadEnvFiles', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = mkdtempSync(join(tmpdir(), 'founder-network-env-'));
  });

  afterEach(() => {
    rmSync(projectRoot, { recursive: true, force: true });
  });

  it('reads .env.local, so the off switch set there reaches a script (I3)', () => {
    writeFileSync(join(projectRoot, '.env.local'), 'NETWORK_ENABLED=false\n# a comment\n');
    const env: Record<string, string | undefined> = {};

    expect(loadEnvFiles(projectRoot, env)).toEqual(['.env.local']);
    expect(env).toEqual({ NETWORK_ENABLED: 'false' });
  });

  it('never replaces a variable the environment already holds', () => {
    writeFileSync(join(projectRoot, '.env.local'), 'NETWORK_ENABLED=false\nAI_STANDIN=rules\n');
    const env: Record<string, string | undefined> = { NETWORK_ENABLED: 'true' };

    loadEnvFiles(projectRoot, env);

    expect(env).toEqual({ NETWORK_ENABLED: 'true', AI_STANDIN: 'rules' });
  });

  it('lets .env.local win over .env', () => {
    writeFileSync(join(projectRoot, '.env.local'), 'AI_TIMEOUT_MS=500\n');
    writeFileSync(join(projectRoot, '.env'), 'AI_TIMEOUT_MS=9000\nBACKUP_RETENTION_DAYS=14\n');
    const env: Record<string, string | undefined> = {};

    expect(loadEnvFiles(projectRoot, env)).toEqual(['.env.local', '.env']);
    expect(env).toEqual({ AI_TIMEOUT_MS: '500', BACKUP_RETENTION_DAYS: '14' });
  });

  it('does nothing when there is no file', () => {
    const env: Record<string, string | undefined> = {};

    expect(loadEnvFiles(projectRoot, env)).toEqual([]);
    expect(env).toEqual({});
  });
});
