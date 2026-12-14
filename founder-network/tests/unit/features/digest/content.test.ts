/**
 * What one founder's weekly email says, worked out from plain facts (spec 01 E-1 to E-3; spec 07
 * A3.6, A3.7, A3.11; ASSUMPTIONS G10, G13, G15, H9; CONTRACTS, positions 11 to 13).
 */

import { describe, expect, it } from 'vitest';

import type { SharedBlockerCard } from '@/features/board';
import type { DigestSwitches } from '@/features/settings';

import {
  buildDigestContent,
  digestRecordOf,
  hasSomethingToSay,
  splitFactsByPerson,
  type DigestContentInput,
  type DigestFacts,
} from '@/features/digest/content';
import type { DigestLinks } from '@/features/digest/links';
import type { WeeklyDigestContent } from '@/features/digest/types';

const ASKER = 'asker-id';
const CO_FOUNDER = 'co-founder-id';
const HELPER = 'helper-id';
const OTHER_HELPER = 'other-helper-id';

const OWN_BLOCKER = 'own-blocker-id';
const SHARED_BLOCKER = 'shared-blocker-id';

const OWN_HEADLINE = 'Pricing for a multi-site customer';
const SHARED_HEADLINE = 'Enterprise buyer has gone quiet after a pilot';

const TOPIC = {
  id: 'b2b-and-enterprise-sales',
  broadName: 'Sales',
  specificName: 'B2B and enterprise sales',
};

const LAST_SENT_AT = new Date('2026-11-10T13:00:00.000Z');
const BEFORE_LAST_EMAIL = new Date('2026-11-09T09:00:00.000Z');
const AFTER_LAST_EMAIL = new Date('2026-11-12T09:00:00.000Z');
/** When the run these tests build an email for began: a week after the last email. */
const RUN_BEGAN_AT = new Date('2026-11-17T13:00:00.000Z');
const AFTER_THE_RUN_BEGAN = new Date('2026-11-17T13:00:00.250Z');

const ALL_ON: DigestSwitches = {
  isDigestOn: true,
  isRepliesPartOn: true,
  isAsksPartOn: true,
  isThanksPartOn: true,
  isStatusPartOn: true,
};

/** Addresses that say what they are, so a test can read which link an item was given. */
const LINKS: DigestLinks = {
  boardBlocker: (blockerId) => `board:${blockerId}`,
  ownBlocker: (blockerId) => `own:${blockerId}`,
  settings: () => 'settings',
  stop: (personId) => `stop:${personId}`,
  notThisTime: (personId, askId) => `not-this-time:${personId}:${askId}`,
  didYouTalk: (personId, offerId, answer) => `did-you-talk:${personId}:${offerId}:${answer}`,
};

const UNNAMED_CARD: SharedBlockerCard = {
  blockerId: SHARED_BLOCKER,
  headline: SHARED_HEADLINE,
  wouldHelp: 'how others got procurement moving again',
  topic: TOPIC,
  author: { kind: 'unnamed' },
  sharedOn: '2026-11-11',
};

function factsWith(overrides: Partial<DigestFacts> = {}): DigestFacts {
  return {
    asks: [],
    help: { received: [], thanks: [], didYouTalkDue: [], askersRevealed: [] },
    awaitingStatus: [],
    ownHeadlines: new Map([
      [
        OWN_BLOCKER,
        { blockerId: OWN_BLOCKER, founderId: ASKER, headline: OWN_HEADLINE, isOpen: true },
      ],
    ]),
    sharedBlockers: new Map([[SHARED_BLOCKER, UNNAMED_CARD]]),
    topics: new Map([[TOPIC.id, TOPIC]]),
    helperFirstNames: new Map([[HELPER, 'Mei']]),
    ...overrides,
  };
}

