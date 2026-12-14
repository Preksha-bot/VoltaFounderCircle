/**
 * "Where it stands": the line under a founder's own open blocker, and who can be named as having
 * helped on it (spec 01 P-2; spec 03 B4; ASSUMPTIONS E9, E11, F11, G15).
 *
 * Pure. It works from facts only: the blocker's sharing choice, its count of asks, and who
 * replied or offered a call. It never sees a reply's words.
 */

import type { BlockerHelpSummary, FounderIdentity } from '@/features/help';

import type { BlockerStanding, SharingChoice } from './types';

/** What `standingOf` needs to know about an open blocker. */
export interface StandingFacts {
  readonly sharingChoice: SharingChoice;
  /** How many founders were asked: all the asker ever sees of the asks (spec 03 R15, R17). */
  readonly asksSentCount: number;
}

/**
 * Works out where an open blocker stands (E11).
 *
 * - An Only Volta blocker is shared with no founder, so nobody is asked (E9): `only_volta`.
 * - Once a founder has replied or offered a call: `has_help`, with the two counts.
 * - Otherwise `asked` once an ask has gone out, and `waiting` until then.
 *
 * @param help what the help feature reports for this blocker, or undefined when it reports
 *   nothing.
 */
export function standingOf(
  blocker: StandingFacts,
  help: BlockerHelpSummary | undefined,
): BlockerStanding {
  if (blocker.sharingChoice === 'volta_only') return { kind: 'only_volta' };

  const replyCount = help?.replies.length ?? 0;
  const callOfferCount = help?.callOffers.length ?? 0;
  if (replyCount + callOfferCount > 0) return { kind: 'has_help', replyCount, callOfferCount };

  if (blocker.asksSentCount > 0) return { kind: 'asked', askedCount: blocker.asksSentCount };
  return { kind: 'waiting' };
}

/**
 * F11: the "Who helped?" choices of one blocker: every founder who replied or offered a call on
 * it, each once, in the order the help feature gave them (replies first).
 */
export function helpersOf(help: BlockerHelpSummary | undefined): FounderIdentity[] {
  if (help === undefined) return [];
  const helpersById = new Map<string, FounderIdentity>();
  for (const fact of [...help.replies, ...help.callOffers]) {
    if (!helpersById.has(fact.helper.personId)) helpersById.set(fact.helper.personId, fact.helper);
  }
  return [...helpersById.values()];
}
