/**
 * The development settings (`src/app-context/dev-settings.ts`): outside production, the Slack workspace id is
 * made up (ASSUMPTIONS G14) and a run with no Claude key gets the local AI stand-in (C1); a value
 * that is set wins, and production gets nothing filled in.
 */

import { describe, expect, it } from 'vitest';

import {
  DEVELOPMENT_AI_SERVICE,
  DEVELOPMENT_SLACK_TEAM_ID,
  withDevelopmentSettings,
} from '@/app-context/dev-settings';

describe('withDevelopmentSettings', () => {
  it.each([[{ NODE_ENV: 'development' }], [{ NODE_ENV: 'test' }], [{}]])(
    'gives the made-up Slack workspace id outside production: %j',
    (env) => {
      expect(withDevelopmentSettings(env).SLACK_TEAM_ID).toBe(DEVELOPMENT_SLACK_TEAM_ID);
    },
  );

  it('treats a blank value as unset, as the configuration does', () => {
    const env = { NODE_ENV: 'development', SLACK_TEAM_ID: '  ' };

    expect(withDevelopmentSettings(env).SLACK_TEAM_ID).toBe(DEVELOPMENT_SLACK_TEAM_ID);
  });

  it('keeps a workspace id that is set, and every other variable as it was', () => {
    const env = {
      NODE_ENV: 'development',
      SLACK_TEAM_ID: 'T024BE7LD',
      APP_BASE_URL: 'http://x',
      ANTHROPIC_API_KEY: 'made-up-test-key',
    };

    expect(withDevelopmentSettings(env)).toEqual(env);
  });

  it('makes nothing up in production: no value means no Slack button, and no key stops the app', () => {
    const env = { NODE_ENV: 'production' };

    expect(withDevelopmentSettings(env)).toBe(env);
    expect(withDevelopmentSettings(env).SLACK_TEAM_ID).toBeUndefined();
    expect(withDevelopmentSettings(env).AI_SERVICE).toBeUndefined();
  });

  it('gives the local AI stand-in outside production when there is no Claude key and no choice (C1)', () => {
    expect(withDevelopmentSettings({ NODE_ENV: 'development' }).AI_SERVICE).toBe(
      DEVELOPMENT_AI_SERVICE,
    );
    expect(
      withDevelopmentSettings({ NODE_ENV: 'development', ANTHROPIC_API_KEY: ' ' }).AI_SERVICE,
    ).toBe('standin');
  });

  it('leaves the AI service alone when a key is set or a service is named', () => {
    const withKey = { NODE_ENV: 'development', ANTHROPIC_API_KEY: 'made-up-test-key' };
    const namedClaude = { NODE_ENV: 'development', AI_SERVICE: 'claude' };

    expect(withDevelopmentSettings(withKey).AI_SERVICE).toBeUndefined();
    // Named but with no key: left as it is, so the configuration stops with a message.
    expect(withDevelopmentSettings(namedClaude).AI_SERVICE).toBe('claude');
  });

  it('gives an id the configuration accepts', () => {
    // The same shape `src/lib/config.ts` checks: T, then 5 to 20 capitals or digits.
    expect(DEVELOPMENT_SLACK_TEAM_ID).toMatch(/^T[A-Z0-9]{5,20}$/);
  });
});
