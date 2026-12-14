/**
 * Every on-screen string of the help feature (F9, F10), and the ready-written messages a founder
 * sends from their own tool (spec 04 "Copied message"; ASSUMPTIONS G11).
 *
 * Wording the specs give is used verbatim, with the spec row beside it. Wording no spec gives is
 * in the second half of the file, under "Wording not in the drafts", and is plain on purpose.
 *
 * What this file never says (spec 04 M8, M9; spec 08 P14; G6; Laura 20 Nov, L2): that Volta
 * "can't read" a reply, "Shown only to the founder who asked", that anything is "end to end", and
 * the word "encrypted". None of it is true: the words are plain text that the helper, the founder
 * who asked and Volta staff can read, and the screen says exactly that.
 *
 * No logic beyond putting a value into a sentence. Safe to import from a Client Component: it
 * has no `server-only` line, and imports only types and one number from `@/lib/limits`.
 */

import { CALL_TIME_MAX_DAYS_AHEAD } from '@/lib/limits';

import type { DidTalkAnswer, HelpGivenOutcome, Weekday } from './types';

/**
 * Spec 04 M7; spec 08 table (b); G2; CONTRACTS position 30; Laura 20 Nov, L2: who sees a reply
 * and a call offer. One sentence, shown on both forms (`replyPrivacyLine`, `callPrivacyLine`).
 */
const SEEN_BY_LINE =
  "Seen by the founder who asked and by Volta's team. Not shown to other founders.";

