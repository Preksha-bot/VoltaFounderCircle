/**
 * Builds the hand-off: how the asker carries on with a helper outside the OS (spec 07 A2, D4;
 * spec 04 M16, C13 to C16; ASSUMPTIONS G11, G12, G14).
 *
 * Two links and the same details as text. Nothing is sent by us and nothing is integrated (A1):
 * the asker presses send in their own tool. Pure functions: no database, no clock.
 *
 * A hand-off is built from what the helper shared and nothing more (the owner's change of 11
 * Dec): an email link only with an address, a Slack link only with both IDs, and no hand-off at
 * all when there is neither.
 */

import { firstName } from '@/lib/format';

import { handOffMessages } from './copy';
import type { FounderIdentity, HandOff } from './types';

/** The asker, as their own messages sign off: "Sam, Brightwater AI." */
export interface HandOffAsker {
  readonly fullName: string;
  readonly companyName: string;
}

/**
 * How a helper can be reached: what `network.helper_contact()` gives the asker. Each detail is
 * there only when the helper shared it with an answer that opens contact (11 Dec).
 */
export interface HelperContact {
  /** The helper's email address, or null when they did not share it. */
  readonly emailAddress: string | null;
  /** The helper's Slack member ID, or null when they did not share it or we hold none. */
  readonly slackMemberId: string | null;
}

/** Everything a hand-off is built from. */
export interface HandOffParts {
  readonly helper: FounderIdentity;
  readonly contact: HelperContact;
  /** G14: Volta's Slack workspace ID (`ctx.config.slackTeamId`), or null when not set. */
  readonly slackTeamId: string | null;
  /** The email's subject line. */
  readonly subject: string;
  /** The ready-written message. */
  readonly message: string;
}

/** Percent-encodes one part of a `mailto:` address or one header value (RFC 6068). */
function encodeMailtoPart(value: string): string {
  return encodeURIComponent(value);
}

/**
 * Encodes an email address for a `mailto:` link. The `@` between the two halves stays as it is:
 * RFC 6068 asks for a literal one. Each half is percent-encoded, so an address can never add a
 * header or a second recipient of its own.
 */
function encodeMailtoAddress(address: string): string {
  const at = address.lastIndexOf('@');
  if (at === -1) return encodeMailtoPart(address);
  return `${encodeMailtoPart(address.slice(0, at))}@${encodeMailtoPart(address.slice(at + 1))}`;
}

/**
 * Builds the "Email …" link: `mailto:` with the subject and the message filled in (spec 07
 * A2.6, D4.4).
 *
 * Spaces become `%20`, never `+` (a mail app shows a `+` as a plus), and a line break becomes
 * `%0D%0A`, as RFC 6068 asks.
 */
export function buildMailtoUrl(address: string, subject: string, message: string): string {
  const body = message.replace(/\r\n|\r|\n/g, '\r\n');
  return `mailto:${encodeMailtoAddress(address)}?subject=${encodeMailtoPart(subject)}&body=${encodeMailtoPart(body)}`;
}

/**
 * Builds the Slack link that opens a direct message with the helper:
 * `slack://user?team={TEAM_ID}&id={USER_ID}` (spec 07 D4.1).
 *
 * It is built from the two IDs only, never from a display name (spec 07 A2.4), and it cannot
 * carry the message (spec 07 A2.5).
 *
 * @returns null when we hold no member ID for the helper or no workspace ID is set: then no
 *   Slack button is shown (spec 07 A2.3; G14).
 */
export function buildSlackUrl(
  slackTeamId: string | null,
  slackMemberId: string | null,
): string | null {
  if (slackTeamId === null || slackMemberId === null) return null;
  return `slack://user?team=${encodeURIComponent(slackTeamId)}&id=${encodeURIComponent(slackMemberId)}`;
}

/**
 * Builds one hand-off from its parts, with only what the helper shared (11 Dec): no `mailto:`
 * link without an address, no Slack link without both IDs.
 *
 * @returns null when there is nothing to reach the helper by: no address, and no Slack link
 *   (no member ID shared or held, or no workspace ID set). The caller then shows "… did not
 *   share contact details." instead of a panel with no way out of it.
 */
export function buildHandOff(parts: HandOffParts): HandOff | null {
  const { emailAddress } = parts.contact;
  const slackUrl = buildSlackUrl(parts.slackTeamId, parts.contact.slackMemberId);
  if (emailAddress === null && slackUrl === null) return null;
  return {
    helper: parts.helper,
    helperFirstName: firstName(parts.helper.fullName),
    emailAddress,
    message: parts.message,
    mailtoUrl:
      emailAddress === null ? null : buildMailtoUrl(emailAddress, parts.subject, parts.message),
    slackUrl,
  };
}

/** What every hand-off about one helper shares: who, how to reach them, and who is asking. */
export interface HandOffContext {
  readonly helper: FounderIdentity;
  readonly contact: HelperContact;
  readonly slackTeamId: string | null;
  readonly asker: HandOffAsker;
}

// Not in the drafts: spec 04 leaves open whether the message signs off with the asker's first
// name or full name. The one example ("Sam, Brightwater AI.") shows the first name, so that is
// what is used.
function signOffName(asker: HandOffAsker): string {
  return firstName(asker.fullName);
}

/**
 * The hand-off behind "Talk more" on a reply (spec 04 M16; G11).
 *
 * @returns null when nothing the helper shared can be used (`buildHandOff`).
 */
export function talkMoreHandOff(context: HandOffContext): HandOff | null {
  return buildHandOff({
    helper: context.helper,
    contact: context.contact,
    slackTeamId: context.slackTeamId,
    subject: handOffMessages.talkMoreSubject,
    message: handOffMessages.talkMore(
      firstName(context.helper.fullName),
      signOffName(context.asker),
      context.asker.companyName,
    ),
  });
}

/**
 * The hand-off behind one offered time on a call offer: "Hi Mei, [time] works for me. [asker],
 * [company]." (spec 04 C12, C13).
 *
 * @param time the time's label exactly as saved, such as "Tue 1 Dec, 10:00–11:00 am" (G8).
 * @returns null when nothing the helper shared can be used (`buildHandOff`).
 */
export function typedTimeHandOff(context: HandOffContext, time: string): HandOff | null {
  return buildHandOff({
    helper: context.helper,
    contact: context.contact,
    slackTeamId: context.slackTeamId,
    subject: handOffMessages.callSubject,
    message: handOffMessages.timeWorks(
      firstName(context.helper.fullName),
      time,
      signOffName(context.asker),
      context.asker.companyName,
    ),
  });
}

/**
 * The hand-off behind "None of these work": the same message without a time (spec 04 C15).
 *
 * @returns null when nothing the helper shared can be used (`buildHandOff`).
 */
export function noTimeWorksHandOff(context: HandOffContext): HandOff | null {
  return buildHandOff({
    helper: context.helper,
    contact: context.contact,
    slackTeamId: context.slackTeamId,
    subject: handOffMessages.callSubject,
    message: handOffMessages.noTimeWorks(
      firstName(context.helper.fullName),
      signOffName(context.asker),
      context.asker.companyName,
    ),
  });
}
