/**
 * Matching's wording (F7).
 *
 * Matching has no screen of its own: an ask is shown in the weekly email (the digest feature) and
 * answered there or by sending help (the help feature). The only words here are the messages of
 * the refusals its service can return, each safe to show as it is (privacy rule 6: no blocker
 * text, no name). A screen that wants different words shows its own, keyed on the error's
 * `reason`.
 */

// Wording not in the drafts: the specs give no sentence for a refused answer to an ask (spec 03
// R15 says only that "Not this time" does nothing more; spec 07 gives the Confirm pages' wording
// to the digest feature).

/** `invalid_input`: the answer or the ids were not shaped as an answer to an ask. */
export const ANSWER_NOT_UNDERSTOOD_MESSAGE = 'That answer could not be read. Please try again.';

/** `ask_not_found`: the link names no ask of this founder's. */
export const ASK_NOT_FOUND_MESSAGE = 'This ask could not be found.';

/** `ask_closed`: the blocker has closed, so the link no longer acts (H3). */
export const ASK_CLOSED_MESSAGE = 'This blocker has been closed, so there is nothing to answer.';

/** `ask_already_answered`: "I can help" is never taken back (H4). */
export const ASK_ALREADY_ANSWERED_MESSAGE = 'You already said you can help with this one.';

// Wording not in the drafts: Volta staff naming whom to ask about a blocker (E14; Preksha, 11
// Dec) came after the drafts. These are the messages of its refusals, shown on the blocker's own
// page to Volta staff. None names a founder (privacy rule 6).

/**
 * The messages of a refused name, by reason. Each key but the first two and the last is a reason
 * token of the database (migration 0021), so the service can look a refusal up by it.
 */
export const STAFF_PICK_MESSAGES = {
  /** The caller is a coach or a founder: naming a founder is for the staff role only. */
  staff_only: 'Only Volta staff can name a founder to ask.',
  /** The ids were not shaped as a blocker and a founder. */
  invalid_input: 'Pick a founder from the list.',
  /** The blocker is closed, Only Volta, or gone. */
  staff_ask_needs_an_open_shared_blocker:
    'A founder can only be named for an open blocker that is shared with founders.',
  staff_ask_helper_not_a_founder: 'That founder could not be found.',
  staff_ask_helper_is_own_company:
    "A founder of the blocker's own company cannot be asked about it.",
  staff_ask_helper_has_no_network:
    'The Founders Circle is not switched on for that founder, so they cannot be asked.',
  /** E4: a founder is asked about a blocker once. */
  staff_ask_helper_already_asked:
    'That founder was already asked about this blocker. Pick someone else.',
  /** Two members of staff named a founder for the same blocker at the same moment. */
  staff_ask_requests_one_per_blocker:
    'Someone else named a founder for this blocker just now. Reload the page to see who.',
} as const;
