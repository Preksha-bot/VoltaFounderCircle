/**
 * A complete `AppContext` for one test file, with nothing real behind it.
 *
 * `createTestContext()` gives a service everything the app would, on a fresh in-memory database:
 * - a fixed clock the test moves by hand (`ctx.clock.advance(days)`);
 * - a session the test signs people in and out of (`ctx.connections.session.signIn(id)`);
 * - an email sender that records instead of sending (`ctx.connections.email.sent`);
 * - an AI provider the test scripts (`ctx.connections.ai.queueAnswer(...)`, `failNext()`,
 *   `hangNext()`);
 * - fixed test secrets and a silent logger.
 *
 * No test built on it can reach a real service or the network (phase2-code-standards, section
 * 9). Each call builds its own database, so test files never share state. Close it when the
 * file is done: `afterAll(() => ctx.db.close())`.
 *
 * `personContext(ctx, personId)` then gives the `PersonContext` of a made-up person, loaded the
 * same way a request loads it. People, topics and blockers come from `./factories.ts`.
 */

import { loadCurrentPerson } from '@/app-context/current-person';
import type { AppContext, CurrentPerson } from '@/app-context/types';
import { findRecipientInStandinOs } from '@/connections/email/standin-outbox';
import type {
  EmailConnection,
  EmailMessage,
  SessionConnection,
  TidyProvider,
  TidyProviderRequest,
} from '@/connections/types';
import type { Database } from '@/db/types';
import { MS_PER_DAY, type Clock } from '@/lib/clock';
import { loadConfig, type AppConfig, type DevelopmentSecrets } from '@/lib/config';
import { silentLogger } from '@/lib/logger';
import { createTokenSigner } from '@/lib/signed-token';

import { createTestDatabase } from './database';

/** The instant a test context's clock starts at. A Friday in ISO week 2026-W47. */
export const TEST_NOW = '2026-11-20T15:00:00.000Z';

function testSecret(byte: number): string {
  return Buffer.alloc(32, byte).toString('base64');
}

/** Fixed, made-up secrets. The same in every test, so a stored value can be compared. */
export const TEST_SECRETS: DevelopmentSecrets = {
  LINK_SIGNING_SECRET: testSecret(2),
  SESSION_SECRET: testSecret(3),
  JOB_SECRET: testSecret(4),
};

/** A clock that stands still until the test moves it. */
export interface TestClock extends Clock {
  /** Moves the clock forward by a number of days (a fraction is allowed; negative goes back). */
  advance(days: number): void;
  /** Sets the clock to an exact instant. */
  set(instant: Date | string): void;
}

/** A session the test controls: who is signed in, if anyone. */
export interface TestSession extends SessionConnection {
  /** Signs a person in for every call that follows. */
  signIn(personId: string): void;
  /** Signs out: the next call is made by nobody. */
  signOut(): void;
}

/** An email sender that keeps what it was handed instead of sending it. */
export interface RecordingEmail extends EmailConnection {
  /** Every message handed over so far, oldest first. Failed hand-overs are not in it. */
  readonly sent: readonly EmailMessage[];
  /** Makes the next `send` report `failed` with this reason, once. */
  failNext(reason?: string): void;
  /** Forgets everything recorded so far. */
  clear(): void;
}

/** An AI provider that answers what the test told it to. */
export interface ScriptedTidyProvider extends TidyProvider {
  /** Every request received so far, oldest first. Check what was (and was not) sent. */
  readonly requests: readonly TidyProviderRequest[];
  /** The next unanswered request resolves to this value, as a provider's raw JSON would. */
  queueAnswer(answer: unknown): void;
  /** The next unanswered request rejects, as when the provider is down. */
  failNext(error?: Error): void;
  /** The next unanswered request never answers; it rejects only when its signal aborts. */
  hangNext(): void;
}

/** The connections of a test context, typed as the test doubles they are. */
export interface TestConnections {
  readonly session: TestSession;
  readonly email: RecordingEmail;
  readonly ai: ScriptedTidyProvider;
}

/** An `AppContext` whose clock and connections the test controls. */
export interface TestContext extends AppContext {
  readonly clock: TestClock;
  readonly connections: TestConnections;
}

/** What a test may choose when it builds its context. */
export interface TestContextOptions {
  /** The instant the clock starts at. Default `TEST_NOW`. */
  readonly now?: Date | string;
  /** I3: the off switch. Default true (the network is on). */
  readonly isNetworkEnabled?: boolean;
  /** Any other setting to change, for example `{ aiTimeoutMs: 50 }`. */
  readonly config?: Partial<AppConfig>;
  /** A database to use instead of a fresh one. The caller still closes it. */
  readonly db?: Database;
}

function createTestClock(start: Date | string): TestClock {
  let current = new Date(start).getTime();
  return {
    now: () => new Date(current),
    advance(days) {
      current += days * MS_PER_DAY;
    },
    set(instant) {
      current = new Date(instant).getTime();
    },
  };
}

