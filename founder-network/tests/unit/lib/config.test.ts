/**
 * Tests for the configuration loader: the defaults, each setting's check, the rule that a
 * missing secret stops the app unless development secrets were passed, and the rule that Claude
 * (the default AI service) needs its key (C1).
 */

import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  ConfigError,
  loadConfig,
  resolveDataDirectory,
  type DevelopmentSecrets,
  type Environment,
} from '@/lib/config';

const PROJECT_ROOT = resolve('/made-up/founder-network');

function base64Of(byte: number, length = 32): string {
  return Buffer.alloc(length, byte).toString('base64');
}

const DEVELOPMENT_SECRETS: DevelopmentSecrets = {
  LINK_SIGNING_SECRET: base64Of(2),
  SESSION_SECRET: base64Of(3),
  JOB_SECRET: base64Of(4),
};

/** A made-up Claude key: the form of a real one, belonging to no account. */
const MADE_UP_ANTHROPIC_KEY = 'made-up-test-key';

const SECRETS_IN_ENVIRONMENT: Environment = {
  LINK_SIGNING_SECRET: base64Of(12),
  SESSION_SECRET: base64Of(13),
  JOB_SECRET: base64Of(14),
  ANTHROPIC_API_KEY: MADE_UP_ANTHROPIC_KEY,
};

/** The environment of a run with the local AI stand-in, which needs no key. */
const STANDIN_AI: Environment = { AI_SERVICE: 'standin' };

