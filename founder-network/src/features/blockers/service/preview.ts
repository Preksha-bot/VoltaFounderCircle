/**
 * Before Submit: the blocker section of the monthly form, the add-a-blocker page, and "Next",
 * which turns the typed boxes into preview cards (F1, F3; connection C3; spec 01 B-1, B-8; spec
 * 02 A1, A5.6, B1; spec 08 S1, S4, S13; ASSUMPTIONS B2, B8, B9, B10).
 *
 * NOTHING HERE SAVES (privacy rule 5): the two loaders read, and the preview hands its cards
 * back to the open page, where they live until the final Submit (`./saves.ts`).
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import { atlanticMonthOf } from '@/features/matching';
import { tidyBlockers } from '@/features/tidy';
import { listTopicsGroupedByBroad } from '@/features/topics';
import { err, ok, type Result } from '@/lib/result';

import { capReachedError } from '../errors';
import { countOpenBlockers, selectOpenBlockerIdsAmong, selectOpenBlockers } from '../repository';
import { getBlockersFormInputSchema, previewBlockersInputSchema } from '../schemas';
import { blockerSlots, slotsForNewBlockers, splitsThatFit } from '../slots';
import { helpersOf } from '../standing';
import { needsStatusTap } from '../status-taps';
import type {
  AddBlockerView,
  BlockersFormView,
  BlockersPreview,
  GetBlockersFormInput,
  PreviewBlockersInput,
  PreviewCard,
} from '../types';

import { helpByBlockerId, isFounderWithNetwork, parsedInput } from './shared';

/**
 * Loads the blocker section of the monthly update (C3; spec 02 A1, B1), or null when the section
 * is not shown to this person.
 *
 * WHO: any signed-in person; the stand-in form page calls it with the context from
 * `requirePerson('/monthly-update')`.
 *
 * Rules:
 * - Null when the off switch is set or the person is not a founder who has the network
 *   (`checkAccess('founder_with_network', …)`; I3). The host then shows its form without us.
 * - `openBlockers`: every open blocker of the company (B14), oldest first; they are never
 *   retyped (spec 02 A1.6).
 * - Spec 01 B-8: `needsStatusTap` is true unless the blocker already has a status tap for this
 *   update's month: a log row with `update_month` equal to it, or with `tapped_at` inside that
 *   calendar month in Atlantic time (`matching.atlanticMonthOf`).
 * - `helpers` come from `help.summariseHelpOnBlockers`.
 * - B10: `slots` counts the company's open blockers, Only Volta ones included.
 *
 * Uses: `network.blockers`, `network.blocker_status_log`, `network.topics` (reads).
 */
export async function getBlockersFormSection(
  ctx: PersonContext,
  input: GetBlockersFormInput,
): Promise<BlockersFormView | null> {
  if (!isFounderWithNetwork(ctx)) return null;
  // The month comes from the host form's own code, not from a person: a wrong one is a bug.
  const { updateMonth } = getBlockersFormInputSchema.parse(input);

  const blockers = await asPerson(ctx, (sql) => selectOpenBlockers(sql, updateMonth));
  const help = await helpByBlockerId(
    ctx,
    blockers.map((blocker) => blocker.blockerId),
  );
  return {
    updateMonth,
    openBlockers: blockers.map((blocker) => ({
      blockerId: blocker.blockerId,
      headline: blocker.headline,
      topic: blocker.topic,
      postedAt: blocker.postedAt,
      needsStatusTap: needsStatusTap(blocker, updateMonth, atlanticMonthOf),
      helpers: helpersOf(help.get(blocker.blockerId)),
    })),
    slots: blockerSlots(blockers.length),
  };
}

/**
 * Loads the add-a-blocker page, `/network/blockers/new` (spec 01 B-1; spec 02 A1.8).
 *
 * WHO: a founder who has the network.
 *
 * At `slots.remaining` 0 the page shows the cap message in place of the box (spec 02 A1.7).
 *
 * Uses: `network.blockers` (a count).
 */
