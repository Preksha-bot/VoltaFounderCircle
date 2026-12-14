/**
 * The flag email: what Volta staff are told, as a subject, a plain-text body and the same content
 * as HTML (F14; spec 01 L-2; spec 02 A4.11; spec 07 A3.12, D7; ASSUMPTIONS I2; Laura's main
 * list, 30 Nov).
 *
 * Pure: plain facts in, three strings out. The flag check finds the facts and hands the result
 * to the email connection.
 *
 * What the email may carry (CONTRACTS, position 20):
 * - per blocker: its headline, its topic and how many days it has been open. NOT who posted it:
 *   an email service keeps what it is sent, and the dashboard says who, behind sign-in. Never
 *   anything else of a blocker's text, and never a reply or a call offer (privacy rule 4).
 * - per new topic waiting for Volta staff (30 Nov: its topic is not one of the main list):
 *   "Topic › Subtopic" and the headline of the blocker it came from (Laura 20 Nov, L5), so staff
 *   can judge whether to add it to the main list, rename it or merge it. NOT who posted that
 *   blocker. The topic is in use on its blocker already: only its place on the list waits.
 * - the subtopic pile: ONE line with how many subtopics wait in it, when there are any. They are
 *   never listed one by one (30 Nov), and the line never counts towards the subject's number.
 * - a missed weekly email: the day it was due and its week.
 * - one link, to the dashboard.
 *
 * A headline and a topic's name are words a person typed, so each is written on one line
 * (`onOneLine`) and, in the HTML, escaped: neither can add a line or markup of its own.
 *
 * Spec 07 A3.12: it is not a founder's email, so it has no footer, no stop link and no
 * unsubscribe header.
 *
 * How a blocker and a new topic are written, the layout and the escaping are shared with the
 * weekly summary (I7) and live in `./staff-email.ts`.
 */

import { formatDate } from '@/lib/format';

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

/** One blocker in the email: open 30 days or more, and not flagged before. */
export type FlaggedBlocker = StaffEmailBlocker;

/** A weekly digest that was due and has no succeeded run (spec 07 A4.7). */
export interface MissedDigest {
  /** The ISO week it was due in, for example `2026-W47`. */
  readonly week: string;
  /** The moment it was due. */
  readonly dueAt: Date;
}

/**
 * One new topic in the email: waiting off the main list, and not flagged before. It comes with
 * the headline of the blocker it came from (L5), or null when no blocker sits under it.
 */
export type FlaggedNewTopic = StaffEmailNewTopic;

/** Everything one flag email says. */
export interface FlagEmailContent {
  readonly blockers: readonly FlaggedBlocker[];
  readonly newTopics: readonly FlaggedNewTopic[];
  /** How many subtopics wait in the pile now. 0 leaves the pile's line out. */
  readonly subtopicsInPile: number;
  readonly missedDigest: MissedDigest | null;
  /** The full address of `/staff/dashboard`. */
  readonly dashboardUrl: string;
}

/** The three strings an `EmailMessage` needs. */
export type FlagEmailParts = StaffEmailParts;

const copy = staffCopy.flagEmail;

/** The parts of the email that have something to say, in a fixed order. */
function sectionsOf(content: FlagEmailContent): StaffEmailSection[] {
  const sections: StaffEmailSection[] = [
    { heading: copy.blockersHeading, lines: content.blockers.map(blockerLineOf) },
    { heading: copy.newTopicsHeading, lines: content.newTopics.map(newTopicLineOf) },
    {
      heading: copy.subtopicPileHeading,
      lines: content.subtopicsInPile > 0 ? [copy.subtopicPileLine(content.subtopicsInPile)] : [],
    },
    {
      heading: copy.missedDigestHeading,
      lines:
        content.missedDigest === null
          ? []
          : [
              copy.missedDigestLine(
                formatDate(content.missedDigest.dueAt),
                content.missedDigest.week,
              ),
            ],
    },
  ];
  return sections.filter((section) => section.lines.length > 0);
}

/**
 * How many things the email tells staff about: its subject carries the number. The pile's line
 * is not one of them: it is a reminder, never news (30 Nov).
 */
export function countFlags(content: FlagEmailContent): number {
  return (
    content.blockers.length + content.newTopics.length + (content.missedDigest === null ? 0 : 1)
  );
}

/**
 * Writes one flag email (I2; spec 07 A3.12).
 *
 * @returns the subject, the plain-text body and the same content as HTML, with every value
 *   escaped. A part with nothing to say is left out. Each headline and topic name is on one
 *   line, whatever it held.
 */
export function buildFlagEmail(content: FlagEmailContent): FlagEmailParts {
  return layOutStaffEmail({
    subject: copy.subject(countFlags(content)),
    intro: copy.intro,
    sections: sectionsOf(content),
    dashboardLinkLabel: copy.dashboardLinkLabel,
    dashboardUrl: content.dashboardUrl,
  });
}
