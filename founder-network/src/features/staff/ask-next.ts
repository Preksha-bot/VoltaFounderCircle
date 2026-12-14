/**
 * Puts the "Who to ask next" part of a blocker's page together (F14; ASSUMPTIONS E14, E9;
 * Preksha, 11 Dec).
 *
 * Pure: ids and names in, the view out, with no database and no clock. The matching feature
 * holds the rule and the data (who is named, who can be named: ids only); the service reads the
 * names through the connection views; this file joins them and puts the founders in the order
 * the page lists them.
 */

import type { BlockerStatus, SharingChoice } from '@/features/blockers';
import type { StaffAskCandidate, StaffAskRequest } from '@/features/matching';

import type { NameBook } from './dashboard-view';
import { byCompanyThenName } from './founder-order';
import type { StaffAskNextView, StaffNamedFounder } from './types';

/** The names "Who to ask next" needs: founders with their companies, and Volta staff. */
export interface AskNextNames {
  readonly book: NameBook;
  readonly staffPeople: readonly { readonly personId: string; readonly fullName: string }[];
  /** What to write for a member of staff the Founder OS no longer knows. */
  readonly unknownStaffMember: string;
}

/**
 * Says why no founder can be named for a blocker, or null when one can (E14): only an open
 * blocker that is shared with founders, with or without a name, can have a name (E9). The
 * database refuses any other; this is the same rule, for the page's one line.
 */
export function whyNobodyCanBeNamed(blocker: {
  readonly sharingChoice: SharingChoice;
  readonly status: BlockerStatus;
}): 'only_volta' | 'closed' | null {
  if (blocker.sharingChoice === 'volta_only') return 'only_volta';
  return blocker.status === 'open' ? null : 'closed';
}

function toNamedFounder(request: StaffAskRequest, names: AskNextNames): StaffNamedFounder {
  const facts = {
    founder: names.book.identityOf(request.helperId),
    namedByName:
      names.staffPeople.find((person) => person.personId === request.requestedByPersonId)
        ?.fullName ?? names.unknownStaffMember,
    namedAt: request.requestedAt,
  };
  return request.state === 'sent'
    ? { ...facts, state: 'sent', sentAt: request.sentAt }
    : { ...facts, state: 'waiting', lastNotSent: request.lastNotSent };
}

/**
 * Builds the part of the page where a founder can be named: the name on the blocker, if any,
 * and everyone who can be named, by company name, then by name. The id breaks a tie, so the
 * order never changes.
 */
export function buildAskNextView(
  request: StaffAskRequest | null,
  candidates: readonly StaffAskCandidate[],
  names: AskNextNames,
): StaffAskNextView {
  return {
    kind: 'available',
    named: request === null ? null : toNamedFounder(request, names),
    candidates: candidates
      .map((candidate) => names.book.identityOf(candidate.personId))
      .sort(byCompanyThenName),
  };
}
