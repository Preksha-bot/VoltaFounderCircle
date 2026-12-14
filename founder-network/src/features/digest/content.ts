/**
 * What one founder's weekly email says, worked out from the facts of one run (F8; spec 01 E-1 to
 * E-3; spec 03 R12; spec 04 M12, C9, C21, C25; spec 07 A3.6, A3.7, A3.11; ASSUMPTIONS G10, G13,
 * G15, H9; CONTRACTS, positions 11 to 13).
 *
 * Pure: no database, no clock, no email. The service gathers the facts from the features that
 * own them and hands them here, so every rule about who is told what can be tested on plain
 * data.
 *
 * The privacy rules are kept by where each headline comes from:
 * - a founder's OWN blocker (parts 1 and 4) uses `OwnBlockerHeadline` / `BlockerAwaitingStatus`,
 *   and only when that entry names this founder as the one who posted it (G15: a co-founder is
 *   never told);
 * - SOMEONE ELSE'S blocker (parts 2 and 3) uses the `SharedBlockerCard`, which was read from
 *   `network.shared_blockers` and so has no name unless the blocker was shared with one (privacy
 *   rule 2; spec 07 A3.7).
 * Nothing here has a reply's words or a call offer's details to pass on (privacy rule 4).
 */

import type { BlockerAwaitingStatus, OwnBlockerHeadline } from '@/features/blockers';
import type { SharedBlockerCard, TopicRef } from '@/features/board';
import type {
  AskerRevealedFact,
  DidYouTalkDueFact,
  HelpDigestFacts,
  HelpReceivedFact,
  HelpThanksFact,
} from '@/features/help';
import type { AskForDigest } from '@/features/matching';
import type { DigestSwitches } from '@/features/settings';

import type { DigestLinks } from './links';
import type {
  DigestAskItem,
  DigestAskerRevealedItem,
  DigestDidYouTalkItem,
  DigestFooter,
  DigestHelpReceivedItem,
  DigestStatusItem,
  DigestThanksItem,
  DigestWhyYou,
  WeeklyDigestContent,
} from './types';

/** Everything one run of the weekly job knows, before it is split by founder. */
export interface DigestFacts {
  /**
   * Part 2: the unanswered asks `matching.listAsksForDigest` gives for the week: this week's, and
   * any earlier one that never reached its helper (spec 07 A4.5).
   */
  readonly asks: readonly AskForDigest[];
  /** Parts 1 and 3: replies, call offers, thank-yous, due questions (`help`). Ids and instants. */
  readonly help: HelpDigestFacts;
  /** Part 4: open blockers waiting for a status (`blockers`). */
  readonly awaitingStatus: readonly BlockerAwaitingStatus[];
  /** Headlines of founders' OWN blockers, by blocker id. Each names the founder it may go to. */
  readonly ownHeadlines: ReadonlyMap<string, OwnBlockerHeadline>;
  /** What another founder may see of a blocker, by blocker id (`board`). */
  readonly sharedBlockers: ReadonlyMap<string, SharedBlockerCard>;
  /** Every topic's label, by topic id, for the "Why you" line. */
  readonly topics: ReadonlyMap<string, TopicRef>;
  /** Helpers' first names, by person id, for "Did you and … talk?". */
  readonly helperFirstNames: ReadonlyMap<string, string>;
}

/** The facts that concern one founder. */
export interface PersonFacts {
  readonly asks: AskForDigest[];
  readonly received: HelpReceivedFact[];
  readonly didYouTalkDue: DidYouTalkDueFact[];
  readonly thanks: HelpThanksFact[];
  readonly askersRevealed: AskerRevealedFact[];
  readonly awaitingStatus: BlockerAwaitingStatus[];
}