/** The help feature's wording. */
export const helpCopy = {
  // -------------------------------------------------------------------------------------------
  // From the specs, verbatim
  // -------------------------------------------------------------------------------------------

  /** Spec 04 U3-H, U4-H: the screen title. */
  pageTitle: 'You said you can help',
  /** Spec 04 U3-H: the "Would help" line of the blocker card. */
  wouldHelp: (line: string): string => `Would help: ${line}`,
  /** Spec 03 B2: who posted a blocker that was shared without a name. */
  unnamedFounder: 'a founder (name not shared)',
  /** Spec 04 M13: "Mei Tanaka, Lumen Health". */
  nameAndCompany: (fullName: string, companyName: string): string => `${fullName}, ${companyName}`,
  /** Spec 03 B2: the pattern "[topic] · [founder]". */
  topicAndFounder: (topicName: string, founder: string): string => `${topicName} · ${founder}`,

  /** Spec 04 M1: the two choices, side by side. */
  choiceReply: 'Write a short reply',
  choiceCall: 'Offer a short call',

  /** Spec 04 M3: the hint that stays above the reply box. */
  replyHint: 'Share what you tried and what happened. A few lines is enough.',
  /** Spec 04 U3-H: the contact row's label and its control. */
  contactLabel: 'How they can reach you:',
  change: 'Change',
  /**
   * Spec 04 M7; spec 08 table (b); G2; CONTRACTS position 30; Laura 20 Nov, L2: the line on the
   * reply box. It names every reader: the founder who asked, and Volta's team.
   */
  replyPrivacyLine: SEEN_BY_LINE,
  /** Spec 04 U3-H: the reply's submit button. */
  sendReply: 'Send reply',

  /** Spec 04 U4-H: the call offer's heading, rows and submit button (C6). */
  callHeading: 'Offer a short call, about 30 minutes',
  howToBook: 'How to book:',
  howToTalk: 'How to talk:',
  optionalMark: '(optional)',
  /**
   * Spec 04 C7a, U4-H; CONTRACTS position 30 [reading, 23 Nov]: the call-offer form carries the
   * reply box's line, because staff read a call offer's details too (L2). The same sentence as
   * `replyPrivacyLine`, by definition.
   */
  callPrivacyLine: SEEN_BY_LINE,
  sendOffer: 'Send offer',

  /** Spec 04 U3-A: the two buttons under a reply, and the line under the card (M18). */
  thisHelped: 'This helped',
  talkMore: 'Talk more',
  talkMoreLine: (helperFirstName: string): string =>
    `Talk more shows you how to reach ${helperFirstName}. ${helperFirstName} will see your name and company.`,

  /** Spec 07 table (b); CONTRACTS position 29: the hand-off panel's buttons. */
  messageOnSlack: 'Message on Slack',
  emailHelper: (helperFirstName: string): string => `Email ${helperFirstName}`,
  copy: 'Copy',
  /** Spec 07 table (b): the hand-off promise (a leaning; shown as proposed). */
  handOffPromise:
    "From here you're talking on Slack or email, not in the Founder OS. We don't see or keep any of it. Messages in Volta's Slack follow Slack's own rules for that workspace.",

  /** Spec 04 U4-A: the offer card's first line (C6). */
  canTalk: (fullName: string, companyName: string): string =>
    `${fullName}, ${companyName} can talk for about 30 minutes.`,
  /** Spec 04 U4-A: the helper's optional line, in quotation marks. */
  quoted: (line: string): string => `“${line}”`,
  bookATime: 'Book a time',
  noneOfTheseWork: 'None of these work',
  /** Spec 04 C10: shown before the asker acts. */
  bookingTells: (helperFirstName: string): string =>
    `Booking tells ${helperFirstName} your name and company.`,

  /** Spec 04 C21, C23: the one question and its four answers. */
  didYouTalk: (helperFirstName: string): string => `Did you and ${helperFirstName} talk?`,
  didTalkAnswers: {
    yes_it_helped: 'Yes, it helped',
    yes: 'Yes',
    not_yet: 'Not yet',
    did_not_happen: "It didn't happen",
  } satisfies Readonly<Record<DidTalkAnswer, string>>,

  /** Spec 08 table (b); G5: the two deletion dates. */
  deletion: (keptDaysAfterClose: number, backupRetentionDays: number): string =>
    `Deleted from the OS ${keptDaysAfterClose} days after this blocker closes. Backup copies are gone within ${backupRetentionDays} days after that.`,

  // -------------------------------------------------------------------------------------------
  // Wording not in the drafts
  // -------------------------------------------------------------------------------------------

  /** A request that never reached the server (offline, the server restarting). */
  requestFailed: 'That did not go through. Please check your connection and try again.',

  /** The helper's page: the way back, and what a closed blocker says. */
  backToNetwork: 'Back to the Founders Circle',
  blockerClosed: 'This blocker has closed. Nothing more can be sent on it.',
  /** Names the two choices for a screen reader. */
  choiceLegend: 'How do you want to help?',

  /** The reply form. */
  replyLabel: 'Your reply',
  sending: 'Sending…',
  replySent: 'Your reply was sent.',

  /**
   * "How they can reach you": the value, and the fields behind "Change". With an empty email box
   * the value is the name and company alone (`nameAndCompany`).
   */
  contactValue: (fullName: string, companyName: string, email: string): string =>
    `${fullName}, ${companyName} · ${email}`,
  contactWithSlack: 'They also get a “Message on Slack” button.',
  /**
   * The owner's change of 11 Dec: sharing an email address or a Slack member ID with an answer
   * is the helper's choice. The first line is always shown under the label; the second takes the
   * place of the Slack note when both boxes are empty.
   */
  contactOptionalLine: 'Optional. Leave your email or Slack empty and it is not shared.',
  contactNothingShared: 'Nothing is shared: they cannot message you about this.',
  emailLabel: 'Email address',
  slackMemberIdLabel: 'Slack member ID',
  /** G18; spec 07 G3: where a founder finds their own member ID. */
  slackMemberIdHint: 'In Slack, open your profile, choose More, then “Copy member ID”.',

  /**
   * The call-offer form (the owner's change of 27 Nov): three time boxes and the booking link,
   * all optional; a time is picked, not typed. "Send offer" waits for one of them.
   */
  bookingLinkLabel: 'Booking link',
  timeLabel: (position: number): string => `Time ${position}`,
  timesLegend: 'Up to three times that suit you',
  /** What an empty time box says. */
  pickATime: 'Pick a date or day',
  /** The small × beside a filled time box, and its name for a screen reader. */
  clearMark: '×',
  clearTime: (position: number): string => `Clear time ${position}`,
  /** Under "Send offer" while it cannot be pressed. */
  sendNeedsAWayToBook: 'Pick a time or add a booking link to send.',
  offerSent: 'Your call offer was sent.',

  /** The picker that opens under a time box. */
  timeKindLegend: 'A date or a day of the week',
  aDate: 'A date',
  aDayOfTheWeek: 'A day of the week',
  /** The calendar's two arrows, and their names for a screen reader. */
  previousMonthMark: '‹',
  nextMonthMark: '›',
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  /** The calendar's caption: "December 2026". */
  monthAndYear: (month: string, year: number): string => `${month} ${year}`,
  /** A day's button in the calendar, read out in full: "Tuesday 1 December". */
  calendarDay: (weekday: string, day: number, month: string): string =>
    `${weekday} ${day} ${month}`,
  weekdaysLegend: 'Day of the week',
  fromLabel: 'From',
  toLabel: 'To',
  /** The empty first choice of "From" and "To". */
  noClockTime: 'Choose',
  done: 'Done',
  cancel: 'Cancel',

  /**
   * How a picked time is written, on the time box and on the saved offer (`offered-times.ts`):
   * "Tue 1 Dec, 10:00–11:00 am", "Mondays, 2:00–3:30 pm", "11:30 am–12:30 pm". A 12-hour clock,
   * an en dash, no year and no time zone (G8).
   */
  weekdayNames: {
    monday: 'Monday',
    tuesday: 'Tuesday',
    wednesday: 'Wednesday',
    thursday: 'Thursday',
    friday: 'Friday',
    saturday: 'Saturday',
    sunday: 'Sunday',
  } satisfies Readonly<Record<Weekday, string>>,
  weekdayShortNames: {
    monday: 'Mon',
    tuesday: 'Tue',
    wednesday: 'Wed',
    thursday: 'Thu',
    friday: 'Fri',
    saturday: 'Sat',
    sunday: 'Sun',
  } satisfies Readonly<Record<Weekday, string>>,
  weekdayPluralNames: {
    monday: 'Mondays',
    tuesday: 'Tuesdays',
    wednesday: 'Wednesdays',
    thursday: 'Thursdays',
    friday: 'Fridays',
    saturday: 'Saturdays',
    sunday: 'Sundays',
  } satisfies Readonly<Record<Weekday, string>>,
  /** January first. */
  monthNames: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  /** January first. */
  monthShortNames: [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ],
  am: 'am',
  pm: 'pm',
  /** "7:00", "12:30": the hour on a 12-hour clock and the two-digit minute. */
  clockTime: (hour: number, minute: string): string => `${hour}:${minute}`,
  /** "7:00 am". */
  clockTimeWithPeriod: (time: string, period: string): string => `${time} ${period}`,
  /** Both ends on the same side of noon: "10:00–11:00 am". */
  clockRangeSameHalf: (from: string, to: string, period: string): string =>
    `${from}–${to} ${period}`,
  /** The two ends either side of noon: "11:30 am–12:30 pm". */
  clockRangeAcrossNoon: (from: string, to: string): string => `${from}–${to}`,
  /** "Tue 1 Dec, 10:00–11:00 am". */
  offeredDate: (weekday: string, day: number, month: string, span: string): string =>
    `${weekday} ${day} ${month}, ${span}`,
  /** "Mondays, 2:00–3:30 pm". */
  offeredWeekday: (weekdays: string, span: string): string => `${weekdays}, ${span}`,

  /**
   * G13: who asked, once the helper may know. Spec 03 B1 gives "Asked by: a founder (name not
   * shared)" and no format for a name; this follows it.
   */
  askedBy: (fullName: string, companyName: string): string =>
    `Asked by: ${fullName}, ${companyName}`,

  /** What the helper sees again after sending (G2). */
  yourReply: 'Your reply',
  yourCallOffer: 'Your call offer',
  sentOn: (date: string): string => `Sent ${date}`,
  replyThanked: 'The founder who asked said this helped.',
  callThanked: 'The founder who asked said the call helped.',
  talkMoreTapped: 'The founder who asked wants to talk more.',
  bookingTapped: 'The founder who asked tapped to book.',
  /** The offered times, on one line, in the helper's order and exactly as saved (G8). */
  typedTimesList: (times: readonly string[]): string => times.join(' · '),

  /**
   * A text that is no longer there (spec 08 P2), and a reply on record with no words although
   * none were deleted (`HelpText` of kind `missing`: it should not happen).
   */
  textDeleted: (date: string): string => `Deleted on ${date}.`,
  textMissing: 'The words of this message are missing.',

  /** The asker's panel. */
  repliesHeading: 'Replies',
  /**
   * The owner's change of 11 Dec: in place of "Talk more" under a reply, and of the time buttons
   * of a call offer, when the helper shared no contact details that can be used.
   */
  noContactShared: (helperFirstName: string): string =>
    `${helperFirstName} did not share contact details.`,
  callOffersHeading: 'Call offers',
  helpedDone: (helperFirstName: string): string => `You told ${helperFirstName} this helped.`,
  handOffHeading: (helperFirstName: string): string => `How to reach ${helperFirstName}`,
  handOffName: 'Name',
  handOffAddress: 'Email address',
  handOffMessage: 'Message',
  /** What a "Copy" button of the hand-off panel answers with, beside the button. */
  copied: 'Copied',
  copyFailed: 'Could not copy. Select the text and copy it yourself.',
  slackCopied: 'Message copied. Paste it in Slack and press send.',
  slackCopyFailed: 'Could not copy the message. Copy it below, then paste it in Slack.',
  emailOpened: 'Your email app should open with the message ready. Press send there.',
  didTalkAnswered: (answer: string): string => `You answered: ${answer}`,
  saving: 'Saving…',

  /** What a co-founder of the asker sees: the fact, never the words (G15). */
  replied: (fullName: string, companyName: string, date: string): string =>
    `${fullName}, ${companyName} replied on ${date}.`,
  offeredCall: (fullName: string, companyName: string, date: string): string =>
    `${fullName}, ${companyName} offered a call on ${date}.`,

  /**
   * "Help you've given" (Preksha, 30 Nov; G19): the helper's own list of the replies and call
   * offers they sent. The way back reuses `backToNetwork`; "Your reply" and "Your call offer"
   * are the labels above.
   */
  helpGivenTitle: "Help you've given",
  helpGivenLead: 'The replies and call offers you sent to other founders, newest first.',
  helpGivenEmpty: "You haven't sent a reply or a call offer yet.",
  helpGivenEmptyDetail:
    'When you reply to a blocker or offer a call from “How can I help?”, it shows here.',
  /** "Sent today", "Sent 2 days ago". `ago` comes from `timeAgo`. */
  sentAgo: (ago: string): string => `Sent ${ago}`,
  /** The link to a blocker's help page, shown while the blocker is open. */
  openHelpPage: 'Open',
  /** What a screen reader hears for "Open": which blocker it opens. */
  openHelpPageLabel: (headline: string): string => `Open “${headline}”`,
} as const;

