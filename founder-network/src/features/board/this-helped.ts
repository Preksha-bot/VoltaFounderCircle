/**
 * What the "This helped" button on an answer in Find help shows while a press is being saved,
 * and once it is (Preksha, 30 Nov; ASSUMPTIONS F7). Pure and client-safe: `ThisHelpedButton`
 * and `FindHelpSearch` run it in the browser.
 *
 * The button changes at once, before the save comes back, and goes back if the save fails
 * (`useOptimistic`). Once a save is back, its count is the one shown: other founders may have
 * pressed the button meanwhile.
 */

import type { AnswerHelpfulMarks } from './types';

/** The two things the button shows: whether the founder's own mark is on, and the count. */
export interface ThisHelpedState {
  readonly isMarkedByMe: boolean;
  /** How many founders have marked the answer, the founder included. */
  readonly count: number;
}

/**
 * What the button shows the moment the founder asks for `isHelpful`: their mark on or off, and
 * the count one up or one down. Asking for the state it already shows changes nothing, so two
 * presses queued one after the other end where the second one points.
 */
export function withHelpfulPress(state: ThisHelpedState, isHelpful: boolean): ThisHelpedState {
  if (state.isMarkedByMe === isHelpful) return state;
  return {
    isMarkedByMe: isHelpful,
    count: Math.max(0, state.count + (isHelpful ? 1 : -1)),
  };
}

/**
 * An answer's marks with what a save in this visit gave back, so an answer that a search hid
 * and showed again keeps its new state. An answer from the founder's own company has no button
 * and never a save.
 */
export function withSavedState(
  helpful: AnswerHelpfulMarks,
  saved: ThisHelpedState | undefined,
): AnswerHelpfulMarks {
  if (helpful.kind === 'own_company' || saved === undefined) return helpful;
  return { kind: 'can_mark', isMarkedByMe: saved.isMarkedByMe, count: saved.count };
}
