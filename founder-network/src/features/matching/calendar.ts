/**
 * The two calendar units matching counts in (F7; ASSUMPTIONS E2, E3).
 *
 * - A WEEK is the ISO week, Monday to Sunday, in UTC (E3): the unit of one run of asks (a blocker
 *   gets at most one new ask in it) and of one weekly digest.
 * - A MONTH is the calendar month in Atlantic time (E2): the unit of both caps, 2 asks per helper
 *   (E2) and 2 asks per blocker (E4; Laura 20 Nov, L3).
 *
 * Both are business rules, and both are used by other features (the digest's `digests_sent.week`,
 * the blockers feature's "has it had a status this month"), so they are worked out here and
 * nowhere else (`phase2-build-kit/CONTRACTS.md`, section 1).
 *
 * Pure: an instant in, a word out. No clock is read here.
 */

import { MS_PER_DAY } from '@/lib/clock';

const DAYS_PER_WEEK = 7;
/** ISO 8601: a week belongs to the year its Thursday falls in. Monday is day 1, Thursday day 4. */
const ISO_THURSDAY = 4;
const ISO_SUNDAY = 7;

/**
 * Atlantic time as Volta's founders keep it: Halifax, with daylight saving (spec 01 E-7 gives
 * the digest's hour "in winter" and "in summer").
 */
const ATLANTIC_TIME_ZONE = 'America/Halifax';

/** Built once: constructing a formatter is the slow part, formatting with it is not. */
const atlanticYearAndMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: ATLANTIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
});

/**
 * Names the ISO week (UTC) an instant falls in, as the database writes it: `2026-W47` (E3;
 * `docs/database.md`, section 3: `IYYY-"W"IW`). PURE.
 *
 * The one place a week is worked out. The digest feature uses it for `digests_sent.week`, so an
 * ask and the digest that carries it always agree on the week.
 *
 * @returns the ISO year, `-W`, and the two-digit ISO week. Around New Year the ISO year can
 *   differ from the calendar year: 1 January 2027 is in `2026-W53`.
 */
export function isoWeekOf(instant: Date): string {
  const thursday = new Date(
    Date.UTC(instant.getUTCFullYear(), instant.getUTCMonth(), instant.getUTCDate()),
  );
  // getUTCDay() counts Sunday as 0; ISO counts it as 7.
  const isoWeekday = thursday.getUTCDay() === 0 ? ISO_SUNDAY : thursday.getUTCDay();
  thursday.setUTCDate(thursday.getUTCDate() + ISO_THURSDAY - isoWeekday);

  const isoYear = thursday.getUTCFullYear();
  const daysIntoYear = (thursday.getTime() - Date.UTC(isoYear, 0, 1)) / MS_PER_DAY;
  const week = Math.floor(daysIntoYear / DAYS_PER_WEEK) + 1;
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

/**
 * Names the calendar month an instant falls in, in Atlantic time, as `YYYY-MM` (E2). PURE.
 *
 * The two caps of 2 asks a month, per helper (E2) and per blocker (E4), are counted on this month,
 * and so is "has this blocker had a status this month" in the blockers feature.
 *
 * @returns for example `2026-11`. An instant in the first hours of a month in UTC still belongs
 *   to the month before in Halifax: `2026-12-01T02:00Z` gives `2026-11`.
 */
export function atlanticMonthOf(instant: Date): string {
  const parts = atlanticYearAndMonth.formatToParts(instant);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  if (year === undefined || month === undefined) {
    // Intl refuses an invalid date itself and gives both parts for a valid one. This line is
    // what lets the compiler know that, without a cast.
    throw new Error('The month of an instant could not be read in Atlantic time.');
  }
  return `${year}-${month}`;
}
