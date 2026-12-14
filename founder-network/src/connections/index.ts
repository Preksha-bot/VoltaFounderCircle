/**
 * Builds what fills every outside seam (ARCHITECTURE, section 7).
 *
 * This is where the prototype says "there is no real Founder OS or email sender here". The AI
 * service is real: Claude Sonnet 5.5 (C1, chosen 27 Nov 2026), unless the configuration puts a
 * local stand-in in its place. `src/app-context/index.ts` calls `buildStandinConnections` once
 * and hands features the ports only (`Connections`); the wider stand-in objects, with their
 * extra prototype-only functions, go to `src/prototype` and `src/app/prototype` through
 * `getPrototypeStandins()`.
 *
 * | Seam                   | Line below            | Swap for                                    |
 * | ---------------------- | --------------------- | ------------------------------------------- |
 * | C1, C7 who's signed in | `session: ...`        | an adapter over `supabase.auth.getClaims()` |
 * | C5 send one email      | `email: ...`          | an adapter over the OS's sender             |
 * | AI service             | `ai: ...` (`./ai`)    | nothing: Claude Sonnet 5.5 is wired in      |
 *
 * What fills the AI seam is decided inside `./ai/index.ts`, from `config.aiService` and
 * `config.aiStandin`.
 */

import 'server-only';

import type { Database } from '@/db/types';
import type { AppConfig } from '@/lib/config';

import { createTidyProvider } from './ai';
import { createStandinOutbox, type StandinOutbox } from './email/standin-outbox';
import { createStandinSession, type StandinSession } from './os/standin-session';
import type { Connections } from './types';

/**
 * The stand-ins, typed as what they are. Assignable to `Connections`, and also carrying the
 * prototype-only functions (`signInAs`, `listOutbox`, ...).
 */
export interface StandinConnections extends Connections {
  readonly session: StandinSession;
  readonly email: StandinOutbox;
}

/**
 * Builds every stand-in connection for the prototype.
 *
 * @param db the prototype's database: the outbox lives in it.
 * @param config for the session secret, whether cookies are `secure`, and what fills the AI
 *   seam (`aiService`, `aiStandin`, the Claude key).
 */
export function buildStandinConnections(db: Database, config: AppConfig): StandinConnections {
  return {
    session: createStandinSession({
      secret: config.secrets.sessionSecret,
      isSecure: config.appBaseUrl.startsWith('https://'),
    }),
    email: createStandinOutbox(db),
    ai: createTidyProvider(config),
  };
}
