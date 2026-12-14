/**
 * What the two emails to Volta staff share: the daily flag email (`./flag-email.ts`; ASSUMPTIONS
 * I2) and the weekly summary (`./weekly-summary-email.ts`; I7). One layout, one way to write a
 * blocker and a new topic, and one escaping, so the two emails cannot drift apart (F14; spec 07
 * A3.12, D7).
 *
 * Pure: plain facts in, strings out.
 *
 * What either email may carry of a blocker (CONTRACTS, position 20): its headline, its topic and
 * how many days it has been open. Never who posted it, the company, the description or original
 * text, and never a word of a reply or a call offer (privacy rule 4). A headline and a topic's
 * name are words a person typed, so each is written on one line (`onOneLine`) and, in the HTML,
 * escaped: neither can add a line or markup of its own.
 *
 * Spec 07 A3.12: neither is a founder's email, so the layout has no footer, no stop link and no
 * word about unsubscribing.
 */

import type { TopicRef } from '@/features/board';
import { onOneLine } from '@/lib/format';

import { staffCopy } from './copy';

/** The three strings an `EmailMessage` needs. */
export interface StaffEmailParts {
  readonly subject: string;
  readonly textBody: string;
  readonly htmlBody: string;
}

/** One headed part of an email: a list, plain sentences, or both. */
export interface StaffEmailSection {
  readonly heading: string;
  /** The list under the heading, one item each. Already on one line. */
  readonly lines: readonly string[];
  /** Plain sentences under the list, or in its place when the list is empty. */
  readonly notes?: readonly string[];
}

/** Everything one email to staff says, in the order it is written. */
export interface StaffEmailLayout {
  readonly subject: string;
  /** The opening sentence. */
  readonly intro: string;
  readonly sections: readonly StaffEmailSection[];
  /** The words of the one link, to the staff dashboard. */
  readonly dashboardLinkLabel: string;
  /** The full address of `/staff/dashboard`. */
  readonly dashboardUrl: string;
}

/** One open blocker as an email to staff lists it. */
export interface StaffEmailBlocker {
  readonly headline: string;
  readonly topic: TopicRef;
  /** Whole days since it was posted. */
  readonly daysOpen: number;
}

/** One new topic waiting off the main list, as an email to staff lists it. */
export interface StaffEmailNewTopic {
  readonly topic: TopicRef;
  /**
   * The headline of the blocker the topic came from: the earliest blocker posted under it (L5).
   * Null when no blocker sits under the topic.
   */
  readonly cameFromHeadline: string | null;
}

const copy = staffCopy.flagEmail;

/** Escapes a text for an HTML body or a double-quoted attribute. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** "Topic › Subtopic" on one line (spec 02 B2); a topic that is its own subtopic is named once. */
export function topicLabelOf(topic: TopicRef): string {
  return copy.topicLabel(onOneLine(topic.broadName), onOneLine(topic.specificName));
}

/** "Headline (Topic › Subtopic), open for N days". Never who posted it (CONTRACTS, position 20). */
export function blockerLineOf(blocker: StaffEmailBlocker): string {
  return copy.blockerLine(
    onOneLine(blocker.headline),
    topicLabelOf(blocker.topic),
    blocker.daysOpen,
  );
}

/** "Topic › Subtopic, from the blocker "…"" (L5), or the topic alone when it has no blocker. */
export function newTopicLineOf(newTopic: StaffEmailNewTopic): string {
  const label = topicLabelOf(newTopic.topic);
  return newTopic.cameFromHeadline === null
    ? label
    : copy.newTopicLine(label, onOneLine(newTopic.cameFromHeadline));
}

function sectionText(section: StaffEmailSection): string {
  return [
    section.heading,
    ...section.lines.map((line) => `- ${line}`),
    ...(section.notes ?? []),
  ].join('\n');
}

function sectionHtml(section: StaffEmailSection): string[] {
  const list =
    section.lines.length === 0
      ? []
      : ['<ul>', ...section.lines.map((line) => `<li>${escapeHtml(line)}</li>`), '</ul>'];
  return [
    `<h2>${escapeHtml(section.heading)}</h2>`,
    ...list,
    ...(section.notes ?? []).map((note) => `<p>${escapeHtml(note)}</p>`),
  ];
}

function textOf(layout: StaffEmailLayout): string {
  return [
    layout.intro,
    ...layout.sections.map(sectionText),
    `${layout.dashboardLinkLabel}: ${layout.dashboardUrl}`,
  ].join('\n\n');
}

function htmlOf(layout: StaffEmailLayout): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    `<head><meta charset="utf-8"><title>${escapeHtml(layout.subject)}</title></head>`,
    '<body>',
    `<p>${escapeHtml(layout.intro)}</p>`,
    ...layout.sections.flatMap(sectionHtml),
    `<p><a href="${escapeHtml(layout.dashboardUrl)}">${escapeHtml(layout.dashboardLinkLabel)}</a></p>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/**
 * Writes one email to staff from its layout (spec 07 A3.12).
 *
 * @returns the subject, the plain-text body and the same content as HTML, with every value
 *   escaped. The dashboard is the one link: a labelled link in the HTML, and in the text its
 *   label followed by the bare address.
 */
export function layOutStaffEmail(layout: StaffEmailLayout): StaffEmailParts {
  return { subject: layout.subject, textBody: textOf(layout), htmlBody: htmlOf(layout) };
}
