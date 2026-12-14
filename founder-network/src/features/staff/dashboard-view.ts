/**
 * Puts the dashboard together from what the database holds (F14; spec 01 L-1, L-5; ASSUMPTIONS
 * I1, I2).
 *
 * Pure: plain facts and names in, the `StaffDashboardView` out, with no database and no clock.
 * The repository reads the facts, the service reads the names through the connection views, and
 * this file holds the rules: how long a blocker has been open, what counts as open too long, and
 * every number at the top of the page. The same code builds the one row a blocker's own page
 * shows (`buildStaffBlockerRows`), so the two pages cannot disagree about a blocker.
 *
 * Privacy rule 4 (spec 01 L-5; Laura 20 Nov, L2): reply and call-offer words are readable by the
 * two founders and Volta staff only. The dashboard, which coaches open too, never has them: no
 * fact here can hold a reply's words or a call offer's details. The blocker's own page, for the
 * staff role, does show them, and gets them from the help feature, not from these facts. Nothing
 * here holds a founder's original text or the wording of a blocker either.
 */

import type {
  BlockerOutcome,
  BlockerStatus,
  ClosedBy,
  FinalStatus,
  SharingChoice,
} from '@/features/blockers';
import type { TopicRef } from '@/features/board';
import type { DidTalkAnswer, FounderIdentity } from '@/features/help';
import { BLOCKER_FLAG_AFTER_DAYS } from '@/lib/limits';

import { countByCategory, isInCategory, isSharedWithFounders } from './blocker-categories';
import { wholeDaysBetween } from './days';
import type {
  StaffAddedTopic,
  StaffBlockerRow,
  StaffDashboardView,
  StaffHelpFact,
  StaffTotals,
} from './types';

/** One blocker as the database holds it: the facts, the headline, and no other text. */
export interface BlockerFact {
  readonly blockerId: string;
  readonly companyId: string;
  /** The founder who posted it. */
  readonly founderId: string;
  readonly topic: TopicRef;
  readonly headline: string;
  readonly sharingChoice: SharingChoice;
  readonly status: BlockerStatus;
  readonly postedAt: Date;
  readonly closedAt: Date | null;
  readonly asksSentCount: number;
}

/** How one blocker ended, as the database holds it. */
export interface OutcomeFact {
  readonly blockerId: string;
  readonly finalStatus: FinalStatus;
  readonly closedAt: Date;
  /** The founder the asker named as having helped, or null. */
  readonly helpedByPersonId: string | null;
  readonly whatHelped: string | null;
  readonly isWhatHelpedShared: boolean;
  /** I5: who gave the final status, a founder of the company or Volta staff. */
  readonly closedBy: ClosedBy;
}

/** The fact of one reply: who, when, and the asker's taps. */
export interface ReplyFact {
  readonly blockerId: string;
  readonly helperId: string;
  readonly sentAt: Date;
  readonly helpedAt: Date | null;
  readonly talkMoreAt: Date | null;
}

/** The fact of one call offer: who, when, the booking tap and the "Did you talk?" answer. */
export interface CallOfferFact {
  readonly blockerId: string;
  readonly helperId: string;
  readonly sentAt: Date;
  readonly bookingTappedAt: Date | null;
  readonly didTalkAnswer: DidTalkAnswer | null;
}

/**
 * What happened to a set of blockers: the blockers, how they ended, and the fact of every reply
 * and call offer on them. The dashboard reads it for the whole programme, a blocker's own page
 * for one blocker.
 */
export interface BlockerHistory {
  /** In the order the page lists them: open ones first, then newest first. */
  readonly blockers: readonly BlockerFact[];
  readonly outcomes: readonly OutcomeFact[];
  readonly replies: readonly ReplyFact[];
  readonly callOffers: readonly CallOfferFact[];
}

/** Everything the dashboard's queries return. */
export interface DashboardFacts extends BlockerHistory {
  /** How many "What helped?" lines founders can search. */
  readonly sharedAnswerCount: number;
  /** Oldest first: the day each was added, then the order it was added in (the query's order). */
  readonly addedTopics: readonly StaffAddedTopic[];
}

/** What the dashboard is built from when there is nothing to show. */
export const NO_DASHBOARD_FACTS: DashboardFacts = {
  blockers: [],
  outcomes: [],
  replies: [],
  callOffers: [],
  sharedAnswerCount: 0,
  addedTopics: [],
};