// Wording not in the drafts (G19): the outcome line of each entry on "Help you've given".
/** Where one reply or call offer stands, as the helper's own list says it. */
export const HELP_GIVEN_OUTCOME_LABELS = {
  helped: 'It helped',
  still_open: 'Still open',
  closed: 'Closed',
} as const satisfies Readonly<Record<HelpGivenOutcome, string>>;

/**
 * The messages a founder sends from their own email or Slack (spec 04 C13 to C16; spec 07 A2.5,
 * A2.6). Nothing here is sent by us.
 */
export const handOffMessages = {
  /**
   * Spec 04 "Copied message": "Hi Mei, Tuesday at 2 pm works for me. Sam, Brightwater AI."
   *
   * @param time the time exactly as the helper typed it (G8).
   */
  timeWorks: (
    helperFirstName: string,
    time: string,
    askerFirstName: string,
    askerCompanyName: string,
  ): string =>
    `Hi ${helperFirstName}, ${time} works for me. ${askerFirstName}, ${askerCompanyName}.`,

  // Wording not in the drafts: spec 04 G6 says only "the same message without a time".
  /** "None of these work": the same message without a time (spec 04 C15). */
  noTimeWorks: (
    helperFirstName: string,
    askerFirstName: string,
    askerCompanyName: string,
  ): string =>
    `Hi ${helperFirstName}, none of those times work for me. Could we find another? ${askerFirstName}, ${askerCompanyName}.`,

  // Wording not in the drafts (G11): the specs give no message for "Talk more".
  /** The opening line after "Talk more". */
  talkMore: (helperFirstName: string, askerFirstName: string, askerCompanyName: string): string =>
    `Hi ${helperFirstName}, thanks for your reply on the Founders Circle. Could we talk more about it? ${askerFirstName}, ${askerCompanyName}.`,

  // Wording not in the drafts (G11; spec 07 D4.4: "Subject text NOT STATED").
  /** The email subject after "Talk more". */
  talkMoreSubject: 'Your reply on the Founders Circle',
  /** The email subject for a call. */
  callSubject: 'A call about my blocker on the Founders Circle',
} as const;

