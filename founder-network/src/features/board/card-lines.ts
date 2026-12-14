/**
 * The small lines under a board card's headline (spec 03 R24, B2).
 *
 * Kept apart from the component so the one place that decides whether a name is written can be
 * tested by itself (privacy rule 2).
 *
 * Pure: it imports only the wording and types, and is given `now` (from `ctx.clock.now()`).
 */

import { boardCopy } from './copy';
import { sharedDayAgo } from './shared-day';
import type { BlockerAuthor, SharedBlockerCard } from './types';

/**
 * Says who posted a shared blocker, as another founder may see it (privacy rule 2). Since 30 Nov
 * it is a line of its own under the card's topic (spec 03 B2 had "[topic] · [founder]").
 *
 * A name and company are written only for an author of kind `named`, which exists only for a
 * blocker shared "with my name and company" (spec 01 S-1). For every other card the line is the
 * fixed without-name wording, "a founder (name not shared)" (spec 03 B2).
 */
export function founderLine(author: BlockerAuthor): string {
  if (author.kind === 'named') return boardCopy.namedFounder(author.fullName, author.companyName);
  return boardCopy.unnamedFounder;
}

/**
 * Builds the card's age line: "Shared today", "Shared 2 days ago" (spec 03 B2; spec 01 b.1).
 *
 * The age is counted between two days on the Atlantic calendar, the day the card was shared and
 * the day `now` falls on there (`./shared-day.ts`), because a day is all another founder may know
 * of when a blocker was shared (G16).
 *
 * Not in the drafts: whether every card carries this line. The mock-up shows it and the written
 * card list (spec 03 R24) leaves it out; neither wins (spec 03 O7). Every card shows it, since
 * the board is ordered by this day.
 */
export function sharedAgoLine(card: Pick<SharedBlockerCard, 'sharedOn'>, now: Date): string {
  return boardCopy.sharedAgo(sharedDayAgo(card.sharedOn, now));
}