/** A founder by name, with the id of their company. */
export interface NamedFounder {
  readonly personId: string;
  readonly companyId: string;
  readonly fullName: string;
}

/** The names the dashboard needs, read through the connection views. */
export interface DashboardNames {
  readonly founders: readonly NamedFounder[];
  readonly companies: readonly { readonly companyId: string; readonly name: string }[];
  /** What to write for a founder or a company the Founder OS no longer knows. */
  readonly unknownFounder: string;
  readonly unknownCompany: string;
}

/** Lists every person the rows name: askers, helpers, and whoever was named as helping. */
export function personIdsToName(facts: BlockerHistory): string[] {
  const ids = new Set<string>();
  for (const blocker of facts.blockers) ids.add(blocker.founderId);
  for (const reply of facts.replies) ids.add(reply.helperId);
  for (const offer of facts.callOffers) ids.add(offer.helperId);
  for (const outcome of facts.outcomes) {
    if (outcome.helpedByPersonId !== null) ids.add(outcome.helpedByPersonId);
  }
  return [...ids];
}

/**
 * Lists every company the rows name: the company of each blocker, and the company the OS has
 * each named founder in (a helper's company is not on the blocker).
 */
export function companyIdsToName(
  facts: BlockerHistory,
  founders: readonly NamedFounder[],
): string[] {
  const ids = new Set<string>();
  for (const blocker of facts.blockers) ids.add(blocker.companyId);
  for (const founder of founders) ids.add(founder.companyId);
  return [...ids];
}

/** Looks people and companies up by id, with one fallback for each. */
export interface NameBook {
  /** The founder with the name of the company the OS has them in. */
  identityOf(personId: string): FounderIdentity;
  /** The asker of a blocker: the founder, with the company the BLOCKER belongs to. */
  askerOf(blocker: Pick<BlockerFact, 'founderId' | 'companyId'>): FounderIdentity;
  nameOf(personId: string): string;
}

/** Builds the look-up of people and companies by id from the names the connection views gave. */
export function createNameBook(names: DashboardNames): NameBook {
  const founders = new Map(names.founders.map((founder) => [founder.personId, founder]));
  const companies = new Map(names.companies.map((company) => [company.companyId, company.name]));
  const nameOf = (personId: string): string =>
    founders.get(personId)?.fullName ?? names.unknownFounder;
  const companyNameOf = (companyId: string | undefined): string =>
    (companyId === undefined ? undefined : companies.get(companyId)) ?? names.unknownCompany;
  return {
    nameOf,
    identityOf: (personId) => ({
      personId,
      fullName: nameOf(personId),
      companyName: companyNameOf(founders.get(personId)?.companyId),
    }),
    askerOf: (blocker) => ({
      personId: blocker.founderId,
      fullName: nameOf(blocker.founderId),
      companyName: companyNameOf(blocker.companyId),
    }),
  };
}

function groupByBlocker<Fact extends { readonly blockerId: string }>(
  facts: readonly Fact[],
): Map<string, Fact[]> {
  const groups = new Map<string, Fact[]>();
  for (const fact of facts) {
    const group = groups.get(fact.blockerId);
    if (group === undefined) groups.set(fact.blockerId, [fact]);
    else group.push(fact);
  }
  return groups;
}

/** Every reply and call offer on one blocker, oldest first (a reply first when two tie). */
function helpOnBlocker(
  replies: readonly ReplyFact[],
  callOffers: readonly CallOfferFact[],
  book: NameBook,
): StaffHelpFact[] {
  const help: StaffHelpFact[] = [
    ...replies.map((reply): StaffHelpFact => ({
      kind: 'reply',
      helper: book.identityOf(reply.helperId),
      sentAt: reply.sentAt,
      helpedAt: reply.helpedAt,
      talkMoreAt: reply.talkMoreAt,
    })),
    ...callOffers.map((offer): StaffHelpFact => ({
      kind: 'call_offer',
      helper: book.identityOf(offer.helperId),
      sentAt: offer.sentAt,
      bookingTappedAt: offer.bookingTappedAt,
      didTalkAnswer: offer.didTalkAnswer,
    })),
  ];
  // Array.prototype.sort is stable, so replies stay ahead of call offers sent at the same instant.
  return help.sort((first, second) => first.sentAt.getTime() - second.sentAt.getTime());
}