/** What `buildDigestContent` works from. */
export interface DigestContentInput {
  readonly personId: string;
  /** The ISO week (UTC) of the run (E3). */
  readonly week: string;
  readonly personFacts: PersonFacts;
  readonly facts: DigestFacts;
  /** The founder's switches as read in THIS run (spec 07 A3.11). */
  readonly switches: DigestSwitches;
  /** When their newest weekly email went, or null when they never had one. */
  readonly lastSentAt: Date | null;
  /** `ctx.clock.now()` of the run: the time this email is recorded as sent. */
  readonly now: Date;
  readonly links: DigestLinks;
  /** The sender's address and the postal address line (H6). */
  readonly sender: Pick<DigestFooter, 'contactAddress' | 'postalAddress'>;
}

function emptyPersonFacts(): PersonFacts {
  return {
    asks: [],
    received: [],
    didYouTalkDue: [],
    thanks: [],
    askersRevealed: [],
    awaitingStatus: [],
  };
}

/**
 * Splits the facts of a run by the founder each one is told to (CONTRACTS, position 11): the
 * asker for parts 1 and 4 (the founder who posted the blocker, never a co-founder: G15), the
 * helper for parts 2 and 3.
 *
 * @returns one entry per founder the run has at least one fact about.
 */
export function splitFactsByPerson(facts: DigestFacts): Map<string, PersonFacts> {
  const byPerson = new Map<string, PersonFacts>();
  const factsOf = (personId: string): PersonFacts => {
    const known = byPerson.get(personId);
    if (known !== undefined) return known;
    const made = emptyPersonFacts();
    byPerson.set(personId, made);
    return made;
  };

  for (const ask of facts.asks) factsOf(ask.helperId).asks.push(ask);
  for (const received of facts.help.received) factsOf(received.askerId).received.push(received);
  for (const due of facts.help.didYouTalkDue) factsOf(due.askerId).didYouTalkDue.push(due);
  for (const thanks of facts.help.thanks) factsOf(thanks.helperId).thanks.push(thanks);
  for (const revealed of facts.help.askersRevealed) {
    factsOf(revealed.helperId).askersRevealed.push(revealed);
  }
  for (const waiting of facts.awaitingStatus)
    factsOf(waiting.founderId).awaitingStatus.push(waiting);
  return byPerson;
}

/**
 * CONTRACTS, position 12: parts 1 and 3 hold only what happened after the last weekly email.
 *
 * Not in the drafts: and nothing that happened after this run began. The row kept of this email
 * carries the time the run began, so a reply sent while the run was gathering its facts would
 * otherwise be told now and, being newer than that time, told again next week. It waits a week
 * instead (the founder sees it in the OS at once: spec 01 E-5).
 */
function isNewForThisEmail(
  input: Pick<DigestContentInput, 'lastSentAt' | 'now'>,
  happenedAt: Date,
): boolean {
  const { lastSentAt, now } = input;
  if (happenedAt.getTime() > now.getTime()) return false;
  return lastSentAt === null || happenedAt.getTime() > lastSentAt.getTime();
}

/**
 * The headline of a blocker for an email to `personId`, when they are the founder who posted it
 * and it is still open. Null otherwise: a co-founder's blocker is never theirs to be told about
 * (G15), and a closed blocker no longer shows its conversations (B13).
 */
function ownOpenHeadline(facts: DigestFacts, blockerId: string, personId: string): string | null {
  const own = facts.ownHeadlines.get(blockerId);
  if (own === undefined || own.founderId !== personId || !own.isOpen) return null;
  return own.headline;
}

/**
 * Why this helper was asked, for the ask's "Why you" line. E14: an ask Volta staff picked the
 * helper for says exactly that, whatever records the helper has. Null when the record behind an
 * automatic ask is gone: the line is then left out.
 */
function whyYouOf(facts: DigestFacts, ask: AskForDigest): DigestWhyYou | null {
  if (ask.pickedBy === 'staff') return { kind: 'staff_pick' };
  if (ask.reason === null) return null;
  const topic = facts.topics.get(ask.reason.topicId);
  if (topic === undefined) return null;
  return {
    kind: 'been_there',
    matchKind: ask.reason.matchKind,
    source: ask.reason.source,
    topic,
    happenedAt: ask.reason.happenedAt,
  };
}

