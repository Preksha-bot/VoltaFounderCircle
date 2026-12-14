/**
 * Turns what one founder's weekly email says into the email itself: a subject, a plain-text body
 * and the same content as HTML, plus the two one-click unsubscribe headers (F8; spec 03 B1; spec
 * 04 M12, C9, C21, C23; spec 07 A3.6 to A3.10, D2, D3; ASSUMPTIONS H5, H6).
 *
 * Pure: the same `WeeklyDigestContent` always gives the same email. The content is laid out once
 * as a small document (sections of items, each with lines and links) and written out twice, so
 * the text and the HTML can never say different things.
 *
 * Order (spec 03 B1; `WeeklyDigestContent`): the asks, then "On your blockers" (replies and call
 * offers, "Did you and … talk?", blockers waiting for a status), then the thank-yous and the
 * "wants to talk" lines, then the footer.
 *
 * What an email never holds: a reply's words or a call offer's details (the content has none to
 * give: privacy rule 4), the name of a founder who shared without one (privacy rule 2), a
 * promotional line (spec 07 A3.9), or a tracking parameter on a link (spec 07 A1.12).
 *
 * A founder's own words (a headline, a "Would help" line) are written as text only: escaped in
 * the HTML, and kept on one line everywhere, so they can add neither markup nor lines of their
 * own to another founder's email.
 */

import { DEFAULT_TIME_ZONE, formatShortMonth, onOneLine } from '@/lib/format';

import { DID_TALK_ANSWER_LABELS, digestEmailCopy } from './copy';
import { oneClickUrlOf } from './link-addresses';
import { DID_TALK_ANSWERS } from './schemas';
import type {
  DigestAskItem,
  DigestAskerRevealedItem,
  DigestDidYouTalkItem,
  DigestHelpReceivedItem,
  DigestStatusItem,
  DigestThanksItem,
  DigestWhyYou,
  WeeklyDigestContent,
} from './types';

/** One email, ready to be handed to the email connection with the recipient's address. */
export interface ComposedDigestEmail {
  readonly subject: string;
  readonly textBody: string;
  readonly htmlBody: string;
  /** `List-Unsubscribe` and `List-Unsubscribe-Post` (spec 07 D2; H6). */
  readonly headers: Readonly<Record<string, string>>;
}

/** A link in the email: what it says and where it goes. */
interface EmailLink {
  readonly label: string;
  readonly url: string;
}

/** One thing the email says: a first line, more lines under it, its links, a closing note. */
interface EmailItem {
  readonly title: string;
  readonly lines: readonly string[];
  readonly links: readonly EmailLink[];
  readonly note?: string;
}

/** A heading with the items under it. */
interface EmailSection {
  readonly heading: string;
  readonly items: readonly EmailItem[];
}

/** The whole email, before it is written out as text or as HTML. */
interface EmailDocument {
  readonly heading: string;
  readonly sections: readonly EmailSection[];
  readonly footerLinks: readonly EmailLink[];
  readonly footerLines: readonly string[];
}

const LOCALE = 'en-US';

/**
 * The month a been-there record happened in, as the "Why you" line names it: "March". Not in
 * the drafts: the month is the one it was in Atlantic time, as every other date of the app is.
 */
function monthName(date: Date): string {
  return new Intl.DateTimeFormat(LOCALE, { timeZone: DEFAULT_TIME_ZONE, month: 'long' }).format(
    date,
  );
}

/**
 * Spec 03 B1: "Why you: you marked "…" solved in March." and its two sister lines. E14: for a
 * helper Volta staff named, the one line that says so.
 */
function whyYouLine(whyYou: DigestWhyYou): string {
  if (whyYou.kind === 'staff_pick') return digestEmailCopy.whyYouStaffPick;
  const month = monthName(whyYou.happenedAt);
  switch (whyYou.source) {
    case 'solved':
      return digestEmailCopy.whyYouSolved(whyYou.topic.specificName, month);
    case 'replied':
      return digestEmailCopy.whyYouReplied(whyYou.topic.specificName, month);
    case 'tapped':
      return digestEmailCopy.whyYouTapped(whyYou.topic.specificName, month);
  }
}

/**
 * Spec 03 R12: who is asking. A name and company only for a blocker shared with them; otherwise
 * the without-name wording (privacy rule 2; spec 07 A3.7).
 */
function askedByLine(ask: DigestAskItem): string {
  return ask.author.kind === 'named'
    ? digestEmailCopy.askedByNamed(ask.author.fullName, ask.author.companyName)
    : digestEmailCopy.askedByUnnamed;
}

