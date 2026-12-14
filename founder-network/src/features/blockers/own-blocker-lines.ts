/**
 * The small lines on a founder's own open blocker: where it stands, when it was shared, and
 * whether its answers are folded (spec 01 P-2, b.1; spec 03 B4, R44; ASSUMPTIONS E9, E11).
 *
 * Kept apart from the components so the network page, the dashboard card and the blocker's own
 * page say the same thing, and so it can be tested by itself.
 *
 * Pure: it imports only the wording and types, and is given `now` (from `ctx.clock.now()`).
 */

import { timeAgo } from '@/lib/format';

import { askedLine, helpReceivedLine, ownBlockersCopy, pagesCopy } from './copy';
import type { BlockerStanding, SharingChoice } from './types';

/**
 * "Where it stands" in words (E11; spec 03 B4): the waiting line until an ask goes out, then
 * "Asked N founders…", then how many replies and call offers came in. An Only Volta blocker is
 * shared with no founder, so it says that nobody is asked (E9).
 */
export function standingLine(standing: BlockerStanding): string {
  switch (standing.kind) {
    case 'only_volta':
      return pagesCopy.onlyVoltaStanding;
    case 'waiting':
      return ownBlockersCopy.waiting;
    case 'asked':
      return askedLine(standing.askedCount);
    case 'has_help':
      return helpReceivedLine(standing.replyCount, standing.callOfferCount);
  }
}

/**
 * "Shared today", "Shared 2 days ago" (spec 01 b.1). The blocker is the founder's own company's,
 * so the days are counted on the calendar in Atlantic time, like every other date they see.
 *
 * Not in the drafts: an Only Volta blocker reads "Added …", because it was not shared with
 * founders.
 */
export function postedAgoLine(
  blocker: { readonly sharingChoice: SharingChoice; readonly postedAt: Date },
  now: Date,
): string {
  const ago = timeAgo(blocker.postedAt, now);
  return blocker.sharingChoice === 'volta_only'
    ? pagesCopy.addedAgo(ago)
    : ownBlockersCopy.sharedAgo(ago);
}

/** The fewest cards at which the top of the network page counts as tall (spec 03 R44). */
const TALL_FROM_CARD_COUNT = 3;

/**
 * Spec 03 R44: with three or four cards the answers fold to one line on all but the newest card.
 *
 * @param cardIndex the card's place in the list, newest first: 0 is the newest.
 */
export function isAnswersFolded(cardIndex: number, cardCount: number): boolean {
  return cardCount >= TALL_FROM_CARD_COUNT && cardIndex > 0;
}
