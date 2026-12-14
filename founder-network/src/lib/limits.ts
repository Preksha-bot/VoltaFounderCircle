/**
 * Every length limit and cap of the Founders Circle, in one place.
 *
 * The drafts state the caps but no length limits, so the limits are the positions taken in
 * `phase2-build-kit/ASSUMPTIONS.md` (B8). The database enforces the same numbers with `check`
 * constraints (`docs/database.md`, section 9); a Zod schema or a `maxLength` on a text box uses
 * the constant here so the screen, the server and the database never disagree.
 *
 * Lengths are in characters. The database counts characters (`char_length`), JavaScript's
 * `.length` counts UTF-16 units, so for text with emoji the server is slightly stricter than the
 * database and never looser.
 */

// ---------------------------------------------------------------------------------------------
// Length limits (B8)
// ---------------------------------------------------------------------------------------------

/** B8: the longest blocker a founder can type, and the longest wording kept on a card. */
export const MAX_BLOCKER_TEXT_LENGTH = 2000;

/** B8: the longest headline on a preview card. */
export const MAX_HEADLINE_LENGTH = 120;

/** B8: the longest optional "Would help" line (B3). */
export const MAX_WOULD_HELP_LENGTH = 200;

/** B8: the longest optional "What helped?" line. */
export const MAX_WHAT_HELPED_LENGTH = 500;

/** B8: the longest reply, about five lines (spec 08 P1). `reply_texts_text_length`. */
export const MAX_REPLY_LENGTH = 600;

/** The longest broad or specific topic name (`topics_broad_name_length`, D2). */
export const MAX_TOPIC_NAME_LENGTH = 80;

/** The longest one-line example of a topic (`topics_example_length`). */
export const MAX_TOPIC_EXAMPLE_LENGTH = 200;

/** The longest booking or video link (`…_is_a_web_link` constraints). */
export const MAX_WEB_LINK_LENGTH = 500;

// ---------------------------------------------------------------------------------------------
// The times on a call offer (G8; the owner's change of 27 Nov: times are picked, not typed)
// ---------------------------------------------------------------------------------------------

/**
 * G8: the most times a call offer can carry (`call_offer_details_typed_times_are_few_and_short`).
 * One is enough, and none is needed when the offer has a booking link
 * (`call_offer_details_has_a_way_to_book`, migration 0014).
 */
export const MAX_TYPED_TIMES = 3;

/** The furthest ahead a picked date can be: this many days after today, in Atlantic time. */
export const CALL_TIME_MAX_DAYS_AHEAD = 60;

/** The earliest time of day a picked time can start, in minutes after midnight: 7:00 am. */
export const CALL_TIME_EARLIEST_MINUTE = 7 * 60;

/** The latest time of day a picked time can end, in minutes after midnight: 9:00 pm. */
export const CALL_TIME_LATEST_MINUTE = 21 * 60;

/** A picked time starts and ends on this grid, in minutes: the half hour. */
export const CALL_TIME_STEP_MINUTES = 30;

// ---------------------------------------------------------------------------------------------
// Caps
// ---------------------------------------------------------------------------------------------

/** B10: a company can have this many open blockers at once. Only Volta blockers count too. */
export const MAX_OPEN_BLOCKERS_PER_COMPANY = 4;

/**
 * E2: a helper is sent at most this many asks in one calendar month (Atlantic time). One
 * setting: Laura's own words were "one to two" (Laura 20 Nov), so it can drop to 1.
 */
export const MAX_ASKS_PER_HELPER_PER_MONTH = 2;

/**
 * E13 (Preksha, 30 Nov): one weekly email carries at most this many asks for one founder, so no
 * single email feels like a list of chores. With the cap of 2 a month above it cannot bite today;
 * it keeps holding if that cap is ever raised. A founder gets one weekly email (one ISO week), so
 * "per email" is "per week".
 */
export const MAX_ASKS_PER_HELPER_PER_WEEK = 2;

/**
 * E1 (Laura 20 Nov, L3; kept on 30 Nov after the simulation in `docs/weekly-asks.md`): one weekly
 * run sends at most this many new asks about one blocker. The asks go out one at a time: the
 * best match first, and the next founder only at a later run, and only while nobody has taken the
 * blocker up. So two founders are never asked about one blocker in the same week, and two
 * "I can help"s from the same week cannot happen.
 */
export const MAX_NEW_ASKS_PER_BLOCKER_PER_RUN = 1;

/**
 * E4 (Laura 20 Nov, L3): at most this many founders are asked about one blocker in one calendar
 * month (Atlantic time, counted on the asks' dates as E2 is). After them nobody else is asked
 * about it that month; a blocker still open the next month can be asked about again, and a
 * founder already asked about it is never asked twice.
 */
export const MAX_ASKS_PER_BLOCKER_PER_MONTH = 2;

/**
 * I7: the weekly summary for Volta staff lists at most this many blockers open 30 days or more,
 * oldest first, and says how many more are on the dashboard.
 */
export const STAFF_SUMMARY_MAX_BLOCKERS_LISTED = 20;

// ---------------------------------------------------------------------------------------------
// Periods, in days
// ---------------------------------------------------------------------------------------------

/** Spec 08 P2: a reply's text and a call offer's details are deleted this long after close. */
export const REPLY_TEXT_KEPT_DAYS_AFTER_CLOSE = 30;

/** I2: Volta staff are told about a blocker once it has been open this long. */
export const BLOCKER_FLAG_AFTER_DAYS = 30;

/** H3: a no-login answer link in the digest works this long after the digest was sent. */
export const ANSWER_LINK_VALID_DAYS = 14;

/** H3: the no-login "Stop these emails" link works this long (spec 07 A3.10 asks for 60 or more). */
export const STOP_LINK_VALID_DAYS = 90;

/** I7: "the last 7 days" of the weekly summary for Volta staff, counted back from its run. */
export const STAFF_SUMMARY_PERIOD_DAYS = 7;

// ---------------------------------------------------------------------------------------------
// Periods, in calendar months
// ---------------------------------------------------------------------------------------------

/**
 * B19 (Preksha, 11 Dec): a closed blocker stays on the founder's "Past blockers" page for this
 * many calendar months after it closed. A blocker closed as "No longer a priority" is then
 * deleted by the daily clean-up; one closed as solved, with or without a founder's help, is kept
 * in the database for good and only leaves the page. An open blocker is never closed or deleted
 * by the clock.
 */
export const CLOSED_BLOCKER_KEPT_MONTHS = 6;