/** Spec 03 B1, R12, R13: the ask card, its two buttons and the line under them. */
function askItem(ask: DigestAskItem): EmailItem {
  return {
    title: ask.headline,
    lines: [
      ...(ask.wouldHelp === null ? [] : [digestEmailCopy.wouldHelp(ask.wouldHelp)]),
      askedByLine(ask),
      ...(ask.whyYou === null ? [] : [whyYouLine(ask.whyYou)]),
    ],
    links: [
      { label: digestEmailCopy.canHelp, url: ask.canHelpUrl },
      { label: digestEmailCopy.notThisTime, url: ask.notThisTimeUrl },
    ],
    note: digestEmailCopy.noPressure,
  };
}

/** Spec 04 M12, C9: "1 reply on …", "1 call offer on …", and a link. Never the words. */
function helpReceivedItem(item: DigestHelpReceivedItem): EmailItem {
  const lines = [
    ...(item.replyCount > 0 ? [digestEmailCopy.repliesOn(item.replyCount, item.headline)] : []),
    ...(item.callOfferCount > 0
      ? [digestEmailCopy.callOffersOn(item.callOfferCount, item.headline)]
      : []),
  ];
  const [title = '', ...rest] = lines;
  return { title, lines: rest, links: [{ label: digestEmailCopy.readIt, url: item.url }] };
}

/** Spec 04 C21, C23: the question and its four answers, in the drafts' order. */
function didYouTalkItem(item: DigestDidYouTalkItem): EmailItem {
  return {
    title: digestEmailCopy.didYouTalk(item.helperFirstName),
    lines: [digestEmailCopy.didYouTalkAbout(item.headline)],
    links: DID_TALK_ANSWERS.map((answer) => ({
      label: DID_TALK_ANSWER_LABELS[answer],
      url: item.answerUrls[answer],
    })),
  };
}

/** Spec 01 E-2, part 4: a blocker waiting for a status. The link opens it; it sets nothing. */
function statusItem(item: DigestStatusItem): EmailItem {
  return {
    title: digestEmailCopy.awaitingStatus(item.headline, formatShortMonth(item.postedAt)),
    lines: [],
    links: [{ label: digestEmailCopy.setAStatus, url: item.url }],
  };
}

/** Spec 04 M15, C25: the thank-you. */
function thanksItem(item: DigestThanksItem): EmailItem {
  return {
    title:
      item.kind === 'reply_helped'
        ? digestEmailCopy.replyHelped(item.headline)
        : digestEmailCopy.callHelped(item.headline),
    lines: [],
    links: [{ label: digestEmailCopy.seeIt, url: item.url }],
  };
}

/** G13: the founder they helped wants to talk. Who that is stays behind sign-in. */
function askerRevealedItem(item: DigestAskerRevealedItem): EmailItem {
  return {
    title: digestEmailCopy.askerWantsToTalk(item.headline),
    lines: [],
    links: [{ label: digestEmailCopy.seeWhoAsked, url: item.url }],
  };
}

// Not in the drafts: a headline, a "Would help" line and a name are a person's own words, and
// nothing before the email is relied on to have refused a line break in them (the database checks
// their length only). Each line of the email is therefore written with `onOneLine`, in the text
// and in the HTML alike.

/** An item whose title and lines each stay on one line, whatever the words in them held. */
function onOneLineEach(item: EmailItem): EmailItem {
  return { ...item, title: onOneLine(item.title), lines: item.lines.map(onOneLine) };
}

