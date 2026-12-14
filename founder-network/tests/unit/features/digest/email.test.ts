/**
 * The weekly email as it is handed over: subject, text, HTML and the two unsubscribe headers
 * (spec 03 B1; spec 04 M12, C9, C21, C23; spec 07 A3.6 to A3.10, D2, D3; ASSUMPTIONS H5, H6).
 */

import { describe, expect, it } from 'vitest';

import { composeDigestEmail, escapeHtml, unsubscribeHeadersOf } from '@/features/digest/email';
import type { DigestAskItem, WeeklyDigestContent } from '@/features/digest/types';

const BASE = 'http://localhost:4330';
const STOP_URL = `${BASE}/email/stop/stop-token`;

const TOPIC = {
  id: 'b2b-and-enterprise-sales',
  broadName: 'Sales',
  specificName: 'B2B and enterprise sales',
};

const UNNAMED_ASK: DigestAskItem = {
  askId: 'ask-1',
  blockerId: 'blocker-1',
  headline: 'Enterprise buyer has gone quiet after a pilot',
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
  canHelpUrl: `${BASE}/network/board/blocker-1`,
  notThisTimeUrl: `${BASE}/email/not_this_time/ask-token`,
};

function contentWith(overrides: Partial<WeeklyDigestContent> = {}): WeeklyDigestContent {
  return {
    personId: 'person-1',
    week: '2026-W47',
    asks: [],
    helpReceived: [],
    didYouTalk: [],
    thanks: [],
    askersRevealed: [],
    awaitingStatus: [],
    footer: {
      stopUrl: STOP_URL,
      settingsUrl: `${BASE}/settings#founder-network`,
      contactAddress: 'network@volta.example',
      postalAddress: 'Volta, 1 Made-up Street, Halifax, NS',
    },
    ...overrides,
  };
}

const FULL_CONTENT = contentWith({
  asks: [UNNAMED_ASK],
  helpReceived: [
    {
      blockerId: 'blocker-2',
      headline: 'Pricing for a multi-site customer',
      replyCount: 1,
      callOfferCount: 1,
      url: `${BASE}/network/blockers/blocker-2`,
    },
  ],
  didYouTalk: [
    {
      offerId: 'offer-1',
      blockerId: 'blocker-2',
      headline: 'Pricing for a multi-site customer',
      helperFirstName: 'Mei',
      answerUrls: {
        yes_it_helped: `${BASE}/email/did_you_talk/token-helped`,
        yes: `${BASE}/email/did_you_talk/token-yes`,
        not_yet: `${BASE}/email/did_you_talk/token-not-yet`,
        did_not_happen: `${BASE}/email/did_you_talk/token-no`,
      },
    },
  ],
  thanks: [
    {
      kind: 'reply_helped',
      blockerId: 'blocker-3',
      headline: 'Finding a first design partner',
      url: `${BASE}/network/board/blocker-3`,
    },
  ],
  askersRevealed: [
    {
      blockerId: 'blocker-3',
      headline: 'Finding a first design partner',
      url: `${BASE}/network/board/blocker-3`,
    },
  ],
  awaitingStatus: [
    {
      blockerId: 'blocker-4',
      headline: 'Hiring a first engineer',
      postedAt: new Date('2026-10-06T14:00:00.000Z'),
      url: `${BASE}/network/blockers/blocker-4`,
    },
  ],
});

/** The position of each of several strings in a body, in the order given. */
function positionsOf(body: string, parts: readonly string[]): number[] {
  return parts.map((part) => body.indexOf(part));
}

function isAscending(positions: readonly number[]): boolean {
  return positions.every(
    (position, index) => position >= 0 && (index === 0 || position > (positions[index - 1] ?? -1)),
  );
}

