/**
 * The clock port.
 *
 * Every business date (the week an ask belongs to, when a blocker closed, when reply text is due
 * for deletion) is read from a `Clock`, never from `new Date()` or SQL `now()`. That keeps the
 * rules testable with a fixed time, and lets the prototype move time forward to show the weekly
 * digest and the 30-day rules.
 */

/** Something that knows what time it is. */
export interface Clock {
  now(): Date;
}

/** The real clock. */
export const systemClock: Clock = {
  now: () => new Date(),
};

/** A clock that always gives the same instant. For tests. */
export function fixedClock(instant: Date | string): Clock {
  const fixed = new Date(instant);
  return { now: () => new Date(fixed) };
}

/** Number of milliseconds in one day. */
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Returns a new date `days` days after `from` (negative for before). */
export function addDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * MS_PER_DAY);
}

/**
 * Returns a new date `months` calendar months after `from` (negative for before): the same day
 * of the month at the same time of day, counted in UTC. A day the target month does not have
 * becomes that month's last day, so 31 August less 6 months is the last day of February.
 */
export function addMonths(from: Date, months: number): Date {
  const firstOfTargetMonth = Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months + 1, 0),
  ).getUTCDate();
  const shifted = new Date(firstOfTargetMonth);
  shifted.setUTCDate(Math.min(from.getUTCDate(), lastDayOfTargetMonth));
  shifted.setUTCHours(
    from.getUTCHours(),
    from.getUTCMinutes(),
    from.getUTCSeconds(),
    from.getUTCMilliseconds(),
  );
  return shifted;
}
