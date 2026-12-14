/**
 * PROTOTYPE ONLY. Shows an instant as a date and a time of day, for the prototype's clock, a
 * job's run and an email in the outbox. `src/lib/format.ts` has dates only: no screen of the
 * Founders Circle shows a time of day.
 *
 * Pure: it never reads the clock.
 */

import { DEFAULT_TIME_ZONE, formatDate } from '@/lib/format';

/**
 * Formats an instant as `"20 Nov 2026, 11:00"`: the day as `formatDate` writes it, then the time
 * on a 24-hour clock, both as read in `timeZone` (Atlantic time unless the caller says
 * otherwise).
 */
export function formatDateTime(date: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${formatDate(date, timeZone)}, ${time}`;
}
