/**
 * The two addresses of Volta's side, as CONTRACTS section 4 gives them (F14; Laura 20 Nov, L2).
 *
 * In a file of its own because several files need them and none may hold them for the others:
 * the service writes the dashboard's address into the flag email's link, the Server Actions name
 * it as the page to render again after a save, and the components link from a dashboard row to
 * the blocker's page and back. Nothing server-only: a Client Component may import this file.
 */

/** The read-only dashboard for Volta staff and coaches. */
export const STAFF_DASHBOARD_PATH = '/staff/dashboard';

/** The folder of the blockers' own pages, which are for the staff role only (L2). */
export const STAFF_BLOCKER_PATH = '/staff/blockers';

/**
 * Returns the address of one blocker's page: its reply and call offer in full, for the staff
 * role (L2).
 */
export function staffBlockerPath(blockerId: string): string {
  return `${STAFF_BLOCKER_PATH}/${encodeURIComponent(blockerId)}`;
}
