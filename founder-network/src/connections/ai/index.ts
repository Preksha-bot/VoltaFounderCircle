/**
 * What fills the AI seam (`TidyProvider`; ASSUMPTIONS C1, C8, C9).
 *
 * `src/connections/index.ts` calls `createTidyProvider(config)` and nothing else from this
 * folder, so the wiring of the AI seam is changed here by whoever owns this folder.
 * `config.aiService` (`AI_SERVICE`) decides:
 *
 * - `claude` (the default): Claude Sonnet 5.5 on Claude's own API (`claude.ts`), with
 *   `ANTHROPIC_API_KEY`. Chosen by Preksha on 27 Nov 2026 from the AI service test.
 * - `standin`: a local stand-in, which makes no network call. `config.aiStandin` (`AI_STANDIN`)
 *   picks it: `rules` (the default), the rule-based stand-in (C9, `standin-rules.ts`), which
 *   places a topic by word rules and cannot reword; or `unavailable` (`standin-unavailable.ts`),
 *   which always fails, so the fallback card (C8) can be shown on purpose. Tests and a run
 *   without a key use them (`src/app-context/dev-settings.ts`).
 *
 * `word-rules.ts` and `topic-keywords.ts`, beside this file, are NOT stand-ins: they hold the
 * topic word rules and the placeholder words, are used by the rule-based stand-in AND by the tidy
 * feature's own fallback (C8), and stay when the stand-ins are removed (CONTRACTS, section 5,
 * tidy). `standin-new-topics.ts` goes with `standin-rules.ts`.
 */

import 'server-only';

import type { AppConfig } from '@/lib/config';

import type { TidyProvider } from '../types';

import { createClaudeTidyProvider } from './claude';
import { createRulesTidyProvider } from './standin-rules';
import { createUnavailableTidyProvider } from './standin-unavailable';

/** Thrown when Claude is asked for with no key. `loadConfig` already refuses that setting. */
export class MissingAiServiceKeyError extends Error {
  constructor() {
    super('ANTHROPIC_API_KEY is not set, and AI_SERVICE is claude.');
    this.name = 'MissingAiServiceKeyError';
  }
}

/**
 * Builds a local stand-in for the AI seam. No network call is ever made.
 *
 * @param config only `aiStandin` is read.
 */
export function createStandinTidyProvider(config: Pick<AppConfig, 'aiStandin'>): TidyProvider {
  switch (config.aiStandin) {
    case 'rules':
      return createRulesTidyProvider();
    case 'unavailable':
      return createUnavailableTidyProvider();
  }
}

/**
 * Builds what the tidy step talks to: Claude Sonnet 5.5, or the stand-in the configuration
 * names. Makes no call itself.
 *
 * @param config `aiService`, `aiStandin` and `secrets.anthropicApiKey` are read.
 * @throws MissingAiServiceKeyError for `claude` with no key: a configuration `loadConfig` never
 *   returns, so only a hand-made one can reach it.
 */
export function createTidyProvider(
  config: Pick<AppConfig, 'aiService' | 'aiStandin'> & {
    readonly secrets: Pick<AppConfig['secrets'], 'anthropicApiKey'>;
  },
): TidyProvider {
  switch (config.aiService) {
    case 'claude': {
      const apiKey = config.secrets.anthropicApiKey;
      if (apiKey === null) throw new MissingAiServiceKeyError();
      return createClaudeTidyProvider({ apiKey });
    }
    case 'standin':
      return createStandinTidyProvider(config);
  }
}