function contentFor(
  personId: string,
  facts: DigestFacts,
  overrides: Partial<Pick<DigestContentInput, 'switches' | 'lastSentAt' | 'now'>> = {},
): WeeklyDigestContent {
  const personFacts = splitFactsByPerson(facts).get(personId);
  if (personFacts === undefined) throw new Error('The facts name no such founder.');
  return buildDigestContent({
    personId,
    week: '2026-W47',
    personFacts,
    facts,
    switches: ALL_ON,
    lastSentAt: null,
    now: RUN_BEGAN_AT,
    links: LINKS,
    sender: { contactAddress: 'network@volta.example', postalAddress: '1 Made-up Street' },
    ...overrides,
  });
}

function reply(overrides: { sentAt?: Date; helperId?: string } = {}) {
  return {
    kind: 'reply' as const,
    id: 'reply-id',
    blockerId: OWN_BLOCKER,
    askerId: ASKER,
    helperId: overrides.helperId ?? HELPER,
    sentAt: overrides.sentAt ?? AFTER_LAST_EMAIL,
  };
}

function callOffer() {
  return {
    kind: 'call_offer' as const,
    id: 'offer-id',
    blockerId: OWN_BLOCKER,
    askerId: ASKER,
    helperId: OTHER_HELPER,
    sentAt: AFTER_LAST_EMAIL,
  };
}

const ASK = {
  askId: 'ask-id',
  blockerId: SHARED_BLOCKER,
  helperId: HELPER,
  askedAt: AFTER_LAST_EMAIL,
  pickedBy: 'rule' as const,
  reason: {
    matchKind: 'strong' as const,
    source: 'solved' as const,
    topicId: TOPIC.id,
    happenedAt: new Date('2026-03-14T12:00:00.000Z'),
  },
};

const DUE_QUESTION = {
  offerId: 'offer-id',
  blockerId: OWN_BLOCKER,
  askerId: ASKER,
  helperId: HELPER,
  bookingTappedAt: AFTER_LAST_EMAIL,
};

describe('splitFactsByPerson', () => {
  it('gives parts 1 and 4 to the founder who posted the blocker and parts 2 and 3 to the helper', () => {
    const facts = factsWith({
      asks: [ASK],
      help: {
        received: [reply()],
        didYouTalkDue: [DUE_QUESTION],
        thanks: [
          {
            kind: 'reply_helped',
            helperId: HELPER,
            blockerId: SHARED_BLOCKER,
            thankedAt: AFTER_LAST_EMAIL,
          },
        ],
        askersRevealed: [
          {
            helperId: HELPER,
            blockerId: SHARED_BLOCKER,
            askerId: ASKER,
            revealedAt: AFTER_LAST_EMAIL,
          },
        ],
      },
      awaitingStatus: [
        {
          blockerId: OWN_BLOCKER,
          founderId: ASKER,
          headline: OWN_HEADLINE,
          postedAt: BEFORE_LAST_EMAIL,
        },
      ],
    });

    const byPerson = splitFactsByPerson(facts);

    expect([...byPerson.keys()].sort()).toEqual([ASKER, HELPER].sort());
    expect(byPerson.get(ASKER)).toMatchObject({
      received: [{ id: 'reply-id' }],
      didYouTalkDue: [{ offerId: 'offer-id' }],
      awaitingStatus: [{ blockerId: OWN_BLOCKER }],
      asks: [],
      thanks: [],
      askersRevealed: [],
    });
    expect(byPerson.get(HELPER)).toMatchObject({
      asks: [{ askId: 'ask-id' }],
      thanks: [{ kind: 'reply_helped' }],
      askersRevealed: [{ blockerId: SHARED_BLOCKER }],
      received: [],
      didYouTalkDue: [],
      awaitingStatus: [],
    });
  });
});