/** Part 2 (spec 03 R12, R13). An ask whose blocker has no shared row any more is left out. */
function askItems(input: DigestContentInput): DigestAskItem[] {
  const { facts, links, personId } = input;
  return input.personFacts.asks.flatMap((ask) => {
    const card = facts.sharedBlockers.get(ask.blockerId);
    if (card === undefined) return [];
    return [
      {
        askId: ask.askId,
        blockerId: ask.blockerId,
        headline: card.headline,
        wouldHelp: card.wouldHelp,
        topic: card.topic,
        author: card.author,
        whyYou: whyYouOf(facts, ask),
        canHelpUrl: links.boardBlocker(ask.blockerId),
        notThisTimeUrl: links.notThisTime(personId, ask.askId),
      },
    ];
  });
}

/** Part 1 (spec 04 M12, C9): one line per blocker, counting what is new. Never the words. */
function helpReceivedItems(input: DigestContentInput): DigestHelpReceivedItem[] {
  const { facts, links, personId } = input;
  const items = new Map<string, DigestHelpReceivedItem>();
  for (const received of input.personFacts.received) {
    if (!isNewForThisEmail(input, received.sentAt)) continue;
    const headline = ownOpenHeadline(facts, received.blockerId, personId);
    if (headline === null) continue;
    const item = items.get(received.blockerId) ?? {
      blockerId: received.blockerId,
      headline,
      replyCount: 0,
      callOfferCount: 0,
      url: links.ownBlocker(received.blockerId),
    };
    items.set(received.blockerId, {
      ...item,
      replyCount: item.replyCount + (received.kind === 'reply' ? 1 : 0),
      callOfferCount: item.callOfferCount + (received.kind === 'call_offer' ? 1 : 0),
    });
  }
  return [...items.values()];
}

/**
 * Part 1 (spec 04 C21 to C23; G10): the questions that are due, each with one no-login link per
 * answer. Which questions are due is `help`'s rule; this only adds the headline and the name.
 */
function didYouTalkItems(input: DigestContentInput): DigestDidYouTalkItem[] {
  const { facts, links, personId } = input;
  return input.personFacts.didYouTalkDue.flatMap((due) => {
    const headline = ownOpenHeadline(facts, due.blockerId, personId);
    const helperFirstName = facts.helperFirstNames.get(due.helperId);
    // Not in the drafts: a question whose helper the OS no longer knows by name is left out.
    // "Did you and … talk?" cannot be asked without the name.
    if (headline === null || helperFirstName === undefined || helperFirstName === '') return [];
    return [
      {
        offerId: due.offerId,
        blockerId: due.blockerId,
        headline,
        helperFirstName,
        answerUrls: {
          yes_it_helped: links.didYouTalk(personId, due.offerId, 'yes_it_helped'),
          yes: links.didYouTalk(personId, due.offerId, 'yes'),
          not_yet: links.didYouTalk(personId, due.offerId, 'not_yet'),
          did_not_happen: links.didYouTalk(personId, due.offerId, 'did_not_happen'),
        },
      },
    ];
  });
}

/** Part 3 (spec 04 M15, C25): thank-yous, with the SHARED headline and never who asked. */
function thanksItems(input: DigestContentInput): DigestThanksItem[] {
  const { facts, links } = input;
  return input.personFacts.thanks.flatMap((thanks) => {
    const card = facts.sharedBlockers.get(thanks.blockerId);
    if (card === undefined || !isNewForThisEmail(input, thanks.thankedAt)) return [];
    return [
      {
        kind: thanks.kind,
        blockerId: thanks.blockerId,
        headline: card.headline,
        url: links.boardBlocker(thanks.blockerId),
      },
    ];
  });
}

