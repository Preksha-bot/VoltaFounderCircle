/**
 * What a founder sees of their own company's blockers: the top of the network page, one
 * blocker's page, the Past blockers list and the dashboard's card (F4, F11; connection C4; spec
 * 01 P-1 to P-5; spec 03 A5; ASSUMPTIONS B12 to B14, B19, E11).
 *
 * Reads only: nothing here writes. Every function reads as the person, so the database's row
 * rules decide what a founder may see of a blocker.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import { countBeenThereBlockers, listBestAnswersForTopics } from '@/features/board';
import type { SharedAnswer } from '@/features/board';
import { listMyDidYouTalkQuestions } from '@/features/help';
import type { BlockerHelpSummary } from '@/features/help';
import { err, ok, type Result } from '@/lib/result';

import { blockerNotFoundError } from '../errors';
import {
  selectBlockerById,
  selectOpenBlockers,
  selectPastBlockers,
  type BlockerRecord,
  type OpenBlockerRecord,
} from '../repository';
import { getMyBlockerInputSchema } from '../schemas';
import { blockerSlots } from '../slots';
import { helpersOf, standingOf } from '../standing';
import type {
  BlockerOutcome,
  GetMyBlockerInput,
  MyBlockerView,
  MyOpenBlockersSectionView,
  NetworkDashboardCardView,
  PastBlocker,
} from '../types';

import { closedBlockerCutOff, helpByBlockerId, isFounderWithNetwork } from './shared';

/** How a stored outcome is shown to the blocker's own company (spec 01 P-5). */
function toBlockerOutcome(record: NonNullable<BlockerRecord['outcome']>): BlockerOutcome {
  return {
    finalStatus: record.finalStatus,
    closedAt: record.closedAt,
    helpedByName: record.helpedByName,
    whatHelped: record.whatHelped,
    isWhatHelpedShared: record.isWhatHelpedShared,
    closedBy: record.closedBy,
  };
}

/** The company's open blockers, newest first, with what the help feature reports on each. */
async function loadOpenBlockersWithHelp(ctx: PersonContext): Promise<{
  readonly blockers: readonly OpenBlockerRecord[];
  readonly help: ReadonlyMap<string, BlockerHelpSummary>;
}> {
  const oldestFirst = await asPerson(ctx, (sql) => selectOpenBlockers(sql, null));
  const blockers = [...oldestFirst].reverse();
  const help = await helpByBlockerId(
    ctx,
    blockers.map((blocker) => blocker.blockerId),
  );
  return { blockers, help };
}

/**
 * Loads the top of the network page: the company's open blockers, each with where it stands and
 * the best two answers on its topic (spec 01 P-1, P-2, P-4; spec 03 A5).
 *
 * WHO: a founder who has the network. The board builder's page calls it.
 *
 * Rules:
 * - B14: every founder of the company sees the same cards. Newest first.
 * - `standing` (E11): `only_volta` for an Only Volta blocker; `has_help` once
 *   `help.summariseHelpOnBlockers` reports a reply or a call offer; else `asked` when
 *   `asks_sent_count` is above 0; else `waiting`.
 * - `bestAnswers` from `board.listBestAnswersForTopics` (F4), for every open blocker and on
 *   every visit (spec 03 R42), Only Volta ones included (R40).
 * - `now` is `ctx.clock.now()`, read once: the component counts "Shared today" from it.
 *
 * Uses: `network.blockers`, `network.topics` (reads).
 */
export async function getMyOpenBlockersSection(
  ctx: PersonContext,
): Promise<MyOpenBlockersSectionView> {
  const now = ctx.clock.now();
  const { blockers, help } = await loadOpenBlockersWithHelp(ctx);

  const topicIds = [...new Set(blockers.map((blocker) => blocker.topic.id))];
  const bestAnswers =
    topicIds.length === 0 ? [] : await listBestAnswersForTopics(ctx, { topicIds });
  const answersByTopicId = new Map<string, readonly SharedAnswer[]>(
    bestAnswers.map((entry) => [entry.topicId, entry.answers]),
  );

  return {
    cards: blockers.map((blocker) => ({
      blockerId: blocker.blockerId,
      topic: blocker.topic,
      sharingChoice: blocker.sharingChoice,
      headline: blocker.headline,
      standing: standingOf(blocker, help.get(blocker.blockerId)),
      postedAt: blocker.postedAt,
      bestAnswers: answersByTopicId.get(blocker.topic.id) ?? [],
    })),
    slots: blockerSlots(blockers.length),
    now,
  };
}