describe('part 1: replies and call offers on the blockers a founder posted', () => {
  it('counts the replies and the call offers on one blocker in one item, with a link and no words', () => {
    const facts = factsWith({
      help: {
        received: [reply(), reply({ helperId: OTHER_HELPER }), callOffer()],
        thanks: [],
        didYouTalkDue: [],
        askersRevealed: [],
      },
    });

    expect(contentFor(ASKER, facts).helpReceived).toEqual([
      {
        blockerId: OWN_BLOCKER,
        headline: OWN_HEADLINE,
        replyCount: 2,
        callOfferCount: 1,
        url: `own:${OWN_BLOCKER}`,
      },
    ]);
  });

  it('leaves out what the founder was already told in their last weekly email', () => {
    const facts = factsWith({
      help: {
        received: [reply({ sentAt: BEFORE_LAST_EMAIL })],
        thanks: [],
        didYouTalkDue: [],
        askersRevealed: [],
      },
    });

    expect(contentFor(ASKER, facts, { lastSentAt: LAST_SENT_AT }).helpReceived).toEqual([]);
    expect(contentFor(ASKER, facts, { lastSentAt: null }).helpReceived).toHaveLength(1);
  });

  it('keeps a reply sent after the run began for the next email, so it is told once and not twice', () => {
    const facts = factsWith({
      help: {
        received: [reply({ sentAt: AFTER_THE_RUN_BEGAN })],
        thanks: [],
        didYouTalkDue: [],
        askersRevealed: [],
      },
    });

    // This run: not yet. Its row will carry the time the run began.
    expect(contentFor(ASKER, facts, { lastSentAt: LAST_SENT_AT }).helpReceived).toEqual([]);
    // The next run, a week on, whether or not this one sent them an email.
    const aWeekOn = new Date('2026-11-24T13:00:00.000Z');
    for (const lastSentAt of [RUN_BEGAN_AT, LAST_SENT_AT]) {
      expect(contentFor(ASKER, facts, { lastSentAt, now: aWeekOn }).helpReceived).toHaveLength(1);
    }
  });

  it('tells a reply sent at the very moment the run began in this email', () => {
    const facts = factsWith({
      help: {
        received: [reply({ sentAt: RUN_BEGAN_AT })],
        thanks: [],
        didYouTalkDue: [],
        askersRevealed: [],
      },
    });

    expect(contentFor(ASKER, facts, { lastSentAt: LAST_SENT_AT }).helpReceived).toHaveLength(1);
  });

  it('never tells a co-founder: the headline goes to the founder who posted the blocker only', () => {
    // A fact that names the co-founder as the asker, although the blocker is not theirs.
    const facts = factsWith({
      help: {
        received: [{ ...reply(), askerId: CO_FOUNDER }],
        thanks: [],
        didYouTalkDue: [{ ...DUE_QUESTION, askerId: CO_FOUNDER }],
        askersRevealed: [],
      },
    });

    const content = contentFor(CO_FOUNDER, facts);

    expect(content.helpReceived).toEqual([]);
    expect(content.didYouTalk).toEqual([]);
    expect(hasSomethingToSay(content)).toBe(false);
  });

  it('says nothing about a reply on a blocker that has closed', () => {
    const facts = factsWith({
      help: { received: [reply()], thanks: [], didYouTalkDue: [], askersRevealed: [] },
      ownHeadlines: new Map([
        [
          OWN_BLOCKER,
          { blockerId: OWN_BLOCKER, founderId: ASKER, headline: OWN_HEADLINE, isOpen: false },
        ],
      ]),
    });

    expect(contentFor(ASKER, facts).helpReceived).toEqual([]);
  });

  it('asks "Did you and … talk?" with one no-login link for each of the four answers', () => {
    const facts = factsWith({
      help: { received: [], thanks: [], didYouTalkDue: [DUE_QUESTION], askersRevealed: [] },
    });

    expect(contentFor(ASKER, facts).didYouTalk).toEqual([
      {
        offerId: 'offer-id',
        blockerId: OWN_BLOCKER,
        headline: OWN_HEADLINE,
        helperFirstName: 'Mei',
        answerUrls: {
          yes_it_helped: `did-you-talk:${ASKER}:offer-id:yes_it_helped`,
          yes: `did-you-talk:${ASKER}:offer-id:yes`,
          not_yet: `did-you-talk:${ASKER}:offer-id:not_yet`,
          did_not_happen: `did-you-talk:${ASKER}:offer-id:did_not_happen`,
        },
      },
    ]);
  });

  it('keeps a due question although the booking tap was before the last email', () => {
    const facts = factsWith({
      help: {
        received: [],
        thanks: [],
        didYouTalkDue: [{ ...DUE_QUESTION, bookingTappedAt: BEFORE_LAST_EMAIL }],
        askersRevealed: [],
      },
    });

    expect(contentFor(ASKER, facts, { lastSentAt: LAST_SENT_AT }).didYouTalk).toHaveLength(1);
  });

  it('leaves the question out when the helper has no name to ask about', () => {
    const facts = factsWith({
      help: { received: [], thanks: [], didYouTalkDue: [DUE_QUESTION], askersRevealed: [] },
      helperFirstNames: new Map(),
    });

    expect(contentFor(ASKER, facts).didYouTalk).toEqual([]);
  });
});

