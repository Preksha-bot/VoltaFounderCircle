/**
 * STAND-IN. The address `/` of the stand-in Founder OS: it has no page of its own and goes to
 * the dashboard, which sends anybody who is not signed in on to `/sign-in` (ASSUMPTIONS J1).
 */

import { redirect } from 'next/navigation';

import { SHELL_PATHS } from '@/shell';

/** Redirects to the stand-in dashboard. */
export default function RootPage(): never {
  redirect(SHELL_PATHS.dashboard);
}
