/**
 * What the staff feature's use cases share: the names of people and companies with their
 * fallbacks, and the one refusal every staff-only use case answers with (F14; spec 08 H6).
 *
 * How a refusal by the database's row rules is recognised is not here: that is
 * `isNotPermittedError` in `@/lib/errors`, the one place for the whole app.
 */

import 'server-only';

import { appError, type AppError } from '@/lib/errors';

import { staffCopy } from '../copy';
import type { DashboardNames } from '../dashboard-view';

/** The names of people and companies, with what to write for one the Founder OS no longer knows. */
export function dashboardNames(
  founders: DashboardNames['founders'],
  companies: DashboardNames['companies'],
): DashboardNames {
  return {
    founders,
    companies,
    unknownFounder: staffCopy.unknownFounder,
    unknownCompany: staffCopy.unknownCompany,
  };
}

/**
 * The refusal of a caller who is not Volta staff: code `not_allowed`, reason `staff_only`, the
 * same for every staff-only use case, so a screen or a test branches on one token.
 *
 * @param message the wording for the part that refused (the pilot list, a blocker's page, its
 *   controls, the topics review): one of `staffCopy.errors`.
 */
export function staffOnly(message: string): AppError {
  return appError('not_allowed', 'staff_only', message);
}
