/**
 * The times a helper offers on a call, worked out with no clock and no database (spec 04 C3, C12;
 * ASSUMPTIONS G8; the owner's change of 27 Nov: times are picked, not typed).
 *
 * - The grid a span of time starts and ends on: the half hours from 7:00 am to 9:00 pm.
 * - Calendar days written `YYYY-MM-DD`: whether one is real, adding days, its day of the week,
 *   which days can be offered (today to 60 days after it), and the weeks of a month for the
 *   calendar, Monday first.
 * - The label a time is saved and shown as: "Tue 1 Dec, 10:00–11:00 am", "Mondays, 2:00–3:30
 *   pm", "11:30 am–12:30 pm" across noon. ONE formatter, used by the time box in the browser and
 *   by the server before it saves, so the box shows exactly what the asker will see.
 * - A time while it is being picked, and whether it is complete.
 *
 * Pure and client-safe: no `server-only` line, and no clock is read. "Today" is always passed in:
 * the server takes it from `ctx.clock.now()` (`atlanticDayOf`) and the page hands it to the form,
 * because the prototype's clock can differ from the browser's.
 */

import { MS_PER_DAY } from '@/lib/clock';
import { DEFAULT_TIME_ZONE } from '@/lib/format';
import {
  CALL_TIME_EARLIEST_MINUTE,
  CALL_TIME_LATEST_MINUTE,
  CALL_TIME_MAX_DAYS_AHEAD,
  CALL_TIME_STEP_MINUTES,
} from '@/lib/limits';

import { helpCopy } from './copy';
import type { OfferedTime, Weekday } from './types';

/** The seven days, Monday first: the calendar's columns and the order of the weekday buttons. */
export const WEEKDAYS: readonly Weekday[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const MINUTES_PER_HOUR = 60;
const HOURS_PER_HALF_DAY = 12;
const DAYS_PER_WEEK = 7;
const MONTHS_PER_YEAR = 12;

// ---------------------------------------------------------------------------------------------
// Clock times: `HH:MM`
// ---------------------------------------------------------------------------------------------

/** Writes minutes after midnight as `HH:MM`. */
function toClockTime(minutes: number): string {
  const hours = String(Math.floor(minutes / MINUTES_PER_HOUR)).padStart(2, '0');
  return `${hours}:${String(minutes % MINUTES_PER_HOUR).padStart(2, '0')}`;
}

/** Every time on the grid, earliest first: `07:00`, `07:30`, …, `21:00`. */
export const CALL_CLOCK_TIMES: readonly string[] = Array.from(
  { length: (CALL_TIME_LATEST_MINUTE - CALL_TIME_EARLIEST_MINUTE) / CALL_TIME_STEP_MINUTES + 1 },
  (_, index) => toClockTime(CALL_TIME_EARLIEST_MINUTE + index * CALL_TIME_STEP_MINUTES),
);

/** The times a span can start at: every time on the grid but the last. */
export const START_TIMES: readonly string[] = CALL_CLOCK_TIMES.slice(0, -1);

/**
 * True when an `HH:MM` time is on the grid: on the hour or half hour, from 07:00 to 21:00.
 * `7:00` (no leading zero) and `07:15` are not.
 */
export function isOnTheGrid(clockTime: string): boolean {
  return CALL_CLOCK_TIMES.includes(clockTime);
}

/**
 * True when a span ends after it starts. Both ends are grid times, written `HH:MM` with leading
 * zeros, so they compare as text.
 */
export function endsAfterItStarts(from: string, to: string): boolean {
  return to > from;
}

/**
 * The times a span starting at `from` can end at: every later grid time. With no start yet,
 * every grid time but the first.
 */
export function endTimesAfter(from: string | null): readonly string[] {
  if (from === null) return CALL_CLOCK_TIMES.slice(1);
  return CALL_CLOCK_TIMES.filter((time) => endsAfterItStarts(from, time));
}

/** The hours and minutes of an `HH:MM` time. A value that is not one is a bug in the caller. */
function clockParts(clockTime: string): { readonly hours: number; readonly minutes: string } {
  const match = /^(\d{2}):(\d{2})$/.exec(clockTime);
  if (match?.[1] === undefined || match[2] === undefined) {
    throw new RangeError('Expected a time written as HH:MM.');
  }
  return { hours: Number(match[1]), minutes: match[2] };
}

/** "am" before noon, "pm" from noon on. */
function periodOf(hours: number): string {
  return hours < HOURS_PER_HALF_DAY ? helpCopy.am : helpCopy.pm;
}

/** "7:00", "12:30", "9:00": the hour on a 12-hour clock, without am or pm. */
function twelveHourTime(clockTime: string): string {
  const { hours, minutes } = clockParts(clockTime);
  const hourOnTheDial = hours % HOURS_PER_HALF_DAY;
  return helpCopy.clockTime(hourOnTheDial === 0 ? HOURS_PER_HALF_DAY : hourOnTheDial, minutes);
}

/** Writes an `HH:MM` time on a 12-hour clock: `13:30` is "1:30 pm", `12:00` is "12:00 pm". */
export function formatClockTime(clockTime: string): string {
  return helpCopy.clockTimeWithPeriod(
    twelveHourTime(clockTime),
    periodOf(clockParts(clockTime).hours),
  );
}

/**
 * Writes a span of time: "10:00–11:00 am" when both ends are on the same side of noon, and
 * "11:30 am–12:30 pm" when they are not.
 */
export function formatClockRange(from: string, to: string): string {
  const fromPeriod = periodOf(clockParts(from).hours);
  const toPeriod = periodOf(clockParts(to).hours);
  if (fromPeriod === toPeriod) {
    return helpCopy.clockRangeSameHalf(twelveHourTime(from), twelveHourTime(to), toPeriod);
  }
  return helpCopy.clockRangeAcrossNoon(formatClockTime(from), formatClockTime(to));
}

// ---------------------------------------------------------------------------------------------
// Calendar days: `YYYY-MM-DD`, and months: `YYYY-MM`
// ---------------------------------------------------------------------------------------------

/** A day on the calendar, by its numbers. `month` is 1 to 12. */
interface DayParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** The numbers of a `YYYY-MM-DD` day, or null when it is not written so or is not a real day. */
function dayPartsOrNull(day: string): DayParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return null;
  const parts = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const isReal =
    date.getUTCFullYear() === parts.year &&
    date.getUTCMonth() === parts.month - 1 &&
    date.getUTCDate() === parts.day;
  return isReal ? parts : null;
}