// Wording not in the drafts: the specs give no sentence for a refused request (spec 08, table
// (b)). Each is safe to show as it is: no blocker text, no reply text, no name, no address.
/** What a founder is told when the help feature refuses something, by reason. */
export const helpErrorMessages = {
  blocker_not_open_for_help: 'This blocker is not open for help any more.',
  cannot_help_own_company: 'This is one of your own company’s blockers.',
  helper_contact_details_missing: 'Add an email address in Settings before you send help.',
  help_text_closed: 'This blocker has closed, so nothing more can be sent on it.',
  already_replied: 'You have already replied to this blocker.',
  already_offered_call: 'You have already offered a call on this blocker.',
  help_id_taken: 'That could not be sent. Please reload the page and try again.',
  reply_empty: 'Write a few lines before you send.',
  reply_too_long: 'Your reply is too long. A few lines is enough.',
  call_needs_a_way_to_book: 'Pick a time or add a booking link.',
  call_time_date_invalid: 'One of the dates is not a real date. Pick it again.',
  call_time_date_past: 'One of the dates has passed. Pick today or a later date.',
  call_time_date_too_far: `One of the dates is more than ${CALL_TIME_MAX_DAYS_AHEAD} days away. Pick an earlier date.`,
  call_time_off_grid:
    'Times are on the hour or half hour, from 7:00 am to 9:00 pm. Pick the time again.',
  call_time_ends_before_it_starts: 'One of the times ends before it starts. Pick a later “To”.',
  call_times_need_contact:
    'To offer times, share your email or Slack: the founder confirms a time by message. Or send only a booking link.',
  booking_url_invalid: 'The booking link must start with http:// or https://.',
  booking_tap_needed: 'Pick a time or tap “Book a time” first.',
  did_you_talk_closed: 'This blocker has closed, so the question is closed too.',
  reply_not_found: 'That reply could not be found.',
  reply_has_no_contact: 'This founder did not share contact details with their reply.',
  call_offer_not_found: 'That call offer could not be found.',
  blocker_not_found: 'That blocker could not be found.',
  staff_only: 'This is for Volta staff only.',
  not_allowed: 'You cannot do that.',
  invalid_input: 'Some of what was sent could not be used. Please check it and try again.',
} as const;

/** A reason the help feature refuses a request with. */
export type HelpErrorReason = keyof typeof helpErrorMessages;
