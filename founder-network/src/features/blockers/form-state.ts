/**
 * What the open page holds BEFORE the cards: the "Anything new?" boxes and the status a founder
 * has picked on each open blocker (spec 02 A1, B1; spec 01 B-6 to B-9; spec 08 S4, S9;
 * ASSUMPTIONS B10, B11).
 *
 * Pure, with type-only imports from other features: safe in a Client Component. Everything here
 * lives in React state only. Nothing of it is saved, logged or put in browser storage (privacy
 * rule 5): it reaches the server as the argument of the preview and of the one final save.
 *
 * Ids are made in the page (spec 08 S9) and handed in as `makeId`, so these functions stay pure
 * and a test can name the ids.
 */

import type { OutcomeInput, StatusTap, StatusTapInput } from './types';
import { isFinalStatus, NETWORK_FIELD_PREFIX, offersWhatHelped, offersWhoHelped } from './words';

/** Makes a new random id. The page passes `() => crypto.randomUUID()`. */
export type MakeId = () => string;

/**
 * The ids of the blockers one box can become: itself as one blocker, or the two halves of a
 * split (B9). They are made with the box and never change, so the same box always saves under
 * the same ids: a second press, or going back and submitting again after a save whose answer was
 * lost, makes no copy (spec 08 S9, S10).
 */
export interface BoxCardIds {
  readonly whole: string;
  readonly first: string;
  readonly second: string;
}

/** One "Anything new?" box as the open page holds it. */
export interface BlockerBox {
  /** Ties a preview card back to its box. Never saved. */
  readonly boxId: string;
  /** What the founder has typed so far. */
  readonly text: string;
  readonly cardIds: BoxCardIds;
}

/** Spec 02 A1.1: a new, empty box, with the ids its blockers would be saved under. */
export function newBlockerBox(makeId: MakeId): BlockerBox {
  return {
    boxId: makeId(),
    text: '',
    cardIds: { whole: makeId(), first: makeId(), second: makeId() },
  };
}

/** Returns the boxes with one box's text replaced. */
export function withBoxText(
  boxes: readonly BlockerBox[],
  boxId: string,
  text: string,
): BlockerBox[] {
  return boxes.map((box) => (box.boxId === boxId ? { ...box, text } : box));
}

/** The boxes that hold something: an empty box is not a blocker and is never sent. */
export function filledBoxes(boxes: readonly BlockerBox[]): BlockerBox[] {
  return boxes.filter((box) => box.text.trim() !== '');
}

/** Whether a founder chose to share their "What helped?" line. Null until they choose. */
export type ShareAnswer = 'share' | 'keep';

/**
 * What a founder has picked for one open blocker: the status, and for a final status what the
 * feedback card collected (spec 01 B-4, B-9; F11).
 */
export interface StatusDraft {
  readonly blockerId: string;
  /** Made in the page: makes a repeated "Still stuck" log once (spec 08 S9). */
  readonly tapId: string;
  /** Null until a status button is tapped. */
  readonly status: StatusTap | null;
  /** The optional "What helped?" line as typed. */
  readonly whatHelped: string;
  /** Null until the founder chooses; an unanswered choice shares nothing. */
  readonly share: ShareAnswer | null;
  /** The helper named under "Who helped?", or null for nobody. */
  readonly helpedByPersonId: string | null;
}

/** A blocker with no status picked yet. */
export function newStatusDraft(blockerId: string, makeId: MakeId): StatusDraft {
  return {
    blockerId,
    tapId: makeId(),
    status: null,
    whatHelped: '',
    share: null,
    helpedByPersonId: null,
  };
}

/**
 * What the feedback card collected, cut down to what the status allows (spec 01 B-9; F11):
 * "What helped?" only with the two solved statuses, "who helped" only with "Solved with a
 * founder's help", and the line shared only when it was written AND the founder said so.
 *
 * Not in the drafts: a line whose share choice was left unanswered is kept, not shared. Sharing
 * is the founder's own choice "at that moment" (spec 01 K-1), so no answer is not a yes.
 */