/** The numbers of a day that must be real. One that is not is a bug in the caller. */
function dayParts(day: string): DayParts {
  const parts = dayPartsOrNull(day);
  if (parts === null) throw new RangeError('Expected a real day written as YYYY-MM-DD.');
  return parts;
}

/** A day as a count of days since 1 January 1970, so days can be added. */
function dayNumber({ year, month, day }: DayParts): number {
  return Math.round(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/** Writes a day's numbers as `YYYY-MM-DD`. */
function writeDay({ year, month, day }: DayParts): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The day a count of days since 1 January 1970 falls on. */
function dayFromNumber(count: number): DayParts {
  const date = new Date(count * MS_PER_DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** True when a text is a real calendar day written `YYYY-MM-DD`: `2026-02-30` is not. */
export function isRealDay(day: string): boolean {
  return dayPartsOrNull(day) !== null;
}

/** The day `count` days after `day` (before it, when negative). */
export function addDaysToDay(day: string, count: number): string {
  return writeDay(dayFromNumber(dayNumber(dayParts(day)) + count));
}

/** The last day a date can be offered for: 60 days after today. */
export function lastOfferableDay(today: string): string {
  return addDaysToDay(today, CALL_TIME_MAX_DAYS_AHEAD);
}

/** True when a date can be offered: a real day from today to 60 days after it. */
export function isOfferableDay(day: string, today: string): boolean {
  return isRealDay(day) && day >= today && day <= lastOfferableDay(today);
}

/** The day of the week a real day falls on. */
export function weekdayOf(day: string): Weekday {
  // Sunday is 0 for `getUTCDay`; the list starts on Monday.
  const sundayFirst = new Date(dayNumber(dayParts(day)) * MS_PER_DAY).getUTCDay();
  const weekday = WEEKDAYS[(sundayFirst + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK];
  if (weekday === undefined) throw new RangeError('A day of the week is out of range.');
  return weekday;
}

/** The day of the month of a real day: `2026-12-01` gives 1. */
export function dayOfMonth(day: string): number {
  return dayParts(day).day;
}

/** The name at a month's place in a list of twelve, January first. */
function nameOfMonth(names: readonly string[], month: number): string {
  const name = names[month - 1];
  if (name === undefined) throw new RangeError('A month is out of range.');
  return name;
}

/** The full name of a real day's month: `2026-12-01` gives "December". */
export function monthNameOf(day: string): string {
  return nameOfMonth(helpCopy.monthNames, dayParts(day).month);
}

/** The month a real day is in, as `YYYY-MM`. */
export function monthOfDay(day: string): string {
  return day.slice(0, 'YYYY-MM'.length);
}

/** The numbers of a `YYYY-MM` month. One that is not is a bug in the caller. */
function monthParts(month: string): { readonly year: number; readonly month: number } {
  const parts = dayParts(`${month}-01`);
  return { year: parts.year, month: parts.month };
}

/** The month `count` months after `month` (before it, when negative), as `YYYY-MM`. */
export function addMonths(month: string, count: number): string {
  const parts = monthParts(month);
  const index = parts.year * MONTHS_PER_YEAR + (parts.month - 1) + count;
  const year = Math.floor(index / MONTHS_PER_YEAR);
  return monthOfDay(writeDay({ year, month: (index % MONTHS_PER_YEAR) + 1, day: 1 }));
}

/** The calendar's caption for a `YYYY-MM` month: "December 2026". */
export function formatCalendarMonth(month: string): string {
  const parts = monthParts(month);
  return helpCopy.monthAndYear(nameOfMonth(helpCopy.monthNames, parts.month), parts.year);
}

/**
 * The weeks of a `YYYY-MM` month as the calendar shows them, Monday first: seven entries per
 * week, each a day `YYYY-MM-DD`, or null for a day of the month before or after.
 */
export function weeksOfMonth(month: string): readonly (readonly (string | null)[])[] {
  const first = `${month}-01`;
  const leadingBlanks = WEEKDAYS.indexOf(weekdayOf(first));
  const days: (string | null)[] = Array.from({ length: leadingBlanks }, () => null);
  for (let day = first; monthOfDay(day) === month; day = addDaysToDay(day, 1)) days.push(day);
  while (days.length % DAYS_PER_WEEK !== 0) days.push(null);
  return Array.from({ length: days.length / DAYS_PER_WEEK }, (_, week) =>
    days.slice(week * DAYS_PER_WEEK, (week + 1) * DAYS_PER_WEEK),
  );
}

/** Built once: constructing a formatter is the slow part. */
const atlanticDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: DEFAULT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The day an instant falls on in Atlantic time, as `YYYY-MM-DD`: "today" for the call-offer
 * form and its check, from `ctx.clock.now()`. `2026-12-01T02:00Z` is still 30 November in
 * Halifax.
 */
export function atlanticDayOf(instant: Date): string {
  const parts = atlanticDay.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find((candidate) => candidate.type === type)?.value;
    if (value === undefined) throw new Error('The day of an instant could not be read.');
    return value;
  };
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// ---------------------------------------------------------------------------------------------
// The label a time is saved and shown as
// ---------------------------------------------------------------------------------------------

/**
 * Writes an offered time as everyone is shown it: "Tue 1 Dec, 10:00–11:00 am" for a date,
 * "Mondays, 2:00–3:30 pm" for a day of the week. No year and no time zone (G8). Expects a time
 * that has passed the checks: a real day and two grid times.
 */
export function formatOfferedTime(time: OfferedTime): string {
  const span = formatClockRange(time.from, time.to);
  if (time.kind === 'weekday') {
    return helpCopy.offeredWeekday(helpCopy.weekdayPluralNames[time.weekday], span);
  }
  const { month, day } = dayParts(time.date);
  return helpCopy.offeredDate(
    helpCopy.weekdayShortNames[weekdayOf(time.date)],
    day,
    nameOfMonth(helpCopy.monthShortNames, month),
    span,
  );
}

// ---------------------------------------------------------------------------------------------
// A time while it is being picked
// ---------------------------------------------------------------------------------------------

/** A time in the picker: each part may still be missing. */
export interface OfferedTimeDraft {
  readonly kind: OfferedTime['kind'] | null;
  readonly date: string | null;
  readonly weekday: Weekday | null;
  readonly from: string | null;
  readonly to: string | null;
}

/**
 * What the picker starts from: the box's time when it has one. An empty box opens on "A date",
 * so the calendar shows at once (Preksha, 27 Nov: "the timing box should open a calendar"); "A
 * day of the week" is one tap away. Nothing else is picked.
 */
export function draftOf(time: OfferedTime | null): OfferedTimeDraft {
  return {
    kind: time?.kind ?? 'date',
    date: time?.kind === 'date' ? time.date : null,
    weekday: time?.kind === 'weekday' ? time.weekday : null,
    from: time?.from ?? null,
    to: time?.to ?? null,
  };
}

/**
 * Sets the start of the span. A start that leaves the end no longer after it clears the end, so
 * a span can never be backwards.
 */
export function withFrom(draft: OfferedTimeDraft, from: string | null): OfferedTimeDraft {
  const keepsTo = from !== null && draft.to !== null && endsAfterItStarts(from, draft.to);
  return { ...draft, from, to: keepsTo ? draft.to : null };
}

/**
 * The time a draft describes, once it is complete and would pass the server's checks: a date
 * that can be offered (or a day of the week), and two grid times with the end after the start.
 *
 * @returns null while anything is missing or wrong: "Done" stays off until then.
 */
export function completedTime(draft: OfferedTimeDraft, today: string): OfferedTime | null {
  const { from, to } = draft;
  if (from === null || to === null || !isOnTheGrid(from) || !isOnTheGrid(to)) return null;
  if (!endsAfterItStarts(from, to)) return null;
  if (draft.kind === 'date' && draft.date !== null && isOfferableDay(draft.date, today)) {
    return { kind: 'date', date: draft.date, from, to };
  }
  if (draft.kind === 'weekday' && draft.weekday !== null) {
    return { kind: 'weekday', weekday: draft.weekday, from, to };
  }
  return null;
}