describe('part 2: asks', () => {
  it('shows the shared card, why this helper, and the two links', () => {
    const content = contentFor(HELPER, factsWith({ asks: [ASK] }));

    expect(content.asks).toEqual([
      {
        askId: 'ask-id',
        blockerId: SHARED_BLOCKER,
        headline: SHARED_HEADLINE,
        wouldHelp: 'how others got procurement moving again',
        topic: TOPIC,
        author: { kind: 'unnamed' },
        whyYou: {
          kind: 'been_there',
          matchKind: 'strong',
          source: 'solved',
          topic: TOPIC,
          happenedAt: new Date('2026-03-14T12:00:00.000Z'),
        },
        canHelpUrl: `board:${SHARED_BLOCKER}`,
        notThisTimeUrl: `not-this-time:${HELPER}:ask-id`,
      },
    ]);
  });

  it('never takes the headline of an ask from the record only the asker may be sent', () => {
    const facts = factsWith({
      asks: [ASK],
      ownHeadlines: new Map([
        [
          SHARED_BLOCKER,
          {
            blockerId: SHARED_BLOCKER,
            founderId: ASKER,
            headline: 'The headline as only the asker may be sent it',
            isOpen: true,
          },
        ],
      ]),
    });

    const [ask] = contentFor(HELPER, facts).asks;

    expect(ask?.headline).toBe(SHARED_HEADLINE);
  });

  it('leaves out an ask whose blocker has no shared row', () => {
    const facts = factsWith({ asks: [ASK], sharedBlockers: new Map() });

    expect(contentFor(HELPER, facts).asks).toEqual([]);
  });

  it('leaves the "Why you" line out when the record behind the ask is gone', () => {
    const [ask] = contentFor(HELPER, factsWith({ asks: [{ ...ASK, reason: null }] })).asks;

    expect(ask?.whyYou).toBeNull();
  });

  it('says that Volta staff picked the helper, and nothing else, for an ask staff named them for (E14)', () => {
    const staffPicked = { ...ASK, pickedBy: 'staff' as const, reason: null };

    const [ask] = contentFor(HELPER, factsWith({ asks: [staffPicked] })).asks;

    expect(ask?.whyYou).toEqual({ kind: 'staff_pick' });
  });

  it('keeps the asker of a staff-picked ask as private as any other: the shared card decides', () => {
    const staffPicked = { ...ASK, pickedBy: 'staff' as const, reason: null };

    const [ask] = contentFor(HELPER, factsWith({ asks: [staffPicked] })).asks;

    // The blocker was shared without a name, so the ask has none to show (privacy rule 2).
    expect(ask?.author).toEqual({ kind: 'unnamed' });
    expect(ask?.headline).toBe(SHARED_HEADLINE);
  });
});