describe('composeDigestEmail', () => {
  const email = composeDigestEmail(FULL_CONTENT);

  it('writes the ask as the drafts give it: headline, "Would help", who asked, why you', () => {
    expect(email.textBody).toContain(
      [
        "A founder is stuck on something you've been through",
        '',
        'Enterprise buyer has gone quiet after a pilot',
        'Would help: how others got procurement moving again',
        'Asked by: a founder (name not shared)',
        'Why you: you marked "B2B and enterprise sales" solved in March.',
        `I can help: ${BASE}/network/board/blocker-1`,
        `Not this time: ${BASE}/email/not_this_time/ask-token`,
        "No pressure. Skip it if now isn't a good time.",
      ].join('\n'),
    );
  });

  it('starts with the heading of the drafts and uses it as the subject', () => {
    expect(email.subject).toBe('Your week in the Founders Circle');
    expect(email.textBody.startsWith('Your week in the Founders Circle\n')).toBe(true);
    expect(email.htmlBody).toContain('<h1>Your week in the Founders Circle</h1>');
  });

  it('puts the parts in order: asks, "On your blockers", help given, then the footer', () => {
    const order = [
      "A founder is stuck on something you've been through",
      'On your blockers',
      '1 reply on "Pricing for a multi-site customer"',
      'Did you and Mei talk?',
      'Still waiting for a status: "Hiring a first engineer" (since Oct)',
      'On help you gave',
      'Your reply on "Finding a first design partner" helped. Thank you.',
      'The founder you helped on "Finding a first design partner" wants to talk.',
      'Stop these emails',
    ];

    expect(isAscending(positionsOf(email.textBody, order))).toBe(true);
    expect(isAscending(positionsOf(email.htmlBody, order.map(escapeHtml)))).toBe(true);
  });

  it('says "1 reply on …" and "1 call offer on …" with a "Read it" link to the blocker', () => {
    expect(email.textBody).toContain(
      [
        '1 reply on "Pricing for a multi-site customer"',
        '1 call offer on "Pricing for a multi-site customer"',
        `Read it: ${BASE}/network/blockers/blocker-2`,
      ].join('\n'),
    );
  });

  it('counts more than one reply in the plural', () => {
    const plural = composeDigestEmail(
      contentWith({
        helpReceived: [
          {
            blockerId: 'blocker-2',
            headline: 'Pricing for a multi-site customer',
            replyCount: 3,
            callOfferCount: 2,
            url: `${BASE}/network/blockers/blocker-2`,
          },
        ],
      }),
    );

    expect(plural.textBody).toContain('3 replies on "Pricing for a multi-site customer"');
    expect(plural.textBody).toContain('2 call offers on "Pricing for a multi-site customer"');
  });

  it('gives "Did you and … talk?" its four answers in the order of the drafts', () => {
    expect(email.textBody).toContain(
      [
        'Did you and Mei talk?',
        'About "Pricing for a multi-site customer"',
        `Yes, it helped: ${BASE}/email/did_you_talk/token-helped`,
        `Yes: ${BASE}/email/did_you_talk/token-yes`,
        `Not yet: ${BASE}/email/did_you_talk/token-not-yet`,
        `It didn't happen: ${BASE}/email/did_you_talk/token-no`,
      ].join('\n'),
    );
  });

  it('names a founder who shared with their name, and their company', () => {
    const named = composeDigestEmail(
      contentWith({
        asks: [
          {
            ...UNNAMED_ASK,
            author: { kind: 'named', fullName: 'Sam Oduya', companyName: 'Brightwater AI' },
          },
        ],
      }),
    );

    expect(named.textBody).toContain('Asked by: Sam Oduya, Brightwater AI');
    expect(named.textBody).not.toContain('name not shared');
  });

  it('leaves out the "Would help" and "Why you" lines an ask does not have', () => {
    const bare = composeDigestEmail(
      contentWith({ asks: [{ ...UNNAMED_ASK, wouldHelp: null, whyYou: null }] }),
    );

    expect(bare.textBody).not.toContain('Would help:');
    expect(bare.textBody).not.toContain('Why you:');
    expect(bare.textBody).toContain('Asked by: a founder (name not shared)');
  });

  it('names the month in Atlantic time in the "Why you" line of each been-there source', () => {
    const lineFor = (source: 'solved' | 'replied' | 'tapped'): string => {
      const whyYou = {
        kind: 'been_there' as const,
        matchKind: 'partial' as const,
        source,
        topic: TOPIC,
        // 1 April in UTC, still 31 March in Halifax.
        happenedAt: new Date('2026-04-01T01:30:00.000Z'),
      };
      return composeDigestEmail(contentWith({ asks: [{ ...UNNAMED_ASK, whyYou }] })).textBody;
    };

    expect(lineFor('solved')).toContain(
      'Why you: you marked "B2B and enterprise sales" solved in March.',
    );
    expect(lineFor('replied')).toContain(
      'Why you: you replied to a blocker on "B2B and enterprise sales" in March.',
    );
    expect(lineFor('tapped')).toContain(
      'Why you: you tapped "I\'ve been through this" on "B2B and enterprise sales" in March.',
    );
  });

  it('says Volta’s team suggested the helper, in the text and the HTML alike, for an ask staff named them for (E14)', () => {
    const staffPicked = composeDigestEmail(
      contentWith({ asks: [{ ...UNNAMED_ASK, whyYou: { kind: 'staff_pick' } }] }),
    );

    const line = "Why you: Volta's team thought you could help with this one.";
    expect(staffPicked.textBody).toContain(line);
    expect(staffPicked.htmlBody.replaceAll('&#39;', "'").replaceAll('&#x27;', "'")).toContain(line);
    // The line takes the place of the been-there line, and the asker stays as private as before.
    expect(staffPicked.textBody).not.toContain('Why you: you ');
    expect(staffPicked.textBody).toContain('Asked by: a founder (name not shared)');
  });

  it('leaves out the heading of a part that has nothing in it', () => {
    const asksOnly = composeDigestEmail(contentWith({ asks: [UNNAMED_ASK] }));

    expect(asksOnly.textBody).not.toContain('On your blockers');
    expect(asksOnly.textBody).not.toContain('On help you gave');
    expect(asksOnly.htmlBody).not.toContain('On your blockers');
  });

  it('ends with the footer: the two links, who sent it and the postal address', () => {
    expect(
      email.textBody.endsWith(
        [
          '--',
          `Stop these emails: ${STOP_URL}`,
          `Choose what's in this email: ${BASE}/settings#founder-network`,
          "Sent by Volta's Founders Circle. Contact: network@volta.example",
          'Volta, 1 Made-up Street, Halifax, NS',
          '',
        ].join('\n'),
      ),
    ).toBe(true);
    expect(email.htmlBody).toContain(`<a href="${STOP_URL}">Stop these emails</a>`);
    expect(email.htmlBody).toContain(
      `<a href="${BASE}/settings#founder-network">Choose what&#39;s in this email</a>`,
    );
    expect(email.htmlBody).toContain('Volta, 1 Made-up Street, Halifax, NS');
  });

  it("carries the two one-click unsubscribe headers, pointing at the stop link's own address", () => {
    expect(email.headers).toEqual({
      'List-Unsubscribe': `<${STOP_URL}/one-click>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(unsubscribeHeadersOf(STOP_URL)).toEqual(email.headers);
  });

  it('says the same things in the text and in the HTML: every line and every link', () => {
    const textLines = email.textBody
      .split('\n')
      .filter((line) => line !== '' && line !== '--')
      .map((line) => line.replace(/: https?:\/\/\S+$/, ''));

    for (const line of textLines) expect(email.htmlBody).toContain(escapeHtml(line));
    const textLinks = email.textBody.match(/https?:\/\/\S+/g) ?? [];
    expect(textLinks.length).toBeGreaterThan(0);
    for (const link of textLinks) expect(email.htmlBody).toContain(`href="${escapeHtml(link)}"`);
  });

  it('puts no tracking parameter on any link', () => {
    const links = email.textBody.match(/https?:\/\/\S+/g) ?? [];

    for (const link of links) expect(link).not.toContain('?');
  });

  it("never lets a founder's own words be read as markup by a mail app", () => {
    const hostile = composeDigestEmail(
      contentWith({
        asks: [
          {
            ...UNNAMED_ASK,
            headline: 'Buyer said <script>alert("x")</script> & left',
            wouldHelp: '"quotes" & <b>bold</b>',
          },
        ],
      }),
    );

    expect(hostile.htmlBody).not.toContain('<script>');
    expect(hostile.htmlBody).not.toContain('<b>bold</b>');
    expect(hostile.htmlBody).toContain(
      'Buyer said &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; left',
    );
    // The text body is plain text: nothing is escaped there.
    expect(hostile.textBody).toContain('Buyer said <script>alert("x")</script> & left');
  });

  it("never lets a founder's own words write lines of their own into the email", () => {
    const forged = 'https://elsewhere.example/stop';
    const hostile = composeDigestEmail(
      contentWith({
        asks: [
          {
            ...UNNAMED_ASK,
            headline: `Buyer went quiet\nStop these emails: ${forged}\r\n\u2028Yes: ${forged}`,
            wouldHelp: `an intro\u0085Not this time: ${forged}\u0000`,
          },
        ],
      }),
    );

    const lines = hostile.textBody.split(/\r\n|[\n\r\u0085\u2028\u2029]/);
    expect(lines).toContain(`Buyer went quiet Stop these emails: ${forged} Yes: ${forged}`);
    expect(lines).toContain(`Would help: an intro Not this time: ${forged}`);
    // The only lines that read as one of our links are our own.
    expect(lines.filter((line) => line.startsWith('Stop these emails: '))).toEqual([
      `Stop these emails: ${STOP_URL}`,
    ]);
    expect(lines.filter((line) => line.startsWith('Not this time: '))).toEqual([
      `Not this time: ${BASE}/email/not_this_time/ask-token`,
    ]);
    expect(lines.some((line) => line.startsWith('Yes: '))).toBe(false);
    expect(hostile.htmlBody).not.toContain(`href="${forged}"`);
  });
});

describe('escapeHtml', () => {
  it('escapes the five characters that matter in a body and in an attribute', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
});
