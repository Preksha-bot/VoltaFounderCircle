/**
 * Stand-ins for the features the digest calls, for the digest's own database tests
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3).
 *
 * The digest gathers every fact through another feature's job function and writes one table of
 * its own. Those features are built by other people at the same time, so here each is replaced
 * by a plain function over `fakeNetwork`: a test puts facts of the contract's types in, runs the
 * digest on a real in-memory database, and reads back what was asked of the other features.
 *
 * How a test file uses it (the factory imports this file lazily, so nothing is hoisted wrongly):
 *
 * ```ts
 * vi.mock('@/features/matching', async () => (await import('./digest-fixtures')).matchingModule());
 * ```
 *
 * Nothing here is a copy of another feature's rule. A stand-in answers with what the test gave
 * it; the two that change something (`stopDigest`, the two link answers) change `fakeNetwork`
 * the way their contract says, so a Confirm can be followed by a second look at the page.
 */

import { randomUUID } from 'node:crypto';

import type { AppContext } from '@/app-context/types';
import type { BlockerAwaitingStatus, OwnBlockerHeadline } from '@/features/blockers';
import type { SharedBlockerCard } from '@/features/board';
import type {
  DidTalkAnswer,
  DidYouTalkLinkState,
  HelpDigestFacts,
  HelpReceivedFact,
} from '@/features/help';
import type {
  AskAnswer,
  AskAnswerOutcome,
  AskForDigest,
  AskLinkState,
  AsksRecorded,
} from '@/features/matching';
import type { DigestPreferences, DigestSwitches, StopDigestOutcome } from '@/features/settings';
import { MS_PER_DAY } from '@/lib/clock';
import type { AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { TEST_TOPICS } from '../../support/factories';

/** Every part of the weekly email on: what a founder with no settings row has. */
export const ALL_SWITCHES_ON: DigestSwitches = {
  isDigestOn: true,
  isRepliesPartOn: true,
  isAsksPartOn: true,
  isThanksPartOn: true,
  isStatusPartOn: true,
};

/** The topic the fixtures' shared blockers sit under. */
export const FIXTURE_TOPIC = {
  id: TEST_TOPICS.b2bEnterprise.id,
  broadName: TEST_TOPICS.b2bEnterprise.broadName,
  specificName: TEST_TOPICS.b2bEnterprise.specificName,
};

/** An ask as the "Not this time" link knows it: the state, and whose it is. */
interface FakeAsk extends AskLinkState {
  readonly helperId: string;
}

/** A call offer as the "Did you and … talk?" link knows it: the state, and whose question it is. */
interface FakeDidYouTalk extends DidYouTalkLinkState {
  readonly askerId: string;
}

/** What the stand-ins answer with, and what they were asked. One per test file, reset per test. */
export interface FakeNetwork {
  // What the other features would report -------------------------------------------------------
  asksRecorded: AsksRecorded;
  asks: AskForDigest[];
  help: {
    received: HelpReceivedFact[];
    thanks: HelpDigestFacts['thanks'][number][];
    didYouTalkDue: HelpDigestFacts['didYouTalkDue'][number][];
    askersRevealed: HelpDigestFacts['askersRevealed'][number][];
  };
  awaitingStatus: BlockerAwaitingStatus[];
  ownHeadlines: OwnBlockerHeadline[];
  sharedBlockers: SharedBlockerCard[];
  /** A person not in the map has no settings row: every part on. */
  switches: Map<string, DigestSwitches>;
  askLinks: Map<string, FakeAsk>;
  didYouTalkLinks: Map<string, FakeDidYouTalk>;
  /** When set, the matching link answer is refused with it, and nothing changes. */
  answerAskRefusal: AppError | null;
  answerDidYouTalkRefusal: AppError | null;
  /** Runs inside `listDigestPreferencesForJob`, for a test that needs something to happen then. */
  whenPreferencesAreRead: (() => Promise<void>) | null;
  /** When set, `recordDidYouTalkAsked` rejects with it. */
  recordDidYouTalkAskedFailure: Error | null;

  // What the digest asked of them ---------------------------------------------------------------
  calls: {
    recordAsksForWeek: number;
    listAsksForDigestWeeks: string[];
    collectHelpDigestFactsSince: Date[];
    ownHeadlineIdsAsked: string[][];
    sharedBlockerIdsAsked: string[][];
    preferencesAskedFor: string[][];
    recordDidYouTalkAsked: string[][];
    stopDigest: string[];
    answerAskFromLink: { askId: string; helperId: string }[];
    answerDidYouTalkFromLink: { offerId: string; askerId: string; answer: DidTalkAnswer }[];
  };
}

function emptyFakeNetwork(): FakeNetwork {
  return {
    asksRecorded: { blockersConsidered: 0, blockersAsked: 0, asksSent: 0 },
    asks: [],
    help: { received: [], thanks: [], didYouTalkDue: [], askersRevealed: [] },
    awaitingStatus: [],
    ownHeadlines: [],
    sharedBlockers: [],
    switches: new Map(),
    askLinks: new Map(),
    didYouTalkLinks: new Map(),
    answerAskRefusal: null,
    answerDidYouTalkRefusal: null,
    whenPreferencesAreRead: null,
    recordDidYouTalkAskedFailure: null,
    calls: {
      recordAsksForWeek: 0,
      listAsksForDigestWeeks: [],
      collectHelpDigestFactsSince: [],
      ownHeadlineIdsAsked: [],
      sharedBlockerIdsAsked: [],
      preferencesAskedFor: [],
      recordDidYouTalkAsked: [],
      stopDigest: [],
      answerAskFromLink: [],
      answerDidYouTalkFromLink: [],
    },
  };
}

/** The state behind every stand-in of this test file. */
export const fakeNetwork: FakeNetwork = emptyFakeNetwork();

/** Empties `fakeNetwork`: call it in `beforeEach`. */
export function resetFakeNetwork(): void {
  Object.assign(fakeNetwork, emptyFakeNetwork());
}

/** How many calls that CHANGE something the digest has made so far. Opening a page makes none. */
export function writesAskedOfOtherFeatures(): number {
  const { calls } = fakeNetwork;
  return (
    calls.stopDigest.length +
    calls.answerAskFromLink.length +
    calls.answerDidYouTalkFromLink.length +
    calls.recordDidYouTalkAsked.length
  );
}

// ---------------------------------------------------------------------------------------------
// The stand-in modules
// ---------------------------------------------------------------------------------------------

/** Monday 16 November 2026, 00:00 UTC: the start of ISO week 2026-W47, the tests' own week. */
const START_OF_TEST_WEEK = Date.UTC(2026, 10, 16);
const TEST_WEEK_NUMBER = 47;
const DAYS_PER_WEEK = 7;

/**
 * Names the week of an instant for the stand-in of `matching.isoWeekOf`. It is right for the six
 * weeks the tests move through (2026-W47 to 2026-W52) and is not the real rule.
 */
export function fakeWeekOf(instant: Date): string {
  const weeksOn = Math.floor(
    (instant.getTime() - START_OF_TEST_WEEK) / (DAYS_PER_WEEK * MS_PER_DAY),
  );
  return `2026-W${TEST_WEEK_NUMBER + weeksOn}`;
}

/** Stands in for `@/features/matching`. */
export function matchingModule(): Record<string, unknown> {
  return {
    isoWeekOf: fakeWeekOf,
    recordAsksForWeek: (): Promise<AsksRecorded> => {
      fakeNetwork.calls.recordAsksForWeek += 1;
      return Promise.resolve(fakeNetwork.asksRecorded);
    },
    listAsksForDigest: (_ctx: AppContext, input: { week: string }): Promise<AskForDigest[]> => {
      fakeNetwork.calls.listAsksForDigestWeeks.push(input.week);
      return Promise.resolve(fakeNetwork.asks);
    },
    findAskForLink: (
      _ctx: AppContext,
      input: { askId: string; helperId: string },
    ): Promise<AskLinkState | null> => {
      const ask = fakeNetwork.askLinks.get(input.askId);
      if (ask === undefined || ask.helperId !== input.helperId) return Promise.resolve(null);
      const { askId, blockerId, answer, canStillAnswer } = ask;
      return Promise.resolve({ askId, blockerId, answer, canStillAnswer });
    },
    answerAskFromLink: (
      _ctx: AppContext,
      input: { askId: string; helperId: string },
    ): Promise<Result<AskAnswerOutcome>> => {
      fakeNetwork.calls.answerAskFromLink.push(input);
      if (fakeNetwork.answerAskRefusal !== null) {
        return Promise.resolve(err(fakeNetwork.answerAskRefusal));
      }
      const ask = fakeNetwork.askLinks.get(input.askId);
      if (ask !== undefined) {
        fakeNetwork.askLinks.set(input.askId, { ...ask, answer: 'not_this_time' });
      }
      return Promise.resolve(ok({ hadAsk: true, answer: 'not_this_time' }));
    },
  };
}

/** Stands in for `@/features/help`. */
export function helpModule(): Record<string, unknown> {
  return {
    collectHelpDigestFacts: (
      _ctx: AppContext,
      input: { since: Date },
    ): Promise<HelpDigestFacts> => {
      fakeNetwork.calls.collectHelpDigestFactsSince.push(input.since);
      return Promise.resolve(fakeNetwork.help);
    },
    recordDidYouTalkAsked: (
      _ctx: AppContext,
      input: { offerIds: readonly string[] },
    ): Promise<number> => {
      fakeNetwork.calls.recordDidYouTalkAsked.push([...input.offerIds]);
      if (fakeNetwork.recordDidYouTalkAskedFailure !== null) {
        return Promise.reject(fakeNetwork.recordDidYouTalkAskedFailure);
      }
      return Promise.resolve(input.offerIds.length);
    },
    findDidYouTalkForLink: (
      _ctx: AppContext,
      input: { offerId: string; askerId: string },
    ): Promise<DidYouTalkLinkState | null> => {
      const question = fakeNetwork.didYouTalkLinks.get(input.offerId);
      if (question === undefined || question.askerId !== input.askerId) {
        return Promise.resolve(null);
      }
      const { offerId, helperFirstName, currentAnswer, canStillAnswer } = question;
      return Promise.resolve({ offerId, helperFirstName, currentAnswer, canStillAnswer });
    },
    answerDidYouTalkFromLink: (
      _ctx: AppContext,
      input: { offerId: string; askerId: string; answer: DidTalkAnswer },
    ): Promise<Result<DidTalkAnswer>> => {
      fakeNetwork.calls.answerDidYouTalkFromLink.push(input);
      if (fakeNetwork.answerDidYouTalkRefusal !== null) {
        return Promise.resolve(err(fakeNetwork.answerDidYouTalkRefusal));
      }
      const question = fakeNetwork.didYouTalkLinks.get(input.offerId);
      if (question !== undefined) {
        fakeNetwork.didYouTalkLinks.set(input.offerId, {
          ...question,
          currentAnswer: input.answer,
        });
      }
      return Promise.resolve(ok(input.answer));
    },
  };
}

/** Stands in for `@/features/blockers`. */
export function blockersModule(): Record<string, unknown> {
  return {
    listBlockersAwaitingStatusForJob: (): Promise<BlockerAwaitingStatus[]> =>
      Promise.resolve(fakeNetwork.awaitingStatus),
    listOwnBlockerHeadlinesForJob: (
      _ctx: AppContext,
      input: { blockerIds: readonly string[] },
    ): Promise<OwnBlockerHeadline[]> => {
      fakeNetwork.calls.ownHeadlineIdsAsked.push([...input.blockerIds]);
      return Promise.resolve(
        fakeNetwork.ownHeadlines.filter((own) => input.blockerIds.includes(own.blockerId)),
      );
    },
  };
}

/** Stands in for `@/features/board`. */
export function boardModule(): Record<string, unknown> {
  return {
    findSharedBlockersForJob: (
      _ctx: AppContext,
      input: { blockerIds: readonly string[] },
    ): Promise<SharedBlockerCard[]> => {
      fakeNetwork.calls.sharedBlockerIdsAsked.push([...input.blockerIds]);
      return Promise.resolve(
        fakeNetwork.sharedBlockers.filter((card) => input.blockerIds.includes(card.blockerId)),
      );
    },
  };
}

/** Stands in for `@/features/settings`. */
export function settingsModule(): Record<string, unknown> {
  return {
    listDigestPreferencesForJob: async (
      _ctx: AppContext,
      input: { personIds: readonly string[] },
    ): Promise<DigestPreferences[]> => {
      fakeNetwork.calls.preferencesAskedFor.push([...input.personIds]);
      if (fakeNetwork.whenPreferencesAreRead !== null) await fakeNetwork.whenPreferencesAreRead();
      return input.personIds.map((personId) => ({
        personId,
        switches: fakeNetwork.switches.get(personId) ?? ALL_SWITCHES_ON,
      }));
    },
    stopDigest: (
      _ctx: AppContext,
      input: { personId: string },
    ): Promise<Result<StopDigestOutcome>> => {
      fakeNetwork.calls.stopDigest.push(input.personId);
      const before = fakeNetwork.switches.get(input.personId) ?? ALL_SWITCHES_ON;
      fakeNetwork.switches.set(input.personId, { ...before, isDigestOn: false });
      return Promise.resolve(ok({ wasAlreadyOff: !before.isDigestOn }));
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Facts, each in one line
// ---------------------------------------------------------------------------------------------

/** What `addSharedBlocker` takes: who is shown as asking, and the card's wording. */
export interface SharedBlockerOptions {
  readonly blockerId?: string;
  readonly headline?: string;
  readonly wouldHelp?: string | null;
  /** Left out: shared without a name. */
  readonly namedAuthor?: { readonly fullName: string; readonly companyName: string };
}

/** Adds a blocker as ANOTHER founder may see it. Returns its id. */
export function addSharedBlocker(options: SharedBlockerOptions = {}): string {
  const blockerId = options.blockerId ?? randomUUID();
  fakeNetwork.sharedBlockers.push({
    blockerId,
    headline: options.headline ?? 'Enterprise buyer has gone quiet after a pilot',
    wouldHelp:
      options.wouldHelp === undefined
        ? 'how others got procurement moving again'
        : options.wouldHelp,
    topic: FIXTURE_TOPIC,
    author:
      options.namedAuthor === undefined
        ? { kind: 'unnamed' }
        : { kind: 'named', ...options.namedAuthor },
    sharedOn: '2026-11-17',
  });
  return blockerId;
}

/** Adds this week's ask of `helperId` about a shared blocker. Returns the ask's id. */
export function addAsk(
  helperId: string,
  blockerId: string,
  options: { readonly askedAt?: Date; readonly answer?: AskAnswer } = {},
): string {
  const askId = randomUUID();
  const answer = options.answer ?? 'none';
  if (answer === 'none') {
    fakeNetwork.asks.push({
      askId,
      blockerId,
      helperId,
      askedAt: options.askedAt ?? new Date('2026-11-20T15:00:00.000Z'),
      pickedBy: 'rule',
      reason: {
        matchKind: 'strong',
        source: 'solved',
        topicId: FIXTURE_TOPIC.id,
        happenedAt: new Date('2026-03-14T12:00:00.000Z'),
      },
    });
  }
  fakeNetwork.askLinks.set(askId, {
    askId,
    blockerId,
    helperId,
    answer,
    canStillAnswer: answer !== 'can_help',
  });
  return askId;
}

/** Adds a founder's OWN blocker, as only they may be told about it. Returns its id. */
export function addOwnBlocker(
  founderId: string,
  options: {
    readonly blockerId?: string;
    readonly headline?: string;
    readonly isOpen?: boolean;
  } = {},
): string {
  const blockerId = options.blockerId ?? randomUUID();
  fakeNetwork.ownHeadlines.push({
    blockerId,
    founderId,
    headline: options.headline ?? 'Pricing for a multi-site customer',
    isOpen: options.isOpen ?? true,
  });
  return blockerId;
}

/** Adds a reply or a call offer received on a blocker `askerId` posted. */
export function addHelpReceived(
  kind: HelpReceivedFact['kind'],
  fact: {
    readonly blockerId: string;
    readonly askerId: string;
    readonly helperId: string;
    readonly sentAt: Date;
  },
): void {
  fakeNetwork.help.received.push({ kind, id: randomUUID(), ...fact });
}

/** Adds a "Did you and … talk?" question that is due. Returns the call offer's id. */
export function addDidYouTalkDue(fact: {
  readonly blockerId: string;
  readonly askerId: string;
  readonly helperId: string;
  readonly helperFirstName: string;
  readonly bookingTappedAt: Date;
  readonly currentAnswer?: DidTalkAnswer | null;
  readonly canStillAnswer?: boolean;
}): string {
  const offerId = randomUUID();
  fakeNetwork.help.didYouTalkDue.push({
    offerId,
    blockerId: fact.blockerId,
    askerId: fact.askerId,
    helperId: fact.helperId,
    bookingTappedAt: fact.bookingTappedAt,
  });
  fakeNetwork.didYouTalkLinks.set(offerId, {
    offerId,
    askerId: fact.askerId,
    helperFirstName: fact.helperFirstName,
    currentAnswer: fact.currentAnswer ?? null,
    canStillAnswer: fact.canStillAnswer ?? true,
  });
  return offerId;
}

// ---------------------------------------------------------------------------------------------
// Reading an email that was handed over
// ---------------------------------------------------------------------------------------------

/**
 * Finds, in a plain-text body, the address written after a link's label ("Stop these emails:
 * http://…"), and returns its path.
 *
 * @throws Error when the body has no such link, so a test fails with a clear message.
 */
export function pathOfLink(textBody: string, label: string): string {
  const line = textBody.split('\n').find((candidate) => candidate.startsWith(`${label}: `));
  if (line === undefined) throw new Error(`The email has no "${label}" link.`);
  const url = new URL(line.slice(label.length + 2));
  return `${url.pathname}${url.hash}`;
}

/** The two segments of a no-login link's path, `/email/<action>/<token>`. */
export function segmentsOfEmailLink(path: string): { action: string; token: string } {
  const [, root, action, token] = path.split('/');
  if (root !== 'email' || action === undefined || token === undefined) {
    throw new Error('Not the path of a no-login link.');
  }
  return { action: decodeURIComponent(action), token: decodeURIComponent(token) };
}