function toBlockerOutcome(outcome: OutcomeFact, book: NameBook): BlockerOutcome {
  return {
    finalStatus: outcome.finalStatus,
    closedAt: outcome.closedAt,
    helpedByName: outcome.helpedByPersonId === null ? null : book.nameOf(outcome.helpedByPersonId),
    whatHelped: outcome.whatHelped,
    isWhatHelpedShared: outcome.isWhatHelpedShared,
    closedBy: outcome.closedBy,
  };
}

/**
 * The numbers at the top of the page, counted from the rows below them. Each number of blockers
 * is its category's count (`./blocker-categories.ts`; I6), so the "Show" list above the table,
 * which counts by the same rule, always shows the same number.
 */
function countTotals(rows: readonly StaffBlockerRow[], facts: DashboardFacts): StaffTotals {
  const byCategory = countByCategory(rows);
  return {
    openBlockers: byCategory.open,
    openSharedBlockers: rows.filter((row) => isInCategory(row, 'open') && isSharedWithFounders(row))
      .length,
    openTooLong: byCategory.open_too_long,
    openWithoutHelp: byCategory.open_without_help,
    closedBlockers: byCategory.closed,
    closedWithFoundersHelp: byCategory.solved_with_help,
    repliesSent: facts.replies.length,
    callOffersSent: facts.callOffers.length,
    sharedAnswers: facts.sharedAnswerCount,
  };
}

/**
 * Builds one row per blocker: the facts Volta reads of it (spec 01 L-1). The dashboard shows
 * every row; a blocker's own page shows its one row (`getStaffBlocker`).
 *
 * Rules:
 * - "Days open" is whole days from the post to the close, or to `now` while the blocker is open.
 * - I2: a blocker is open too long once it has been open 30 days (`BLOCKER_FLAG_AFTER_DAYS`).
 * - "Who helped" is every founder with a reply or a call offer on the blocker, oldest first;
 *   `firstHelpAt` is the first of them ("how long it took").
 * - The rows keep the order the facts came in.
 *
 * @param now the time the facts were read: `ctx.clock.now()`.
 */
export function buildStaffBlockerRows(
  history: BlockerHistory,
  names: DashboardNames,
  now: Date,
): StaffBlockerRow[] {
  const book = createNameBook(names);
  const outcomes = new Map(history.outcomes.map((outcome) => [outcome.blockerId, outcome]));
  const replies = groupByBlocker(history.replies);
  const callOffers = groupByBlocker(history.callOffers);

  return history.blockers.map((blocker): StaffBlockerRow => {
    const help = helpOnBlocker(
      replies.get(blocker.blockerId) ?? [],
      callOffers.get(blocker.blockerId) ?? [],
      book,
    );
    const outcome = outcomes.get(blocker.blockerId);
    const daysOpen = wholeDaysBetween(blocker.postedAt, blocker.closedAt ?? now);
    return {
      blockerId: blocker.blockerId,
      asker: book.askerOf(blocker),
      topic: blocker.topic,
      headline: blocker.headline,
      sharingChoice: blocker.sharingChoice,
      status: blocker.status,
      postedAt: blocker.postedAt,
      closedAt: blocker.closedAt,
      daysOpen,
      isOpenTooLong: blocker.status === 'open' && daysOpen >= BLOCKER_FLAG_AFTER_DAYS,
      asksSentCount: blocker.asksSentCount,
      help,
      firstHelpAt: help[0]?.sentAt ?? null,
      outcome: outcome === undefined ? null : toBlockerOutcome(outcome, book),
    };
  });
}

/**
 * Builds everything the dashboard shows (I1; spec 01 L-1): the rows of `buildStaffBlockerRows`,
 * the numbers counted from them, and the added topics.
 *
 * @param now the time the facts were read: `ctx.clock.now()`.
 */
export function buildStaffDashboardView(
  facts: DashboardFacts,
  names: DashboardNames,
  now: Date,
): StaffDashboardView {
  const blockers = buildStaffBlockerRows(facts, names, now);
  return {
    asOf: now,
    totals: countTotals(blockers, facts),
    blockers,
    addedTopics: facts.addedTopics,
  };
}