function createTestSession(): TestSession {
  let signedInPersonId: string | null = null;
  return {
    getSignedInPersonId: () => Promise.resolve(signedInPersonId),
    signIn(personId) {
      signedInPersonId = personId;
    },
    signOut() {
      signedInPersonId = null;
    },
  };
}

function createRecordingEmail(db: Database): RecordingEmail {
  const sent: EmailMessage[] = [];
  let nextFailure: string | null = null;
  return {
    sent,
    findRecipient: (personId) => findRecipientInStandinOs(db, personId),
    send(message) {
      if (nextFailure !== null) {
        const reason = nextFailure;
        nextFailure = null;
        return Promise.resolve({ status: 'failed', reason });
      }
      sent.push(message);
      return Promise.resolve({ status: 'sent' });
    },
    failNext(reason = 'test_failure') {
      nextFailure = reason;
    },
    clear() {
      sent.length = 0;
      nextFailure = null;
    },
  };
}

type ScriptedStep =
  | { readonly kind: 'answer'; readonly answer: unknown }
  | { readonly kind: 'fail'; readonly error: Error }
  | { readonly kind: 'hang' };

/** Never resolves. Rejects when the request is abandoned, as a real provider call would. */
function hangUntilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    const abandon = (): void => reject(new Error('The scripted provider was abandoned.'));
    if (signal.aborted) abandon();
    else signal.addEventListener('abort', abandon, { once: true });
  });
}

function createScriptedTidyProvider(): ScriptedTidyProvider {
  const requests: TidyProviderRequest[] = [];
  const script: ScriptedStep[] = [];
  return {
    name: 'test-scripted',
    requests,
    complete(request) {
      requests.push(request);
      const step = script.shift();
      // Nothing queued behaves as "the AI is unavailable" (C8), the safest default for a test
      // that is not about the AI step.
      if (step === undefined) return Promise.reject(new Error('No scripted answer was queued.'));
      if (step.kind === 'answer') return Promise.resolve(step.answer);
      if (step.kind === 'fail') return Promise.reject(step.error);
      return hangUntilAborted(request.signal);
    },
    queueAnswer(answer) {
      script.push({ kind: 'answer', answer });
    },
    failNext(error = new Error('The scripted provider failed.')) {
      script.push({ kind: 'fail', error });
    },
    hangNext() {
      script.push({ kind: 'hang' });
    },
  };
}

/**
 * Builds a test context: a fresh in-memory database with every SQL file applied, a fixed clock,
 * and controllable stand-ins for the session, the email sender and the AI provider.
 */
export async function createTestContext(options: TestContextOptions = {}): Promise<TestContext> {
  const db = options.db ?? (await createTestDatabase());
  const config: AppConfig = {
    // The local stand-in's setting: a test never reaches a real AI service (standards, section
    // 9), and its AI seam is the scripted provider below whatever the setting.
    ...loadConfig({ AI_SERVICE: 'standin' }, TEST_SECRETS),
    isNetworkEnabled: options.isNetworkEnabled ?? true,
    ...options.config,
  };
  return {
    db,
    clock: createTestClock(options.now ?? TEST_NOW),
    logger: silentLogger,
    config,
    connections: {
      session: createTestSession(),
      email: createRecordingEmail(db),
      ai: createScriptedTidyProvider(),
    },
    linkSigner: createTokenSigner(config.secrets.linkSigningSecret),
  };
}

/**
 * Returns the context of a signed-in person: `ctx` plus the `CurrentPerson` read from the
 * database as that person, exactly as a request reads it.
 *
 * It does not change who the test's session says is signed in: use
 * `ctx.connections.session.signIn(personId)` for a test that goes through `action()` or a page
 * guard.
 *
 * @throws Error when the made-up OS knows no such person.
 */
export async function personContext<Context extends AppContext>(
  ctx: Context,
  personId: string,
): Promise<Context & { readonly person: CurrentPerson }> {
  const person = await loadCurrentPerson(ctx, personId);
  if (person === null) throw new Error(`No made-up person has the id ${personId}.`);
  return { ...ctx, person };
}

/** The start of the `digest` Next.js puts on the signal that `redirect()` throws. */
const REDIRECT_DIGEST_PREFIX = 'NEXT_REDIRECT;';

/**
 * Awaits work that is expected to end in Next.js's `redirect()` (a page guard for a signed-out
 * person, an action that moves on after a save) and returns where it redirects to.
 *
 * Fails the test when the work does not redirect.
 */
export async function redirectTargetOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    const digest =
      typeof error === 'object' && error !== null && 'digest' in error ? error.digest : undefined;
    if (typeof digest === 'string' && digest.startsWith(REDIRECT_DIGEST_PREFIX)) {
      // The digest is "NEXT_REDIRECT;<kind>;<address>;<status>;".
      return digest.split(';').slice(2, -2).join(';');
    }
    throw error;
  }
  throw new Error('Expected a redirect, but the work finished without one.');
}