function problemsOf(env: Environment, developmentSecrets?: DevelopmentSecrets): readonly string[] {
  try {
    loadConfig(env, developmentSecrets, PROJECT_ROOT);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  throw new Error('Expected a ConfigError, but the configuration was accepted.');
}

describe('loadConfig', () => {
  it('gives the documented defaults when the environment sets nothing but the Claude key', () => {
    const config = loadConfig(
      { ANTHROPIC_API_KEY: MADE_UP_ANTHROPIC_KEY },
      DEVELOPMENT_SECRETS,
      PROJECT_ROOT,
    );

    expect(config).toMatchObject({
      appBaseUrl: 'http://localhost:4330',
      dataDirectory: resolve(PROJECT_ROOT, '.data'),
      datasetDirectory: resolve(PROJECT_ROOT, '..'),
      isNetworkEnabled: true,
      backupRetentionDays: 7,
      aiTimeoutMs: 5000,
      aiService: 'claude',
      aiStandin: 'rules',
      slackTeamId: null,
      staffSummaryEmail: null,
    });
    expect(config.secrets.anthropicApiKey).toBe(MADE_UP_ANTHROPIC_KEY);
    expect(config.emailFrom).toMatch(/\.example$/);
    expect(config.postalAddress).toContain('made-up');
  });

  it('reads every setting from the environment', () => {
    const config = loadConfig(
      {
        ...SECRETS_IN_ENVIRONMENT,
        APP_BASE_URL: 'https://os.volta.example/',
        DATA_DIRECTORY: 'local-data',
        DATASET_DIRECTORY: resolve('/made-up/dataset'),
        NETWORK_ENABLED: 'false',
        BACKUP_RETENTION_DAYS: '14',
        AI_TIMEOUT_MS: '1500',
        AI_SERVICE: 'standin',
        AI_STANDIN: 'unavailable',
        SLACK_TEAM_ID: 'T0MADEUP01',
        EMAIL_FROM: 'network@volta.example',
        STAFF_SUMMARY_EMAIL: 'programme-team@volta.example',
        POSTAL_ADDRESS: '2 Example Road, Halifax',
      },
      undefined,
      PROJECT_ROOT,
    );

    expect(config).toMatchObject({
      appBaseUrl: 'https://os.volta.example',
      dataDirectory: resolve(PROJECT_ROOT, 'local-data'),
      datasetDirectory: resolve('/made-up/dataset'),
      isNetworkEnabled: false,
      backupRetentionDays: 14,
      aiTimeoutMs: 1500,
      aiService: 'standin',
      aiStandin: 'unavailable',
      slackTeamId: 'T0MADEUP01',
      emailFrom: 'network@volta.example',
      staffSummaryEmail: 'programme-team@volta.example',
      postalAddress: '2 Example Road, Halifax',
    });
  });

  it('treats a blank variable as not set', () => {
    const config = loadConfig(
      { ...STANDIN_AI, APP_BASE_URL: '  ', NETWORK_ENABLED: '' },
      DEVELOPMENT_SECRETS,
    );

    expect(config.appBaseUrl).toBe('http://localhost:4330');
    expect(config.isNetworkEnabled).toBe(true);
  });

  it('decodes the secrets from the environment in preference to the development ones', () => {
    const { secrets } = loadConfig(SECRETS_IN_ENVIRONMENT, DEVELOPMENT_SECRETS, PROJECT_ROOT);

    expect(Buffer.from(secrets.linkSigningSecret).equals(Buffer.alloc(32, 12))).toBe(true);
    expect(Buffer.from(secrets.sessionSecret).equals(Buffer.alloc(32, 13))).toBe(true);
    expect(secrets.jobSecret).toBe(base64Of(14));
  });

  it('uses the development secrets where the environment gives none', () => {
    const { secrets } = loadConfig(STANDIN_AI, DEVELOPMENT_SECRETS, PROJECT_ROOT);

    expect(Buffer.from(secrets.linkSigningSecret).equals(Buffer.alloc(32, 2))).toBe(true);
    expect(secrets.jobSecret).toBe(base64Of(4));
  });

  // Laura 20 Nov, L2: reply text is plain text that Volta staff may read, so there is no key.
  it('holds no key for reply text, and ignores one left in the environment', () => {
    const { secrets } = loadConfig(
      {
        ...SECRETS_IN_ENVIRONMENT,
        REPLY_TEXT_KEY_K1: base64Of(21),
        REPLY_TEXT_CURRENT_KEY_ID: 'k9',
      },
      undefined,
      PROJECT_ROOT,
    );

    expect(Object.keys(secrets).sort()).toEqual([
      'anthropicApiKey',
      'jobSecret',
      'linkSigningSecret',
      'sessionSecret',
    ]);
  });

  it('stops, naming each missing secret and the Claude key, when no development secrets are passed', () => {
    const problems = problemsOf({});

    expect(problems).toHaveLength(4);
    for (const variable of Object.keys(SECRETS_IN_ENVIRONMENT)) {
      expect(problems.some((problem) => problem.startsWith(`${variable} is not set`))).toBe(true);
    }
  });

  it.each([
    ['LINK_SIGNING_SECRET', base64Of(2, 8)],
    ['LINK_SIGNING_SECRET', 'not base64!'],
    ['SESSION_SECRET', 'short'],
    ['JOB_SECRET', base64Of(4, 8)],
  ])('refuses %s when it is too short or not base64', (variable, value) => {
    const problems = problemsOf({ ...SECRETS_IN_ENVIRONMENT, [variable]: value });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(new RegExp(`^${variable} must be base64 text`));
  });

  it.each([
    ['APP_BASE_URL', 'ftp://files.example'],
    ['APP_BASE_URL', 'not a url'],
    ['NETWORK_ENABLED', 'maybe'],
    ['BACKUP_RETENTION_DAYS', '-1'],
    ['BACKUP_RETENTION_DAYS', 'seven'],
    ['AI_TIMEOUT_MS', '5'],
    ['AI_SERVICE', 'openai'],
    ['AI_STANDIN', 'a-real-provider'],
    ['ANTHROPIC_API_KEY', 'two words'],
    ['SLACK_TEAM_ID', '@volta'],
    ['EMAIL_FROM', 'nobody'],
    ['STAFF_SUMMARY_EMAIL', 'the programme team'],
  ])('refuses %s set to %j', (variable, value) => {
    const problems = problemsOf({ ...SECRETS_IN_ENVIRONMENT, [variable]: value });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(new RegExp(`^${variable} must be `));
  });

  it('reports every problem at once', () => {
    const problems = problemsOf({ APP_BASE_URL: 'nope', AI_TIMEOUT_MS: 'slow' });

    expect(problems.map((problem) => problem.split(' ')[0]).sort()).toEqual([
      'AI_TIMEOUT_MS',
      'ANTHROPIC_API_KEY',
      'APP_BASE_URL',
      'JOB_SECRET',
      'LINK_SIGNING_SECRET',
      'SESSION_SECRET',
    ]);
  });

  it('never puts a value in the error message', () => {
    const secretValue = 'c2VjcmV0LXZhbHVlLXRoYXQtaXMtdG9vLXNob3J0';
    const env = { ...SECRETS_IN_ENVIRONMENT, SESSION_SECRET: secretValue, EMAIL_FROM: 'oops' };
    let message = '';
    try {
      loadConfig(env, undefined, PROJECT_ROOT);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toContain('SESSION_SECRET');
    expect(message).toContain('EMAIL_FROM');
    expect(message).not.toContain(secretValue);
    expect(message).not.toContain('oops');
  });
});

describe('loadConfig: the AI service (C1)', () => {
  it('puts Claude in the AI seam by default, and stops the app when its key is missing', () => {
    const { ANTHROPIC_API_KEY: key, ...others } = SECRETS_IN_ENVIRONMENT;
    const problems = problemsOf(others);

    expect(key).toBe(MADE_UP_ANTHROPIC_KEY);
    expect(problems).toEqual([expect.stringMatching(/^ANTHROPIC_API_KEY is not set\. /)]);
    expect(problems[0]).toContain('AI_SERVICE=standin');
  });

  it('stops the app when AI_SERVICE=claude is asked for with no key, even with development secrets', () => {
    expect(problemsOf({ AI_SERVICE: 'claude' }, DEVELOPMENT_SECRETS)).toEqual([
      expect.stringMatching(/^ANTHROPIC_API_KEY is not set/),
    ]);
  });

  it('holds the key when Claude fills the AI seam', () => {
    const config = loadConfig(
      { ...SECRETS_IN_ENVIRONMENT, AI_SERVICE: 'claude' },
      undefined,
      PROJECT_ROOT,
    );

    expect(config.aiService).toBe('claude');
    expect(config.secrets.anthropicApiKey).toBe(MADE_UP_ANTHROPIC_KEY);
  });

  it('needs no key for the local stand-in, and holds none even when one is set', () => {
    const withoutKey = loadConfig(STANDIN_AI, DEVELOPMENT_SECRETS, PROJECT_ROOT);
    const withKey = loadConfig(
      { ...SECRETS_IN_ENVIRONMENT, ...STANDIN_AI },
      undefined,
      PROJECT_ROOT,
    );

    expect(withoutKey.aiService).toBe('standin');
    expect(withoutKey.secrets.anthropicApiKey).toBeNull();
    expect(withKey.secrets.anthropicApiKey).toBeNull();
  });

  it('never puts the key in an error message', () => {
    const badKey = 'not-a-real-key has a space';
    let message = '';
    try {
      loadConfig({ ...SECRETS_IN_ENVIRONMENT, ANTHROPIC_API_KEY: badKey }, undefined, PROJECT_ROOT);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toContain('ANTHROPIC_API_KEY');
    expect(message).not.toContain(badKey);
    expect(message).not.toContain('not-a-real-key');
  });
});

describe('resolveDataDirectory', () => {
  it('is .data in the project folder unless the environment says otherwise', () => {
    expect(resolveDataDirectory({}, PROJECT_ROOT)).toBe(resolve(PROJECT_ROOT, '.data'));
    expect(resolveDataDirectory({ DATA_DIRECTORY: ' ' }, PROJECT_ROOT)).toBe(
      resolve(PROJECT_ROOT, '.data'),
    );
    expect(resolveDataDirectory({ DATA_DIRECTORY: 'elsewhere' }, PROJECT_ROOT)).toBe(
      resolve(PROJECT_ROOT, 'elsewhere'),
    );
  });
});