/**
 * Loads one of the company's blockers: `/network/blockers/[blockerId]` (spec 01 P-3).
 *
 * WHO: a founder of the blocker's company who has the network.
 *
 * Rules:
 * - B12: nothing here lets the wording, the topic or the audience change.
 * - An open blocker has a `standing` and its `helpers`; a closed one has its `outcome` and
 *   nothing about replies (B13).
 * - The founder's original text is not part of the view: the page shows the blocker as posted.
 *
 * Reasons: `blocker_not_found` (code `not_found`): not the viewer's company's, or unknown.
 *
 * Uses: `network.blockers`, `network.outcomes`, `network.topics`, the connection views.
 */
export async function getMyBlocker(
  ctx: PersonContext,
  input: GetMyBlockerInput,
): Promise<Result<MyBlockerView>> {
  const parsed = getMyBlockerInputSchema.safeParse(input);
  // An id that cannot be an id names no blocker: the same answer as an unknown one.
  if (!parsed.success) return err(blockerNotFoundError());

  const blocker = await asPerson(ctx, (sql) => selectBlockerById(sql, parsed.data.blockerId));
  if (blocker === null) return err(blockerNotFoundError());

  const shown = {
    blockerId: blocker.blockerId,
    topic: blocker.topic,
    sharingChoice: blocker.sharingChoice,
    headline: blocker.headline,
    wording: blocker.wording,
    wouldHelp: blocker.wouldHelp,
    postedAt: blocker.postedAt,
    status: blocker.status,
  };
  if (blocker.outcome !== null) {
    // B13: a closed blocker shows how it ended and nothing about replies.
    return ok({
      ...shown,
      standing: null,
      outcome: toBlockerOutcome(blocker.outcome),
      helpers: [],
    });
  }
  const help = (await helpByBlockerId(ctx, [blocker.blockerId])).get(blocker.blockerId);
  return ok({
    ...shown,
    standing: standingOf(blocker, help),
    outcome: null,
    helpers: helpersOf(help),
  });
}

/**
 * Lists the company's ended blockers: `/network/past` (spec 01 P-5).
 *
 * WHO: a founder who has the network.
 *
 * Rules:
 * - B19: only blockers that closed within the last 6 calendar months
 *   (`CLOSED_BLOCKER_KEPT_MONTHS`), counted back from `ctx.clock.now()`. An older solved blocker
 *   is still in the database and its own page still opens by its address; it is only off this
 *   list. A blocker that was taken down is gone and never listed (B18).
 * - Most recently closed first. Each shows only what `PastBlocker` holds. This function must not
 *   read `network.replies`, `reply_texts`, `call_offers` or `call_offer_details` (B13).
 *
 * Uses: `network.blockers`, `network.outcomes`, `network.topics`, the connection views (for the
 * name of who helped).
 */
export async function listPastBlockers(ctx: PersonContext): Promise<PastBlocker[]> {
  const closedSince = closedBlockerCutOff(ctx.clock.now());
  const blockers = await asPerson(ctx, (sql) => selectPastBlockers(sql, closedSince));
  return blockers.flatMap((blocker) =>
    blocker.outcome === null
      ? []
      : [
          {
            blockerId: blocker.blockerId,
            headline: blocker.headline,
            topic: blocker.topic,
            outcome: toBlockerOutcome(blocker.outcome),
          },
        ],
  );
}

/**
 * Loads the Founders Circle's card on the dashboard (C4), or null when the card is not shown.
 *
 * WHO: any signed-in person; the stand-in dashboard calls it with the context from
 * `requirePerson('/dashboard')`.
 *
 * Rules:
 * - Null when the off switch is set or the person is not a founder who has the network (I3;
 *   spec 08 H6).
 * - `beenThereCount` is `board.countBeenThereBlockers(ctx)` (F2).
 * - `openBlockers`: as in `getMyOpenBlockersSection`, without the answers. Spec 01 E-5: a reply
 *   shows here at once; only the email waits for the week.
 * - `didYouTalkQuestions` is `help.listMyDidYouTalkQuestions(ctx)`.
 *
 * Never: a reply's text. The card says that there is a reply and links to the blocker.
 */
export async function getNetworkDashboardCard(
  ctx: PersonContext,
): Promise<NetworkDashboardCardView | null> {
  if (!isFounderWithNetwork(ctx)) return null;

  const { blockers, help } = await loadOpenBlockersWithHelp(ctx);
  const beenThereCount = await countBeenThereBlockers(ctx);
  const didYouTalkQuestions = await listMyDidYouTalkQuestions(ctx);
  return {
    beenThereCount,
    openBlockers: blockers.map((blocker) => ({
      blockerId: blocker.blockerId,
      headline: blocker.headline,
      standing: standingOf(blocker, help.get(blocker.blockerId)),
    })),
    didYouTalkQuestions,
  };
}
