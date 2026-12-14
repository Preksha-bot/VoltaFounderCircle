/**
 * Where one reply or call offer a founder sent stands, for the "Help you've given" list
 * (Preksha, 30 Nov; ASSUMPTIONS G19).
 *
 * Kept apart from the service so the one rule can be tested by itself. Pure: no database, no
 * clock, no wording (the words for each outcome are in `copy.ts`).
 */

import type { HelpGivenOutcome } from './types';

/** What the outcome of one reply or call offer is worked out from. */
export interface HelpGivenFacts {
  /**
   * The founder who asked thanked this help: "This helped" on a reply (spec 04 M15), or "Yes, it
   * helped" about a call (C25).
   */
  readonly wasThanked: boolean;
  /** The blocker's final status names this helper under "Who helped?" (F11). */
  readonly isNamedAsHelper: boolean;
  /** False once the blocker has a final status or was taken down. */
  readonly isBlockerOpen: boolean;
}

/**
 * Says where one reply or call offer stands (G19).
 *
 * @returns `helped` when the founder who asked said so, in either of the two thank-yous or by
 *   naming this helper when the blocker closed; otherwise `still_open` while the blocker is open,
 *   and `closed` once it has a final status or was taken down.
 */
export function helpGivenOutcomeOf(facts: HelpGivenFacts): HelpGivenOutcome {
  if (facts.wasThanked || facts.isNamedAsHelper) return 'helped';
  return facts.isBlockerOpen ? 'still_open' : 'closed';
}
