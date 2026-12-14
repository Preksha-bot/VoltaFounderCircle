/**
 * "How long ago was this shared", for a board card (spec 03 B2: "Shared 2 days ago").
 *
 * What another founder may know of when a blocker was shared is a DAY, never an instant (G16;
 * `docs/database.md`, section 2, point 6). The day stored is the day in Atlantic time
 * (`network.atlantic_day`), so the count is made between two days on the Atlantic calendar: the
 * day on the card and the day `now` falls on there.
 *
 * Pure. `now` is passed in, from `ctx.clock.now()`: the prototype's clock can be moved (J5).
 */

import { DEFAULT_TIME_ZONE, timeAgo } from '@/lib/format';

/**
 * The hour of the stored day the count starts from, in UTC. Noon UTC is the morning of the same
 * calendar day in Atlantic time, winter and summer, so the stored day is read back as itself.
 */
const MIDDAY_UTC = 'T12:00:00.000Z';

/**
 * Says how long before `now` a day was: `"today"`, `"yesterday"`, `"2 days ago"`,
 * `"1 week ago"` and so on, in the words of `timeAgo`.
 *
 * @param sharedOn the day in Atlantic time, as `YYYY-MM-DD` (what `shared_on` is read as).
 * @param now the present instant, from the clock.
 */
export function sharedDayAgo(sharedOn: string, now: Date): string {
  return timeAgo(new Date(`${sharedOn}${MIDDAY_UTC}`), now, DEFAULT_TIME_ZONE);
}