function layOut(content: WeeklyDigestContent): EmailDocument {
  const sections: EmailSection[] = [
    { heading: digestEmailCopy.asksHeading, items: content.asks.map(askItem) },
    {
      heading: digestEmailCopy.ownBlockersHeading,
      items: [
        ...content.helpReceived.map(helpReceivedItem),
        ...content.didYouTalk.map(didYouTalkItem),
        ...content.awaitingStatus.map(statusItem),
      ],
    },
    {
      heading: digestEmailCopy.helpGivenHeading,
      items: [...content.thanks.map(thanksItem), ...content.askersRevealed.map(askerRevealedItem)],
    },
  ];
  return {
    heading: digestEmailCopy.heading,
    sections: sections
      .filter((section) => section.items.length > 0)
      .map((section) => ({ ...section, items: section.items.map(onOneLineEach) })),
    footerLinks: [
      { label: digestEmailCopy.stopTheseEmails, url: content.footer.stopUrl },
      { label: digestEmailCopy.chooseWhatIsInThisEmail, url: content.footer.settingsUrl },
    ],
    footerLines: [
      digestEmailCopy.sentBy(content.footer.contactAddress),
      content.footer.postalAddress,
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// As plain text
// ---------------------------------------------------------------------------------------------

function textLink(link: EmailLink): string {
  return `${link.label}: ${link.url}`;
}

function textItem(item: EmailItem): string {
  return [
    item.title,
    ...item.lines,
    ...item.links.map(textLink),
    ...(item.note === undefined ? [] : [item.note]),
  ].join('\n');
}

function toText(document: EmailDocument): string {
  const blocks = [
    document.heading,
    ...document.sections.flatMap((section) => [section.heading, ...section.items.map(textItem)]),
    ['--', ...document.footerLinks.map(textLink), ...document.footerLines].join('\n'),
  ];
  return `${blocks.join('\n\n')}\n`;
}

// ---------------------------------------------------------------------------------------------
// As HTML
// ---------------------------------------------------------------------------------------------

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes text for an HTML body or a double-quoted attribute. A headline is a founder's own
 * words, so nothing in it may be read as markup by a mail app.
 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

// A mail app drops stylesheets and scripts, so the little styling there is sits on the elements.
// The design tokens of `globals.css` are CSS variables and cannot be used in an email.
const BODY_STYLE =
  'margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2933;';
const COLUMN_STYLE = 'max-width:560px;margin:0 auto;';
const ITEM_STYLE = 'margin:0 0 20px 0;';
const LINE_STYLE = 'margin:0 0 4px 0;';
const SMALL_STYLE = 'margin:0 0 4px 0;font-size:13px;color:#52606d;';
const LINK_SEPARATOR = ' &nbsp;|&nbsp; ';

function htmlLink(link: EmailLink): string {
  return `<a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a>`;
}

function htmlItem(item: EmailItem): string {
  const lines = item.lines.map((line) => `<p style="${LINE_STYLE}">${escapeHtml(line)}</p>`);
  const note =
    item.note === undefined ? [] : [`<p style="${SMALL_STYLE}">${escapeHtml(item.note)}</p>`];
  return [
    `<div style="${ITEM_STYLE}">`,
    `<p style="${LINE_STYLE}"><strong>${escapeHtml(item.title)}</strong></p>`,
    ...lines,
    `<p style="${LINE_STYLE}">${item.links.map(htmlLink).join(LINK_SEPARATOR)}</p>`,
    ...note,
    '</div>',
  ].join('\n');
}

function htmlSection(section: EmailSection): string {
  return [`<h2>${escapeHtml(section.heading)}</h2>`, ...section.items.map(htmlItem)].join('\n');
}

function toHtml(document: EmailDocument, subject: string): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    `<head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>`,
    `<body style="${BODY_STYLE}">`,
    `<div style="${COLUMN_STYLE}">`,
    `<h1>${escapeHtml(document.heading)}</h1>`,
    ...document.sections.map(htmlSection),
    '<hr>',
    `<p style="${SMALL_STYLE}">${document.footerLinks.map(htmlLink).join(LINK_SEPARATOR)}</p>`,
    ...document.footerLines.map((line) => `<p style="${SMALL_STYLE}">${escapeHtml(line)}</p>`),
    '</div>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------
// The email
// ---------------------------------------------------------------------------------------------

/**
 * The two one-click unsubscribe headers (RFC 8058; spec 07 D2; H6). A mail app that shows its
 * own Unsubscribe button posts to the first address with no cookies and no sign-in; the route
 * handler there switches the whole email off (CONTRACTS, position 15).
 */
export function unsubscribeHeadersOf(stopUrl: string): Readonly<Record<string, string>> {
  return {
    'List-Unsubscribe': `<${oneClickUrlOf(stopUrl)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

/**
 * Writes one founder's weekly email (spec 03 B1; spec 07 D3).
 *
 * @param content what the email says. The caller has already checked that it says something
 *   (spec 01 E-1): an empty content gives an email with a heading and a footer only.
 */
export function composeDigestEmail(content: WeeklyDigestContent): ComposedDigestEmail {
  const document = layOut(content);
  const subject = digestEmailCopy.subject;
  return {
    subject,
    textBody: toText(document),
    htmlBody: toHtml(document, subject),
    headers: unsubscribeHeadersOf(content.footer.stopUrl),
  };
}
