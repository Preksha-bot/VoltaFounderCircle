/**
 * The weekly summary for Volta: one email a week, as a subject, a plain-text body and the same
 * content as HTML (F14; ASSUMPTIONS I7: Preksha, 11 Dec; spec 07 A3.12).
 *
 * Pure: plain facts in, three strings out. The weekly job finds the facts
 * (`./service/weekly-summary.ts`) and hands the result to the email connection.
 *
 * What it says, in this order. A part with nothing to say keeps its heading and says so in one
 * plain line, so the email always reads as a complete summary:
 * 1. Needs attention: every blocker open 30 days or more NOW, oldest first, each with its
 *    headline, its topic and how many days it has been open. The first 20 are listed
 *    (`STAFF_SUMMARY_MAX_BLOCKERS_LISTED`); one line says how many more are on the dashboard.
 * 2. The last 7 days: blockers posted, blockers closed by how they ended, blockers taken down,
 *    replies sent and call offers sent.
 * 3. Where things stand: the dashboard's main numbers, each under the name its tile has there.
 * 4. New topics waiting: every new topic waiting off the main list, with the headline of the
 *    blocker it came from, and one line with how many subtopics wait in the pile.
 * 5. One link, to the staff dashboard.
 *
 * What it never carries (CONTRACTS, position 20, as the flag email): who posted a blocker, a
 * founder's or a company's name, a blocker's description or original text, a word of a reply or
 * a call offer's details. A headline and a topic's name are written on one line and escaped in
 * the HTML (`./staff-email.ts`).
 *
 * Spec 07 A3.12: it is not a founder's email, so it has no footer, no stop link and no
 * unsubscribe header.
 */

import type { FinalStatus } from '@/features/blockers';
import { formatDate } from '@/lib/format';
import { STAFF_SUMMARY_MAX_BLOCKERS_LISTED, STAFF_SUMMARY_PERIOD_DAYS } from '@/lib/limits';

import type { BlockerCategory, BlockerCategoryCounts } from './blocker-categories';
import { staffCopy } from './copy';
import {
  blockerLineOf,
  layOutStaffEmail,
  newTopicLineOf,
  type StaffEmailBlocker,
  type StaffEmailNewTopic,
  type StaffEmailParts,
  type StaffEmailSection,
} from './staff-email';

/** What happened in the 7 days before the summary was written. Counts only. */
export interface LastDaysActivity {
  /** Blockers posted in those days, the ones taken down since included. */
  readonly blockersPosted: number;
  /** Blockers closed in those days, by how they ended. */
  readonly blockersClosed: Readonly<Record<FinalStatus, number>>;
  /** Blockers a founder or Volta staff took down in those days (B18). */
  readonly blockersTakenDown: number;
  readonly repliesSent: number;
  readonly callOffersSent: number;
}

/** Everything one weekly summary says. */
export interface WeeklySummaryContent {
  /** The moment the facts were read: `ctx.clock.now()`. */
  readonly asOf: Date;
  /** Every blocker open 30 days or more now, oldest first. */
  readonly blockersOpenTooLong: readonly StaffEmailBlocker[];
  readonly lastDays: LastDaysActivity;
  /** The numbers of the dashboard's tiles that count blockers, as they are now. */
  readonly standing: BlockerCategoryCounts;
  /** Every new topic waiting off the main list now, oldest first. */
  readonly newTopics: readonly StaffEmailNewTopic[];
  /** How many subtopics wait in the pile now. */
  readonly subtopicsInPile: number;
  /** The full address of `/staff/dashboard`. */
  readonly dashboardUrl: string;
}

const copy = staffCopy.weeklySummaryEmail;

/** The three ways a blocker closes, in the order the dashboard shows them. */
const FINAL_STATUSES = [
  'solved',
  'solved_with_help',
  'no_longer_priority',
] as const satisfies readonly FinalStatus[];

