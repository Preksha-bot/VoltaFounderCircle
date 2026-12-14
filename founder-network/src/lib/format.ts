/**
 * Small display helpers: dates, months, "how long ago", plurals and first names.
 *
 * All of them are pure. None reads the clock: a caller that needs "now" takes it from
 * `ctx.clock.now()` and passes it in (phase2-code-standards, section 2), so the same input always
 * gives the same text and the prototype's movable clock is respected.
 *
 * Dates are shown in Atlantic time by default, because the residency is in Halifax and the
 * weekly email is timed in Atlantic time (spec 01, E-7).
 */

import { MS_PER_DAY } from './clock';

/** The time zone dates are shown in unless a caller says otherwise. */
export const DEFAULT_TIME_ZONE = 'America/Halifax';

/** The locale used for month names and relative-time wording. */
const LOCALE = 'en-US';

/** The year, month (1 to 12) and day of an instant, as read on a calendar in a time zone. */
interface CalendarDay {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/**
 * Formatters already built, by time zone and options. Building an `Intl` formatter is the slow
 * part of formatting, and a list of n rows asked for n of them: now each kind is built once per
 * process (O(1) instead of O(n) constructions). A formatter holds no state between calls.
 */
const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();

/** Returns the date formatter for a time zone and a set of options, building it on first use. */
function dateFormatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  let formatter = dateFormatters.get(key);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat(LOCALE, { ...options, timeZone });
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

/** Returns the "… ago" formatter for one way of writing numbers, building it on first use. */
function relativeFormatter(numeric: 'auto' | 'always'): Intl.RelativeTimeFormat {
  let formatter = relativeFormatters.get(numeric);
  if (formatter === undefined) {
    formatter = new Intl.RelativeTimeFormat(LOCALE, { numeric });
    relativeFormatters.set(numeric, formatter);
  }
  return formatter;
}

/** Returns the named part of a formatted date, or throws if the formatter did not produce it. */
function partValue(parts: readonly Intl.DateTimeFormatPart[], type: string): string {
  const part = parts.find((candidate) => candidate.type === type);
  if (part === undefined) {
    throw new Error(`Date formatter returned no "${type}" part`);
  }
  return part.value;
}

/** Returns the calendar day an instant falls on in the given time zone. */
function calendarDay(date: Date, timeZone: string): CalendarDay {
  const parts = dateFormatter(timeZone, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  return {
    year: Number(partValue(parts, 'year')),
    month: Number(partValue(parts, 'month')),
    day: Number(partValue(parts, 'day')),
  };
}

/** Returns a whole-day count for a calendar day, so two of them can be subtracted. */
function dayNumber({ year, month, day }: CalendarDay): number {
  return Math.round(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/**
 * Formats an instant as a short date, day first: `"20 Nov 2026"`.
 *
 * The day is the one on the calendar in `timeZone`, so an instant late in the evening in Halifax
 * shows that evening's date even though it is already the next day in UTC.
 */
export function formatDate(date: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  const parts = dateFormatter(timeZone, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).formatToParts(date);
  return `${partValue(parts, 'day')} ${partValue(parts, 'month')} ${partValue(parts, 'year')}`;
}

/**
 * Formats an instant as the short name of its month: `"Oct"`. For lines such as
 * "(since Oct)" on a blocker that is still open (spec 02, B1).
 */
export function formatShortMonth(date: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  return dateFormatter(timeZone, { month: 'short' }).format(date);
}

/**
 * Formats a month written as `YYYY-MM` (how a monthly update's month is stored) as
 * `"November 2026"`.
 *
 * @throws RangeError when the input is not a `YYYY-MM` month. That is a bug in the caller, not
 * something a founder can cause.
 */
export function formatMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const year = Number(match?.[1]);
  const monthNumber = Number(match?.[2]);
  if (match === null || monthNumber < 1 || monthNumber > 12) {
    throw new RangeError(`Expected a month written as YYYY-MM, got "${month}"`);
  }
  // A month has no time zone: build it in UTC and read it back in UTC.
  return dateFormatter('UTC', { month: 'long', year: 'numeric' }).format(
    new Date(Date.UTC(year, monthNumber - 1, 1)),
  );
}

/**
 * Says how long before `now` an instant was, in whole calendar units:
 * `"today"`, `"yesterday"`, `"2 days ago"`, `"1 week ago"`, `"3 weeks ago"`, `"2 months ago"`,
 * `"1 year ago"`.
 *
 * Days are counted on the calendar in `timeZone`, not in 24-hour blocks, so something shared at
 * 11 pm reads "yesterday" at 8 am the next morning. Weeks start at 7 days, months at 30 days
 * (a month is counted as 30 days) and years at 365 days. An instant after `now` reads "today".
 */
export function timeAgo(from: Date, now: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  const days = Math.max(
    0,
    dayNumber(calendarDay(now, timeZone)) - dayNumber(calendarDay(from, timeZone)),
  );
  if (days < 7) {
    // `numeric: 'auto'` gives "today" and "yesterday" for 0 and 1.
    return relativeFormatter('auto').format(-days, 'day');
  }
  const counted = relativeFormatter('always');
  if (days < 30) {
    return counted.format(-Math.floor(days / 7), 'week');
  }
  if (days < 365) {
    return counted.format(-Math.floor(days / 30), 'month');
  }
  return counted.format(-Math.floor(days / 365), 'year');
}

/**
 * Picks the singular or the plural word for a count: `pluralise(1, 'reply', 'replies')` is
 * `"reply"` and `pluralise(2, 'reply', 'replies')` is `"replies"`. Zero takes the plural.
 *
 * It returns the word only, not the number, so the caller decides how the count is written:
 * `` `${count} ${pluralise(count, 'reply', 'replies')}` ``.
 */
export function pluralise(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

/**
 * Returns the first name from a full name: `"Mei Tanaka"` gives `"Mei"`. Used where the drafts
 * address someone by first name ("Message Mei on Slack", "Hi Mei, ...").
 *
 * The name is split at the first run of spaces and returned as written; an empty or blank name
 * gives an empty string.
 */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? '';
}

/** Every run of spaces, line breaks and control characters, Unicode's own line breaks included. */
const WHITE_SPACE_AND_CONTROLS = /[\s\p{Cc}]+/gu;

/**
 * Writes a text on one line: every run of spaces, line breaks and control characters becomes one
 * space, and the ends are trimmed.
 *
 * For a person's own words (a headline, a "Would help" line, a name, a topic's name) on their
 * way into a plain-text email. There a line break would let one person's words write a line of
 * their own into an email to somebody else, for example a line that reads like one of our links.
 */
export function onOneLine(text: string): string {
  return text.replace(WHITE_SPACE_AND_CONTROLS, ' ').trim();
}