export async function getAddBlockerPage(ctx: PersonContext): Promise<AddBlockerView> {
  const openCount = await asPerson(ctx, countOpenBlockers);
  return { slots: blockerSlots(openCount) };
}

/**
 * "Next": turns the typed boxes into preview cards. SAVES NOTHING (privacy rule 5; spec 08 S1,
 * S4; spec 02 A5.6).
 *
 * B2 (Laura 20 Nov, L1): with one or more new blockers the form's button reads "Next" and calls
 * this; the cards open on the same page, never in a pop-up, with "Back" to the form; "Submit"
 * sits under the cards and is the last button. With no new blocker the form's button reads
 * "Submit" and this is not called.
 *
 * WHO: a founder who has the network. Used by the monthly form's section and by the add-a-blocker
 * page alike.
 *
 * Rules:
 * - B8: each text is 1 to 2,000 characters after trimming; 1 to 4 boxes.
 * - B10: refuses before the AI seam is called when there are more boxes than
 *   `slotsForNewBlockers` (open blockers, less those in `closingBlockerIds` that really are the
 *   company's open blockers).
 * - Calls `tidy.tidyBlockers` once for all boxes (spec 05 A1.1: the text goes to the tidy step
 *   now, before any sharing choice). A `not_a_blocker` outcome gives no card (spec 06 B1).
 * - B9: a box keeps its `split` only if a slot is left for the extra card, counting every box as
 *   one first and giving out spare slots in box order. Otherwise `split` is null and the box
 *   stays one, with no offer.
 * - `topicGroups` is `topics.listTopicsGroupedByBroad(ctx)`.
 * - Spec 08 S13: no database transaction is open while the tidy step runs.
 *
 * Reasons: `blocker_cap_reached` (code `conflict`).
 *
 * Never: writes a row, a log line or a cache entry holding the text or the cards; gives a card
 * an address of its own (spec 08 S5).
 */
export async function previewBlockers(
  ctx: PersonContext,
  input: PreviewBlockersInput,
): Promise<Result<BlockersPreview>> {
  const parsed = parsedInput(previewBlockersInputSchema, input);
  if (!parsed.ok) return parsed;
  const { boxes, closingBlockerIds } = parsed.value;

  const slots = await asPerson(ctx, async (sql) => {
    const openCount = await countOpenBlockers(sql);
    const closing = await selectOpenBlockerIdsAmong(sql, [...new Set(closingBlockerIds)]);
    return slotsForNewBlockers(openCount, closing.length);
  });
  // B10: refused before the text goes anywhere.
  if (boxes.length > slots) return err(capReachedError());

  // Spec 08 S13: no transaction of ours is open while the tidy step runs.
  const topicGroups = await listTopicsGroupedByBroad(ctx);
  const outcomes = await tidyBlockers(ctx, { texts: boxes.map((box) => box.text) });
  if (outcomes.length !== boxes.length) {
    throw new Error('The tidy step did not give one outcome per box.');
  }

  const notABlockerBoxIds: string[] = [];
  const wholeCards: PreviewCard[] = [];
  boxes.forEach((box, index) => {
    const outcome = outcomes[index];
    if (outcome === undefined || outcome.kind === 'not_a_blocker') {
      notABlockerBoxIds.push(box.boxId);
      return;
    }
    wholeCards.push({
      boxId: box.boxId,
      source: outcome.source,
      asOne: outcome.asOne,
      split: outcome.split,
    });
  });

  // B9: a box that would pass the cap as two cards stays one, with no offer.
  const mayBeSplit = splitsThatFit(
    wholeCards.map((card) => card.split !== null),
    slots,
  );
  const cards = wholeCards.map((card, index) =>
    mayBeSplit[index] === true ? card : { ...card, split: null },
  );
  return ok({ cards, notABlockerBoxIds, topicGroups, slotsForNewBlockers: slots });
}
