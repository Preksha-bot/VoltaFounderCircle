/**
 * STAND-IN for an AI service that is down (ASSUMPTIONS A1, C1, C8).
 *
 * It answers every request with "unavailable", so the tidy step's fallback (C8: the founder's
 * own words, a headline cut from the first sentence, "Topic: pick one" and the recognition
 * warning) can be shown on purpose in the running prototype. The setting
 * `AI_STANDIN=unavailable` picks it (`./index.ts`); the default is the rule-based stand-in
 * beside this file (`./standin-rules.ts`, C9).
 */

import 'server-only';

import type { TidyProvider } from '../types';

/** Thrown by a `TidyProvider` that cannot answer. Carries nothing of the request. */
export class TidyProviderUnavailableError extends Error {
  constructor() {
    super('The AI service is not connected.');
    this.name = 'TidyProviderUnavailableError';
  }
}

/** Builds a `TidyProvider` that rejects every request, so the tidy step always falls back. */
export function createUnavailableTidyProvider(): TidyProvider {
  return {
    name: 'standin-unavailable',
    complete: () => Promise.reject(new TidyProviderUnavailableError()),
  };
}
