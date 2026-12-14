/**
 * The context every service function receives (ARCHITECTURE, section 4).
 *
 * Dependencies arrive through this object and never through a module-level singleton imported
 * deep in the tree. That is what lets a test hand a service a fixed clock, an in-memory database
 * and recording stand-ins (`tests/support/context.ts`), and what lets the real Founder OS hand
 * it the real ones (`./index.ts`).
 */

import type { Connections, PersonRole } from '@/connections/types';
import type { Database } from '@/db/types';
import type { Clock } from '@/lib/clock';
import type { AppConfig } from '@/lib/config';
import type { Logger } from '@/lib/logger';
import type { TokenSigner } from '@/lib/signed-token';

export type { PersonRole };

/**
 * The person a request is made by: one row of `network.current_person`, their company's name,
 * and the answer of `network.has_network_access()`.
 *
 * It is read from the database as that person on every request and every Server Action (spec 08
 * S11, V8), never kept in a cookie. Privacy rule 6: `fullName` and `email` never go into a log
 * line; log `personId`.
 */
export interface CurrentPerson {
  /** The sign-in id: what `auth.uid()` returns for them. */
  readonly personId: string;
  readonly fullName: string;
  /** Their own email address, from the OS. */
  readonly email: string;
  /** Their company. Null for Volta staff and coaches. */
  readonly companyId: string | null;
  /** Their company's name. Null exactly when `companyId` is. */
  readonly companyName: string | null;
  readonly role: PersonRole;
  /**
   * I3: may they use the Founders Circle. True for staff and coaches, and for a founder on the
   * pilot list. The row rules make the same check, so this is for pages and messages, not the
   * access control itself.
   */
  readonly hasNetworkAccess: boolean;
}

/** What every service needs, whoever is asking. Jobs and the no-login email actions get this. */
export interface AppContext {
  /** The database. Open work on it with `asPerson` or `asService` (`./database.ts`). */
  readonly db: Database;
  /** Every business date comes from here, never from `new Date()` or SQL `now()`. */
  readonly clock: Clock;
  /** Ids, counts and codes only (privacy rule 6). */
  readonly logger: Logger;
  /** Validated once at start-up. */
  readonly config: AppConfig;
  /** The outside seams, as ports: `session`, `email`, `ai`. */
  readonly connections: Connections;
  /** H2: signs and checks the no-login links of the weekly email. */
  readonly linkSigner: TokenSigner;
}

/** The context of a signed-in request: everything in `AppContext`, and who is asking. */
export interface PersonContext extends AppContext {
  readonly person: CurrentPerson;
}
