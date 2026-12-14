/**
 * Writing out a stored day, such as the day a topic joined the list (F14; ASSUMPTIONS D4, G16).
 *
 * Pure. A topic's `added_on` is a day (the day in Atlantic time, `network.atlantic_day`) and
 * never an instant, on purpose (D4). A stored day has no time zone left in it, so it is written
 * out as it stands: the day shown is the day stored, wherever the reader is.
 */

import { formatDate } from '@/lib/format';

/** Formats a stored day (`YYYY-MM-DD`) as "20 Nov 2026". */
export function formatStoredDay(day: string): string {
  return formatDate(new Date(`${day}T00:00:00.000Z`), 'UTC');
}
