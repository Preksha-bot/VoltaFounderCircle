/**
 * When the weekly digest is due (F8; spec 07 A4.2, A4.7; ASSUMPTIONS H8).
 *
 * Pure: no clock and no database. The job itself does not ask "is it Tuesday at 13:00?" (spec 07
 * A4.5); this is only for the flag check, which tells Volta about a digest that was missed.
 */

import { addDays } from '@/lib/clock';

/** H8: the digest runs on Tuesday. `Date.getUTCDay()` counts Sunday as 0. */
const DIGEST_WEEKDAY_UTC = 2;

/** H8: at 13:00 UTC (9 am Atlantic in winter, 10 am in summer: spec 01 E-7). */
const DIGEST_HOUR_UTC = 13;

const DAYS_PER_WEEK = 7;

/**
 * Names the last moment the weekly digest was due at or before an instant: the most recent
 * Tuesday 13:00 UTC (H8; spec 07 A4.2).
 *
 * The flag check uses it to tell a missed digest (spec 07 A4.7): a digest was missed when no run
 * of the weekly job that succeeded started at or after this moment.
 *
 * @returns that Tuesday 13:00 UTC. An instant that is exactly a Tuesday 13:00 UTC gives itself.
 */
export function lastDigestDueAt(instant: Date): Date {
  const dueTimeThatDay = new Date(
    Date.UTC(
      instant.getUTCFullYear(),
      instant.getUTCMonth(),
      instant.getUTCDate(),
      DIGEST_HOUR_UTC,
    ),
  );
  const daysSinceTuesday =
    (instant.getUTCDay() - DIGEST_WEEKDAY_UTC + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  const dueThisWeek = addDays(dueTimeThatDay, -daysSinceTuesday);
  // On a Tuesday before 13:00 the digest of that day is not due yet: the last one was a week ago.
  return dueThisWeek.getTime() > instant.getTime()
    ? addDays(dueThisWeek, -DAYS_PER_WEEK)
    : dueThisWeek;
}