describe('part 3: thank-yous and "wants to talk"', () => {
  const thanks = {
    kind: 'call_helped' as const,
    helperId: HELPER,
    blockerId: SHARED_BLOCKER,
    thankedAt: AFTER_LAST_EMAIL,
  };
  const revealed = {
    helperId: HELPER,
    blockerId: SHARED_BLOCKER,
    askerId: ASKER,
    revealedAt: AFTER_LAST_EMAIL,
  };

  it('thanks the helper with the shared headline and a link to the blocker', () => {
    const facts = factsWith({
      help: { received: [], thanks: [thanks], didYouTalkDue: [], askersRevealed: [] },
    });

    expect(contentFor(HELPER, facts).thanks).toEqual([
      {
        kind: 'call_helped',
        blockerId: SHARED_BLOCKER,
        headline: SHARED_HEADLINE,
        url: `board:${SHARED_BLOCKER}`,
      },
    ]);
  });

  it('tells the helper once per blocker that the founder wants to talk, and never who', () => {
    const facts = factsWith({
      help: {
        received: [],
        thanks: [],
        didYouTalkDue: [],
        askersRevealed: [revealed, { ...revealed, revealedAt: new Date('2026-11-13T09:00:00Z') }],
      },
    });

    const content = contentFor(HELPER, facts);

    expect(content.askersRevealed).toEqual([
      { blockerId: SHARED_BLOCKER, headline: SHARED_HEADLINE, url: `board:${SHARED_BLOCKER}` },
    ]);
    expect(JSON.stringify(content)).not.toContain(ASKER);
  });

  it('leaves out a thank-you and a tap the helper was already told about', () => {
    const facts = factsWith({
      help: {
        received: [],
        thanks: [{ ...thanks, thankedAt: BEFORE_LAST_EMAIL }],
        didYouTalkDue: [],
        askersRevealed: [{ ...revealed, revealedAt: BEFORE_LAST_EMAIL }],
      },
    });

    const content = contentFor(HELPER, facts, { lastSentAt: LAST_SENT_AT });

    expect(content.thanks).toEqual([]);
    expect(content.askersRevealed).toEqual([]);
  });

  it('keeps a thank-you and a tap made after the run began for the next email', () => {
    const facts = factsWith({
      help: {
        received: [],
        thanks: [{ ...thanks, thankedAt: AFTER_THE_RUN_BEGAN }],
        didYouTalkDue: [],
        askersRevealed: [{ ...revealed, revealedAt: AFTER_THE_RUN_BEGAN }],
      },
    });

    const content = contentFor(HELPER, facts, { lastSentAt: LAST_SENT_AT });

    expect(content.thanks).toEqual([]);
    expect(content.askersRevealed).toEqual([]);
  });
});

describe('part 4: blockers waiting for a status', () => {
  it('reminds the founder who posted the blocker, with a link that only opens it', () => {
    const postedAt = new Date('2026-10-06T14:00:00.000Z');
    const facts = factsWith({
      awaitingStatus: [
        { blockerId: OWN_BLOCKER, founderId: ASKER, headline: OWN_HEADLINE, postedAt },
      ],
    });

    expect(contentFor(ASKER, facts).awaitingStatus).toEqual([
      { blockerId: OWN_BLOCKER, headline: OWN_HEADLINE, postedAt, url: `own:${OWN_BLOCKER}` },
    ]);
  });
});

