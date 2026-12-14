/**
 * The addresses the help feature links to and refreshes (`phase2-build-kit/CONTRACTS.md`, section
 * 4, "Addresses"). These are the help feature's own copies of the words in that table.
 *
 * Pure: safe in a Server Component, a Client Component and a Server Action alike.
 */

/** The network page: where the helper's page and "Help you've given" lead back to. */
export const NETWORK_PATH = '/network';

/** The stand-in OS dashboard, whose card carries "Did you and … talk?" (spec 04 C22). */
export const DASHBOARD_PATH = '/dashboard';

/**
 * The founder's own blocker page as a route file, for `revalidatePath(…, 'page')`: the page the
 * `RepliesAndOffersPanel` sits on. A route pattern, because a tap names a reply or an offer and
 * not its blocker.
 */
export const OWN_BLOCKER_PAGE_ROUTE = '/(os)/network/blockers/[blockerId]';

/** The helper's page for someone else's shared blocker: reply or offer a call. */
export function helpPageAddress(blockerId: string): string {
  return `${NETWORK_PATH}/board/${encodeURIComponent(blockerId)}`;
}
