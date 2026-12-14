/**
 * Gathers everything one run of the weekly job knows, each fact from the feature that owns it
 * (F8; spec 01 E-2; spec 07 A3.6, A3.7; CONTRACTS, section 3 and positions 11 to 13).
 *
 * This file holds no SQL of its own and reads no table of another feature. The two privacy
 * rules of the email are kept by WHICH function each headline is asked from:
 * - a founder's own blocker (parts 1 and 4): `blockers.listOwnBlockerHeadlinesForJob` and
 *   `blockers.listBlockersAwaitingStatusForJob`, which name the one founder it may go to (G15);
 * - someone else's blocker (parts 2 and 3): `board.findSharedBlockersForJob`, which reads the
 *   shared row only, so a blocker shared without a name has no name to send (privacy rule 2).
 * Nothing here asks for a reply's words or a call offer's details (privacy rule 4).
 */

import 'server-only';

import { asService } from '@/app-context/database';
import type { AppContext } from '@/app-context/types';
import { readFounderNames } from '@/connections/os/os-data';
import {
  listBlockersAwaitingStatusForJob,
  listOwnBlockerHeadlinesForJob,
} from '@/features/blockers';
import { findSharedBlockersForJob } from '@/features/board';
import { collectHelpDigestFacts } from '@/features/help';
import { listAsksForDigest } from '@/features/matching';
import { listAllTopicsForJob } from '@/features/topics';
import { addDays } from '@/lib/clock';
import { firstName } from '@/lib/format';

import type { DigestFacts } from './content';

/**
 * CONTRACTS, position 12 (not in the drafts): parts 1 and 3 never hold anything older than this
 * many days, however long ago a founder's last weekly email went.
 */
export const DIGEST_LOOK_BACK_DAYS = 35;

/** When and for which week the facts are gathered. */
export interface DigestFactsInput {
  /** The ISO week (UTC) of the run (E3). */
  readonly week: string;
  /** `ctx.clock.now()` of the run. */
  readonly now: Date;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function byKey<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item> {
  return new Map(items.map((item) => [keyOf(item), item]));
}

/**
 * Reads the facts of one run: the asks due this week, the help received and given, the blockers
 * waiting for a status, and the headlines, topic labels and first names the email's lines need.
 *
 * Spec 07 A4.5: "the asks due this week" are matching's to name. They are this week's and any
 * ask of an earlier week whose email was never handed over, so a founder on record as asked is
 * told by the next email that does reach them.
 *
 * Runs as the service, through the other features' job functions. Each is one statement for all
 * founders, so the number of reads does not grow with the number of founders.
 */
export async function gatherDigestFacts(
  ctx: AppContext,
  input: DigestFactsInput,
): Promise<DigestFacts> {
  const asks = await listAsksForDigest(ctx, { week: input.week });
  const help = await collectHelpDigestFacts(ctx, {
    since: addDays(input.now, -DIGEST_LOOK_BACK_DAYS),
  });
  const awaitingStatus = await listBlockersAwaitingStatusForJob(ctx);

  const ownHeadlines = await listOwnBlockerHeadlinesForJob(ctx, {
    blockerIds: unique([
      ...help.received.map((received) => received.blockerId),
      ...help.didYouTalkDue.map((due) => due.blockerId),
    ]),
  });
  const sharedBlockers = await findSharedBlockersForJob(ctx, {
    blockerIds: unique([
      ...asks.map((ask) => ask.blockerId),
      ...help.thanks.map((thanks) => thanks.blockerId),
      ...help.askersRevealed.map((revealed) => revealed.blockerId),
    ]),
  });
  const topics = await listAllTopicsForJob(ctx);
  const helpers = await asService(ctx, (sql) =>
    readFounderNames(sql, unique(help.didYouTalkDue.map((due) => due.helperId))),
  );

  return {
    asks,
    help,
    awaitingStatus,
    ownHeadlines: byKey(ownHeadlines, (own) => own.blockerId),
    sharedBlockers: byKey(sharedBlockers, (card) => card.blockerId),
    topics: byKey(topics, (topic) => topic.id),
    helperFirstNames: new Map(
      helpers.map((helper) => [helper.personId, firstName(helper.fullName)]),
    ),
  };
}
