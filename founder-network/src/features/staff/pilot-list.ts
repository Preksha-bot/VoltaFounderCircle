/**
 * The pilot list as the dashboard shows it: who is on it, in which order, and which founders
 * the dashboard already names who are not (F14; spec 08 H5; ASSUMPTIONS I3).
 *
 * Pure: rows and names in, lists out. Whether a founder HAS the network is never worked out
 * here: that is the database's one helper (`network.person_has_network`).
 */

import type { FounderIdentity } from '@/features/help';

import { staffCopy } from './copy';
import type { NameBook } from './dashboard-view';
import { byCompanyThenName } from './founder-order';
import type { PilotMember, StaffDashboardView } from './types';

/**
 * One row of `network.pilot_list`, before it has a name. The repository returns this shape
 * (`selectPilotList`): the one type for a row of the list.
 */
export interface PilotListEntry {
  readonly personId: string;
  readonly addedAt: Date;
}

/**
 * True for a founder the Founder OS still knows.
 *
 * The name book has no flag for a founder it does not know: it writes the fallback name in
 * place of theirs (`createNameBook`, handed `staffCopy.unknownFounder` by the services through
 * `dashboardNames`). That fallback name is therefore the mark, and the only one a
 * `FounderIdentity` carries. Should the name book ever mark an unknown founder another way, this
 * is the one place to change.
 */
function isKnownToTheOs(founder: FounderIdentity): boolean {
  return founder.fullName !== staffCopy.unknownFounder;
}

/**
 * Names the founders on the pilot list and puts them in the order the page lists them: by
 * company name, then by name (I3). The id breaks a tie, so the order never changes.
 */
export function toPilotMembers(entries: readonly PilotListEntry[], book: NameBook): PilotMember[] {
  return entries
    .map((entry) => ({ founder: book.identityOf(entry.personId), addedAt: entry.addedAt }))
    .sort((first, second) => byCompanyThenName(first.founder, second.founder));
}

/**
 * Lists the founders the dashboard names (who posted a blocker, replied or offered a call) who
 * are NOT on the pilot list, by company name, then by name: the founders the page can offer to
 * add.
 *
 * A founder the Founder OS no longer knows is left out: `setPilotMembership` puts only a founder
 * the OS knows on the list, so "Put on the list" beside one would always answer "That founder
 * could not be found."
 *
 * Not in the drafts: which founders the page offers to add. No connection lists every founder
 * of the programme (CONTRACTS, section 6), so the page can only offer the ones it already
 * names: in practice, founders who were on the list and were taken off.
 */
export function foundersOffPilotList(
  view: StaffDashboardView,
  members: readonly PilotMember[],
): FounderIdentity[] {
  const onTheList = new Set(members.map((member) => member.founder.personId));
  const offTheList = new Map<string, FounderIdentity>();
  const consider = (founder: FounderIdentity): void => {
    if (onTheList.has(founder.personId) || !isKnownToTheOs(founder)) return;
    offTheList.set(founder.personId, founder);
  };
  for (const blocker of view.blockers) {
    consider(blocker.asker);
    for (const help of blocker.help) consider(help.helper);
  }
  return [...offTheList.values()].sort(byCompanyThenName);
}
