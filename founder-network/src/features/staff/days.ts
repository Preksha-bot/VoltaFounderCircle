/**
 * Counting whole days between two instants: "days open" on the dashboard and in the flag email
 * (spec 01 L-1: "how long it took"; ASSUMPTIONS I2).
 *
 * Pure. A day is 24 hours counted from the first instant, not a date on a calendar, so "open 30
 * days" means the same on the dashboard, in the flag email and in the flag check's query, which
 * compares stored instants (spec 07 D8).
 */

import { MS_PER_DAY } from '@/lib/clock';

/**
 * Returns how many whole days lie between `from` and `to`.
 *
 * @returns 0 or more: an instant before `from` counts as no days.
 */
export function wholeDaysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / MS_PER_DAY));
}
