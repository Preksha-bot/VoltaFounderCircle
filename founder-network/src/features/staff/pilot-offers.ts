/**
 * Which founders the pilot list's editor offers to put on the list (F14; ASSUMPTIONS I3).
 *
 * Pure, and free of anything server-only: the editor is a Client Component and imports this
 * file. Whether a founder HAS the network is never worked out here: that is the database's one
 * helper (`network.person_has_network`).
 */

/**
 * Lists the founders the editor offers to put on the pilot list: the ones the server named as
 * off it, then the ones removed during this visit, without anyone who is on the list now and
 * without repeats.
 *
 * A founder removed a moment ago may be named nowhere else on the page, so the editor keeps them
 * until the page is left: a removal made by mistake can always be undone at once.
 */
export function foundersToOffer<Founder extends { readonly personId: string }>(
  offTheList: readonly Founder[],
  removedThisVisit: readonly Founder[],
  onTheList: readonly { readonly personId: string }[],
): Founder[] {
  const seen = new Set(onTheList.map((member) => member.personId));
  const offered: Founder[] = [];
  for (const founder of [...offTheList, ...removedThisVisit]) {
    if (seen.has(founder.personId)) continue;
    seen.add(founder.personId);
    offered.push(founder);
  }
  return offered;
}
