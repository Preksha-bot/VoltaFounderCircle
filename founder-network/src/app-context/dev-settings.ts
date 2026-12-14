/**
 * Development settings: values for settings that have no honest default, used outside
 * production only. PROTOTYPE ONLY, like `./dev-secrets.ts` beside it.
 *
 * There are two:
 *
 * - **Volta's Slack workspace id (G14).** The "Message on Slack" button needs it as well as the
 *   founder's member id, and the real id is Volta's to give. With no value the button is never
 *   shown, so on a fresh clone the Slack hand-off could not be seen at all, although the seed
 *   gives four founders a member id. G14 says the id is made up in the prototype: here is where.
 * - **The AI service with no key (C1).** Claude Sonnet 5.5 fills the AI seam by default, and it
 *   needs `ANTHROPIC_API_KEY`, which a fresh clone does not have. With neither the key nor
 *   `AI_SERVICE` set, the local rule-based stand-in fills the seam instead, so the prototype
 *   still runs; the start-up log line `ai.service` says which provider is in use. An
 *   `AI_SERVICE` that is set is never changed: `AI_SERVICE=claude` with no key still stops the
 *   app with a message naming the key.
 *
 * In production nothing is filled in: `SLACK_TEAM_ID` unset means no Slack button, and a missing
 * `ANTHROPIC_API_KEY` stops the app at start-up, as `src/lib/config.ts` reads them.
 */

import 'server-only';

import type { Environment } from '@/lib/config';

/**
 * G14: the made-up Slack workspace id the prototype runs with when none is set. It has the shape
 * of a real one (`T` and capitals or digits) and belongs to no workspace, so the button it makes
 * opens Slack and reaches nobody.
 */
export const DEVELOPMENT_SLACK_TEAM_ID = 'T0MADEUP01';

/** C1: what fills the AI seam on your own machine when there is no key and no choice. */
export const DEVELOPMENT_AI_SERVICE = 'standin';

function isSet(value: string | undefined): boolean {
  return (value ?? '').trim() !== '';
}

/**
 * Returns the environment the configuration is read from: `env` itself in production, and
 * outside production `env` with the made-up Slack workspace id where `SLACK_TEAM_ID` is unset or
 * blank, and `AI_SERVICE=standin` where neither `AI_SERVICE` nor `ANTHROPIC_API_KEY` is set. A
 * value that is set always wins.
 */
export function withDevelopmentSettings(env: Environment): Environment {
  if (env.NODE_ENV === 'production') return env;
  const filled: Record<string, string | undefined> = { ...env };
  if (!isSet(env.SLACK_TEAM_ID)) filled.SLACK_TEAM_ID = DEVELOPMENT_SLACK_TEAM_ID;
  if (!isSet(env.AI_SERVICE) && !isSet(env.ANTHROPIC_API_KEY)) {
    filled.AI_SERVICE = DEVELOPMENT_AI_SERVICE;
  }
  return filled;
}