function outcomeOf(draft: StatusDraft, status: StatusTap): OutcomeInput {
  const line = draft.whatHelped.trim();
  const whatHelped = offersWhatHelped(status) && line !== '' ? line : null;
  return {
    helpedByPersonId: offersWhoHelped(status) ? draft.helpedByPersonId : null,
    whatHelped,
    shareWhatHelped: whatHelped !== null && draft.share === 'share',
  };
}

/**
 * The drafts of the blockers that are STILL open, as the form's latest view lists them.
 *
 * A draft is made once, when the form opens, and a status that was picked cannot be unpicked.
 * Meanwhile a co-founder can close one of those blockers or take it down. A status tap for it
 * is then refused by the database (`blocker_already_closed`, `blocker_not_found`) and takes the
 * whole save down with it (spec 08 S6), on every press. So a draft whose blocker has left the
 * view builds no status tap and frees no slot: once the form's page has been rendered again,
 * which the save's action asks for after either refusal, the next press goes through with
 * everything the founder typed still on the page.
 */
export function draftsOfOpenBlockers(
  drafts: readonly StatusDraft[],
  openBlockers: readonly { readonly blockerId: string }[],
): StatusDraft[] {
  const openIds = new Set(openBlockers.map((blocker) => blocker.blockerId));
  return drafts.filter((draft) => openIds.has(draft.blockerId));
}

/**
 * Turns one draft into the status tap the save takes, or null when no status was picked.
 * "Still stuck" carries no outcome (spec 01 B-7).
 */
export function toStatusTapInput(draft: StatusDraft): StatusTapInput | null {
  if (draft.status === null) return null;
  return {
    blockerId: draft.blockerId,
    status: draft.status,
    tapId: draft.tapId,
    outcome: isFinalStatus(draft.status) ? outcomeOf(draft, draft.status) : null,
  };
}

/** The status taps of every open blocker the founder gave a status. */
export function toStatusTapInputs(drafts: readonly StatusDraft[]): StatusTapInput[] {
  return drafts.flatMap((draft) => {
    const tap = toStatusTapInput(draft);
    return tap === null ? [] : [tap];
  });
}

/**
 * B10: the open blockers being given a FINAL status on this form. Each frees a slot that a new
 * blocker in the same update can use (status taps are saved first).
 */
export function closingBlockerIds(drafts: readonly StatusDraft[]): string[] {
  return drafts
    .filter((draft) => draft.status !== null && isFinalStatus(draft.status))
    .map((draft) => draft.blockerId);
}

/**
 * Spec 01 B-8: says whether every open blocker that needs a status for this update has one. The
 * form's button ("Next" or "Submit": B2) does not go on until it does; the server checks the same
 * again at the save.
 */
export function hasEveryRequiredTap(
  openBlockers: readonly { readonly blockerId: string; readonly needsStatusTap: boolean }[],
  drafts: readonly StatusDraft[],
): boolean {
  const tappedIds = new Set(
    drafts.filter((draft) => draft.status !== null).map((draft) => draft.blockerId),
  );
  return openBlockers.every(
    (blocker) => !blocker.needsStatusTap || tappedIds.has(blocker.blockerId),
  );
}

/**
 * C3: the host form's own answers, read from the one `<form>` when its button is pressed and
 * passed through untouched as `updateAnswers` of the final save (spec 08 S6, S7).
 *
 * Text values only, by control name. A name that starts with `network-` is this section's own
 * and is never passed through as an answer, so nothing of an unfinished blocker can travel as
 * one (privacy rule 5). When a name appears more than once the last value wins.
 */
export function hostAnswersOf(formData: FormData): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const [name, value] of formData.entries()) {
    if (name.startsWith(NETWORK_FIELD_PREFIX) || typeof value !== 'string') continue;
    answers[name] = value;
  }
  return answers;
}
