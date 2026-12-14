/**
 * The addresses the blockers feature links and redirects to (`phase2-build-kit/CONTRACTS.md`,
 * section 4, "Addresses").
 *
 * Pure and without imports: safe in a Server Component, a Client Component and a Server Action
 * alike. Other features write the same addresses themselves; these are this feature's own copies
 * of the words in that table.
 */

/** The network page. Where a founder lands after adding a blocker during the month. */
export const NETWORK_PATH = '/network';

/**
 * The network page with "How can I help?" open: where a founder lands, by one redirect, after
 * the monthly update is submitted (spec 01 P-8; spec 03 R30, R31).
 */
export const HELP_TAB_ADDRESS = `${NETWORK_PATH}?tab=help`;

/**
 * The OS's monthly update form, which carries our blocker section (C3). After the final save it
 * is marked as changed, so the browser's "Back" does not show it as an open form again.
 */
export const MONTHLY_UPDATE_PATH = '/monthly-update';

/**
 * The OS's dashboard, which carries our card (C4) and says whether the month's update is in.
 * Marked as changed after a save, for the same reason.
 */
export const DASHBOARD_PATH = '/dashboard';

/** Add a blocker during the month (spec 01 B-1). */
export const ADD_BLOCKER_PATH = `${NETWORK_PATH}/blockers/new`;

/** The list of ended blockers (spec 01 P-5). */
export const PAST_BLOCKERS_PATH = `${NETWORK_PATH}/past`;

/**
 * The founder's own list of the replies and call offers they sent: the help feature's page
 * (Preksha, 30 Nov; ASSUMPTIONS G19).
 */
export const HELP_GIVEN_PATH = `${NETWORK_PATH}/help-given`;

/** One of the founder's own company's blockers: status, "Take down", replies (spec 01 P-3). */
export function myBlockerAddress(blockerId: string): string {
  return `${NETWORK_PATH}/blockers/${encodeURIComponent(blockerId)}`;
}

/**
 * Find help with the topic already filled in: what "See all answers on this topic" opens (spec
 * 03 R37). A topic id is a slug, so it is the only thing this feature ever puts in a query string.
 */
export function findHelpAddress(topicId: string): string {
  return `${NETWORK_PATH}?tab=find&topic=${encodeURIComponent(topicId)}`;
}