/** The tiles of open blockers and the tile of closed ones, in the order they stand on the page. */
const STANDING_CATEGORIES = [
  'open',
  'open_too_long',
  'open_without_help',
  'closed',
] as const satisfies readonly BlockerCategory[];

/** A part that has nothing to list: its heading, and one plain line that says so. */
function nothingToSay(heading: string, line: string): StaffEmailSection {
  return { heading, lines: [], notes: [line] };
}

function needsAttentionSection(blockers: readonly StaffEmailBlocker[]): StaffEmailSection {
  const heading = copy.needsAttentionHeading;
  if (blockers.length === 0) return nothingToSay(heading, copy.noBlockerOpenTooLong);
  const listed = blockers.slice(0, STAFF_SUMMARY_MAX_BLOCKERS_LISTED);
  const notListed = blockers.length - listed.length;
  return {
    heading,
    lines: listed.map(blockerLineOf),
    notes: notListed > 0 ? [copy.moreOnDashboard(notListed)] : [],
  };
}

function lastDaysSection(lastDays: LastDaysActivity): StaffEmailSection {
  const heading = copy.lastDaysHeading(STAFF_SUMMARY_PERIOD_DAYS);
  const numbers: readonly (readonly [label: string, count: number])[] = [
    [copy.blockersPosted, lastDays.blockersPosted],
    ...FINAL_STATUSES.map(
      (status) =>
        [copy.closedAs(staffCopy.statusLabels[status]), lastDays.blockersClosed[status]] as const,
    ),
    [copy.blockersTakenDown, lastDays.blockersTakenDown],
    [copy.repliesSent, lastDays.repliesSent],
    [copy.callOffersSent, lastDays.callOffersSent],
  ];
  if (numbers.every(([, count]) => count === 0)) {
    return nothingToSay(heading, copy.nothingInLastDays(STAFF_SUMMARY_PERIOD_DAYS));
  }
  return { heading, lines: numbers.map(([label, count]) => copy.countLine(label, count)) };
}

function standingSection(standing: BlockerCategoryCounts): StaffEmailSection {
  const heading = copy.standingHeading;
  if (standing.all === 0) return nothingToSay(heading, copy.noBlockers);
  return {
    heading,
    lines: [
      ...STANDING_CATEGORIES.map((category) =>
        copy.countLine(staffCopy.categoryLabels[category], standing[category]),
      ),
      ...FINAL_STATUSES.map((status) =>
        copy.countLine(copy.closedAs(staffCopy.categoryLabels[status]), standing[status]),
      ),
    ],
  };
}

function newTopicsSection(content: WeeklySummaryContent): StaffEmailSection {
  const { newTopics, subtopicsInPile } = content;
  return {
    heading: copy.newTopicsHeading,
    lines: newTopics.map(newTopicLineOf),
    notes: [
      ...(newTopics.length === 0 ? [copy.noNewTopics] : []),
      subtopicsInPile > 0
        ? staffCopy.flagEmail.subtopicPileLine(subtopicsInPile)
        : copy.noSubtopicsInPile,
    ],
  };
}

/**
 * Writes one weekly summary (I7; spec 07 A3.12).
 *
 * @returns the subject, the plain-text body and the same content as HTML, with every value
 *   escaped. Every part is there, whatever it has to say. Each headline and topic name is on one
 *   line, whatever it held. The day in the subject and the opening line is the one on the
 *   calendar in Atlantic time.
 */
export function buildWeeklySummaryEmail(content: WeeklySummaryContent): StaffEmailParts {
  const asOf = formatDate(content.asOf);
  return layOutStaffEmail({
    subject: copy.subject(asOf),
    intro: copy.intro(asOf),
    sections: [
      needsAttentionSection(content.blockersOpenTooLong),
      lastDaysSection(content.lastDays),
      standingSection(content.standing),
      newTopicsSection(content),
    ],
    dashboardLinkLabel: copy.dashboardLinkLabel,
    dashboardUrl: content.dashboardUrl,
  });
}