/**
 * Part 3 (G13; CONTRACTS, position 13): the founder they helped wants to talk. The asker is never
 * named: the item has no field for it. Not in the drafts: one line per blocker, however many
 * taps there were ("Talk more" and a booking tap on the same blocker say the same thing).
 */
function askerRevealedItems(input: DigestContentInput): DigestAskerRevealedItem[] {
  const { facts, links } = input;
  const items = new Map<string, DigestAskerRevealedItem>();
  for (const revealed of input.personFacts.askersRevealed) {
    const card = facts.sharedBlockers.get(revealed.blockerId);
    if (card === undefined || !isNewForThisEmail(input, revealed.revealedAt)) continue;
    items.set(revealed.blockerId, {
      blockerId: revealed.blockerId,
      headline: card.headline,
      url: links.boardBlocker(revealed.blockerId),
    });
  }
  return [...items.values()];
}

/** Part 4 (spec 01 E-2): the founder's own blockers that are waiting for a status. */
function statusItems(input: DigestContentInput): DigestStatusItem[] {
  const { links, personId } = input;
  return input.personFacts.awaitingStatus
    .filter((waiting) => waiting.founderId === personId)
    .map((waiting) => ({
      blockerId: waiting.blockerId,
      headline: waiting.headline,
      postedAt: waiting.postedAt,
      url: links.ownBlocker(waiting.blockerId),
    }));
}

/**
 * Builds what one founder's weekly email says (spec 01 E-2, E-3).
 *
 * A part that is switched off is an empty list (spec 07 A3.11): the replies part covers
 * `helpReceived` and `didYouTalk`, the asks part `asks`, the thanks part `thanks` and
 * `askersRevealed`, the status part `awaitingStatus`. The whole-email switch is the caller's to
 * check: this builds the content of an email that may be sent.
 */
export function buildDigestContent(input: DigestContentInput): WeeklyDigestContent {
  const { switches, links, personId } = input;
  return {
    personId,
    week: input.week,
    asks: switches.isAsksPartOn ? askItems(input) : [],
    helpReceived: switches.isRepliesPartOn ? helpReceivedItems(input) : [],
    didYouTalk: switches.isRepliesPartOn ? didYouTalkItems(input) : [],
    thanks: switches.isThanksPartOn ? thanksItems(input) : [],
    askersRevealed: switches.isThanksPartOn ? askerRevealedItems(input) : [],
    awaitingStatus: switches.isStatusPartOn ? statusItems(input) : [],
    footer: {
      stopUrl: links.stop(personId),
      settingsUrl: links.settings(),
      contactAddress: input.sender.contactAddress,
      postalAddress: input.sender.postalAddress,
    },
  };
}

/** Spec 01 E-1, H9: an email whose lists are all empty is not sent, and no row is written. */
export function hasSomethingToSay(content: WeeklyDigestContent): boolean {
  return (
    content.asks.length > 0 ||
    content.helpReceived.length > 0 ||
    content.didYouTalk.length > 0 ||
    content.thanks.length > 0 ||
    content.askersRevealed.length > 0 ||
    content.awaitingStatus.length > 0
  );
}

/**
 * What `digests_sent.contents` keeps of one email: ids and counts for each part, never a
 * headline, a name or a link (privacy rules 4 and 6; `docs/database.md`, section 5).
 */
export function digestRecordOf(content: WeeklyDigestContent): Readonly<Record<string, unknown>> {
  return {
    askIds: content.asks.map((ask) => ask.askId),
    helpReceived: {
      blockerIds: content.helpReceived.map((item) => item.blockerId),
      replyCount: content.helpReceived.reduce((sum, item) => sum + item.replyCount, 0),
      callOfferCount: content.helpReceived.reduce((sum, item) => sum + item.callOfferCount, 0),
    },
    didYouTalkOfferIds: content.didYouTalk.map((item) => item.offerId),
    thanksCount: content.thanks.length,
    askersRevealedCount: content.askersRevealed.length,
    awaitingStatusBlockerIds: content.awaitingStatus.map((item) => item.blockerId),
  };
}