describe('the switches and the empty email', () => {
  const everything = factsWith({
    asks: [{ ...ASK, helperId: ASKER }],
    help: {
      received: [reply()],
      didYouTalkDue: [DUE_QUESTION],
      thanks: [
        {
          kind: 'reply_helped',
          helperId: ASKER,
          blockerId: SHARED_BLOCKER,
          thankedAt: AFTER_LAST_EMAIL,
        },
      ],
      askersRevealed: [
        {
          helperId: ASKER,
          blockerId: SHARED_BLOCKER,
          askerId: OTHER_HELPER,
          revealedAt: AFTER_LAST_EMAIL,
        },
      ],
    },
    awaitingStatus: [
      {
        blockerId: OWN_BLOCKER,
        founderId: ASKER,
        headline: OWN_HEADLINE,
        postedAt: BEFORE_LAST_EMAIL,
      },
    ],
  });

  function partSizes(content: WeeklyDigestContent): Record<string, number> {
    return {
      asks: content.asks.length,
      helpReceived: content.helpReceived.length,
      didYouTalk: content.didYouTalk.length,
      thanks: content.thanks.length,
      askersRevealed: content.askersRevealed.length,
      awaitingStatus: content.awaitingStatus.length,
    };
  }

  const ALL_PARTS = {
    asks: 1,
    helpReceived: 1,
    didYouTalk: 1,
    thanks: 1,
    askersRevealed: 1,
    awaitingStatus: 1,
  };

  it('fills every part when every switch is on', () => {
    expect(partSizes(contentFor(ASKER, everything))).toEqual(ALL_PARTS);
  });

  it('empties the replies part, with "Did you and … talk?", when that switch is off', () => {
    const content = contentFor(ASKER, everything, {
      switches: { ...ALL_ON, isRepliesPartOn: false },
    });

    expect(partSizes(content)).toEqual({ ...ALL_PARTS, helpReceived: 0, didYouTalk: 0 });
  });

  it('empties the asks part when that switch is off', () => {
    const content = contentFor(ASKER, everything, { switches: { ...ALL_ON, isAsksPartOn: false } });

    expect(partSizes(content)).toEqual({ ...ALL_PARTS, asks: 0 });
  });

  it('empties the thank-yous, with "wants to talk", when that switch is off', () => {
    const content = contentFor(ASKER, everything, {
      switches: { ...ALL_ON, isThanksPartOn: false },
    });

    expect(partSizes(content)).toEqual({ ...ALL_PARTS, thanks: 0, askersRevealed: 0 });
  });

  it('empties the status part when that switch is off', () => {
    const content = contentFor(ASKER, everything, {
      switches: { ...ALL_ON, isStatusPartOn: false },
    });

    expect(partSizes(content)).toEqual({ ...ALL_PARTS, awaitingStatus: 0 });
  });

  it('has nothing to say once every part that had something is switched off', () => {
    const content = contentFor(ASKER, everything, {
      switches: {
        isDigestOn: true,
        isRepliesPartOn: false,
        isAsksPartOn: false,
        isThanksPartOn: false,
        isStatusPartOn: false,
      },
    });

    expect(hasSomethingToSay(content)).toBe(false);
  });

  it('has something to say with one item in any one part', () => {
    expect(hasSomethingToSay(contentFor(ASKER, everything))).toBe(true);
    expect(
      hasSomethingToSay(
        contentFor(ASKER, everything, {
          switches: {
            ...ALL_ON,
            isRepliesPartOn: false,
            isAsksPartOn: false,
            isThanksPartOn: false,
          },
        }),
      ),
    ).toBe(true);
  });

  it('always carries the footer: the stop link, the settings link and who sent it', () => {
    expect(contentFor(ASKER, everything).footer).toEqual({
      stopUrl: `stop:${ASKER}`,
      settingsUrl: 'settings',
      contactAddress: 'network@volta.example',
      postalAddress: '1 Made-up Street',
    });
  });

  it('records ids and counts for the sent row, and no headline, name or link', () => {
    const record = digestRecordOf(contentFor(ASKER, everything));

    expect(record).toEqual({
      askIds: ['ask-id'],
      helpReceived: { blockerIds: [OWN_BLOCKER], replyCount: 1, callOfferCount: 0 },
      didYouTalkOfferIds: ['offer-id'],
      thanksCount: 1,
      askersRevealedCount: 1,
      awaitingStatusBlockerIds: [OWN_BLOCKER],
    });
    const written = JSON.stringify(record);
    for (const forbidden of [OWN_HEADLINE, SHARED_HEADLINE, 'Mei', 'stop:', 'board:', 'own:']) {
      expect(written).not.toContain(forbidden);
    }
  });
});
