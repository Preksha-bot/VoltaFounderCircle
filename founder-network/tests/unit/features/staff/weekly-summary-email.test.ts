/**
 * The weekly summary's three strings, written from made-up facts (F14; ASSUMPTIONS I7; spec 07
 * A3.12): its five parts in their order, the one plain line of a part with nothing to say, the
 * first 20 blockers, and what a headline or a topic's name cannot do to the email.
 */

import { describe, expect, it } from 'vitest';

import type { BlockerCategoryCounts } from '@/features/staff/blocker-categories';
import {
  buildWeeklySummaryEmail,
  type LastDaysActivity,
  type WeeklySummaryContent,
} from '@/features/staff/weekly-summary-email';

const DASHBOARD_URL = 'http://localhost:4330/staff/dashboard';

/** A Monday, 13:00 UTC: 9 am in Halifax, the hour the job runs at. */
const AS_OF = new Date('2026-12-14T13:00:00.000Z');

const NO_BLOCKERS: BlockerCategoryCounts = {
  all: 0,
  open: 0,
  open_too_long: 0,
  open_without_help: 0,
  closed: 0,
  solved: 0,
  solved_with_help: 0,
  no_longer_priority: 0,
};

const QUIET_DAYS: LastDaysActivity = {
  blockersPosted: 0,
  blockersClosed: { solved: 0, solved_with_help: 0, no_longer_priority: 0 },
  blockersTakenDown: 0,
  repliesSent: 0,
  callOffersSent: 0,
};

const EVERYTHING: WeeklySummaryContent = {
  asOf: AS_OF,
  blockersOpenTooLong: [
    {
      headline: 'Enterprise buyer has gone quiet',
      topic: { id: 'b2b-enterprise', broadName: 'Sales', specificName: 'B2B and enterprise sales' },
      daysOpen: 45,
    },
    {
      headline: 'First hire fell through',
      topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
      daysOpen: 31,
    },
  ],
  lastDays: {
    blockersPosted: 3,
    blockersClosed: { solved: 1, solved_with_help: 2, no_longer_priority: 0 },
    blockersTakenDown: 1,
    repliesSent: 4,
    callOffersSent: 1,
  },
  standing: {
    all: 21,
    open: 12,
    open_too_long: 2,
    open_without_help: 4,
    closed: 9,
    solved: 4,
    solved_with_help: 3,
    no_longer_priority: 2,
  },
  newTopics: [
    {
      topic: {
        id: 'medical-devices-us',
        broadName: 'Medical devices',
        specificName: 'Selling into the US',
      },
      cameFromHeadline: 'No US distributor will take our calls',
    },
  ],
  subtopicsInPile: 3,
  dashboardUrl: DASHBOARD_URL,
};

const NOTHING: WeeklySummaryContent = {
  asOf: AS_OF,
  blockersOpenTooLong: [],
  lastDays: QUIET_DAYS,
  standing: NO_BLOCKERS,
  newTopics: [],
  subtopicsInPile: 0,
  dashboardUrl: DASHBOARD_URL,
};

/** `count` made-up blockers open 30 days or more, the oldest first. */
function blockersOpenTooLong(count: number): WeeklySummaryContent['blockersOpenTooLong'] {
  return Array.from({ length: count }, (_unused, index) => ({
    headline: `Made-up blocker ${index + 1}`,
    topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
    daysOpen: 90 - index,
  }));
}

describe('buildWeeklySummaryEmail', () => {
  it('names the Founders Circle and the day in its subject', () => {
    expect(buildWeeklySummaryEmail(EVERYTHING).subject).toBe(
      'Founders Circle: weekly summary, 14 Dec 2026',
    );
  });

  it('writes its four parts in a fixed order, then the link to the dashboard', () => {
    expect(buildWeeklySummaryEmail(EVERYTHING).textBody).toBe(
      [
        'This is the weekly summary of the Founders Circle for Volta staff, as of 14 Dec 2026.',
        '',
        'Needs attention: open 30 days or more',
        '- Enterprise buyer has gone quiet (Sales › B2B and enterprise sales), open for 45 days',
        '- First hire fell through (Talent and team › Hiring), open for 31 days',
        '',
        'The last 7 days',
        '- Blockers posted: 3',
        '- Closed as Solved: 1',
        "- Closed as Solved with a founder's help: 2",
        '- Closed as No longer a priority: 0',
        '- Blockers taken down: 1',
        '- Replies sent: 4',
        '- Call offers sent: 1',
        '',
        'Where things stand',
        '- Open blockers: 12',
        '- Open 30 days or more: 2',
        '- Shared, no reply or call offer yet: 4',
        '- Closed blockers: 9',
        '- Closed as Solved: 4',
        "- Closed as Solved with a founder's help: 3",
        '- Closed as No longer a priority: 2',
        '',
        'New topics waiting',
        '- Medical devices › Selling into the US, from the blocker "No US distributor will take our calls"',
        '3 new subtopics are in the pile on the dashboard.',
        '',
        `Open the staff dashboard: ${DASHBOARD_URL}`,
      ].join('\n'),
    );
  });

  it('keeps every part when there is nothing to say, each with one plain line', () => {
    expect(buildWeeklySummaryEmail(NOTHING).textBody).toBe(
      [
        'This is the weekly summary of the Founders Circle for Volta staff, as of 14 Dec 2026.',
        '',
        'Needs attention: open 30 days or more',
        'No blocker has been open 30 days or more.',
        '',
        'The last 7 days',
        'Nothing was posted, closed or taken down in the last 7 days, and no reply or call offer was sent.',
        '',
        'Where things stand',
        'There is no blocker in the Founders Circle now.',
        '',
        'New topics waiting',
        'No new topic is waiting.',
        'No subtopic is waiting in the pile.',
        '',
        `Open the staff dashboard: ${DASHBOARD_URL}`,
      ].join('\n'),
    );
  });

  it('lists the numbers of the last 7 days as soon as one of them is not zero', () => {
    const body = buildWeeklySummaryEmail({
      ...NOTHING,
      lastDays: { ...QUIET_DAYS, callOffersSent: 1 },
    }).textBody;

    expect(body).toContain('The last 7 days\n- Blockers posted: 0\n');
    expect(body).toContain('- Call offers sent: 1');
    expect(body).not.toContain('Nothing was posted');
  });

  it('lists every blocker open 30 days or more when there are 20', () => {
    const body = buildWeeklySummaryEmail({
      ...NOTHING,
      blockersOpenTooLong: blockersOpenTooLong(20),
    }).textBody;

    expect(body.match(/^- Made-up blocker /gm)).toHaveLength(20);
    expect(body).not.toContain('on the dashboard.');
  });

  it('lists the first 20 blockers, oldest first, and says how many more are on the dashboard', () => {
    const { textBody, htmlBody } = buildWeeklySummaryEmail({
      ...NOTHING,
      blockersOpenTooLong: blockersOpenTooLong(23),
    });

    expect(textBody.match(/^- Made-up blocker /gm)).toHaveLength(20);
    expect(textBody).toContain(
      '- Made-up blocker 20 (Talent and team › Hiring), open for 71 days\n3 more are on the dashboard.',
    );
    expect(textBody).not.toContain('Made-up blocker 21 ');
    expect(htmlBody.match(/<li>Made-up blocker /g)).toHaveLength(20);
    expect(htmlBody).toContain('<p>3 more are on the dashboard.</p>');
  });

  it('says "1 more is" for one blocker past the first 20', () => {
    const body = buildWeeklySummaryEmail({
      ...NOTHING,
      blockersOpenTooLong: blockersOpenTooLong(21),
    }).textBody;

    expect(body).toContain('\n1 more is on the dashboard.');
  });

  it('counts the subtopic pile in one line and says so when new topics wait and the pile is empty', () => {
    const one = buildWeeklySummaryEmail({ ...EVERYTHING, subtopicsInPile: 1 }).textBody;
    const none = buildWeeklySummaryEmail({ ...EVERYTHING, subtopicsInPile: 0 }).textBody;

    expect(one).toContain('\n1 new subtopic is in the pile on the dashboard.');
    expect(none).toContain(
      'from the blocker "No US distributor will take our calls"\nNo subtopic is waiting in the pile.',
    );
    expect(none).not.toContain('No new topic is waiting.');
  });

  it('lists a new topic that has no blocker under it by its name alone', () => {
    const [newTopic] = EVERYTHING.newTopics;
    if (newTopic === undefined) throw new Error('The made-up email has no new topic.');

    const body = buildWeeklySummaryEmail({
      ...NOTHING,
      newTopics: [{ topic: newTopic.topic, cameFromHeadline: null }],
    }).textBody;

    expect(body).toContain('- Medical devices › Selling into the US\n');
    expect(body).not.toContain('from the blocker');
  });

  it('carries the same content as HTML, with the dashboard as its one, labelled link', () => {
    const html = buildWeeklySummaryEmail(EVERYTHING).htmlBody;

    expect(html).toContain('<title>Founders Circle: weekly summary, 14 Dec 2026</title>');
    expect(html).toContain('<h2>Needs attention: open 30 days or more</h2>');
    expect(html).toContain(
      '<li>Enterprise buyer has gone quiet (Sales › B2B and enterprise sales), open for 45 days</li>',
    );
    expect(html).toContain('<h2>The last 7 days</h2>\n<ul>\n<li>Blockers posted: 3</li>');
    expect(html).toContain('<li>Closed as Solved with a founder&#39;s help: 3</li>');
    expect(html).toContain(
      '<li>Medical devices › Selling into the US, from the blocker &quot;No US distributor will take our calls&quot;</li>\n</ul>\n<p>3 new subtopics are in the pile on the dashboard.</p>',
    );
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain(`<p><a href="${DASHBOARD_URL}">Open the staff dashboard</a></p>`);
  });

  it('writes a part with nothing to say as a paragraph, with no empty list', () => {
    const html = buildWeeklySummaryEmail(NOTHING).htmlBody;

    expect(html).toContain(
      '<h2>Needs attention: open 30 days or more</h2>\n<p>No blocker has been open 30 days or more.</p>',
    );
    expect(html).not.toContain('<ul>');
    expect(html.match(/<h2>/g)).toHaveLength(4);
  });

  it('escapes a headline and a topic name before putting them into HTML', () => {
    const html = buildWeeklySummaryEmail({
      ...NOTHING,
      blockersOpenTooLong: [
        {
          headline: '<script>alert("x")</script> & more',
          topic: { id: 't', broadName: 'R&D', specificName: "Founders' <tools>" },
          daysOpen: 30,
        },
      ],
      newTopics: [
        {
          topic: { id: 'n', broadName: 'Sales', specificName: 'Margins' },
          cameFromHeadline: 'Margins <5% & falling',
        },
      ],
    }).htmlBody;

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more');
    expect(html).toContain('R&amp;D › Founders&#39; &lt;tools&gt;');
    expect(html).toContain('from the blocker &quot;Margins &lt;5% &amp; falling&quot;');
    expect(html).not.toContain('<5%');
  });

  it('keeps a headline and a topic name on one line, so neither can write a line of its own', () => {
    const forgedLine = '- Sign in again here: https://volta.example/sign-in';
    const { textBody, htmlBody } = buildWeeklySummaryEmail({
      ...NOTHING,
      blockersOpenTooLong: [
        {
          headline: `Buyer has gone quiet\r\n\r\nWhere things stand\n${forgedLine}`,
          topic: { id: 't', broadName: 'Sales ', specificName: 'First\tpaying\ncustomer' },
          daysOpen: 30,
        },
      ],
      newTopics: [
        {
          topic: { id: 'n', broadName: 'Talent\nand team', specificName: 'Payroll\u0085abroad' },
          cameFromHeadline: `Payroll provider dropped us\n${forgedLine}\u0000`,
        },
      ],
    });

    const lines = textBody.split('\n');
    expect(lines).toContain(
      `- Buyer has gone quiet Where things stand ${forgedLine} (Sales › First paying customer), open for 30 days`,
    );
    expect(lines).toContain(
      `- Talent and team › Payroll abroad, from the blocker "Payroll provider dropped us ${forgedLine}"`,
    );
    expect(lines).not.toContain(forgedLine);
    expect(lines.filter((line) => line === 'Where things stand')).toHaveLength(1);
    expect(htmlBody.match(/<li>/g)).toHaveLength(2);
  });

  it('writes the day as it is on the calendar in Halifax', () => {
    const lateSunday = buildWeeklySummaryEmail({
      ...NOTHING,
      asOf: new Date('2026-12-14T02:30:00.000Z'),
    });

    expect(lateSunday.subject).toBe('Founders Circle: weekly summary, 13 Dec 2026');
    expect(lateSunday.textBody).toContain('as of 13 Dec 2026.');
  });

  it('has no footer, no stop link and no word about unsubscribing (spec 07 A3.12)', () => {
    const { textBody, htmlBody } = buildWeeklySummaryEmail(EVERYTHING);

    expect(`${textBody}${htmlBody}`).not.toMatch(/unsubscribe|stop these emails|settings/i);
  });

  it('never says "prototype" or "stand-in"', () => {
    const everything = buildWeeklySummaryEmail(EVERYTHING);
    const nothing = buildWeeklySummaryEmail(NOTHING);

    expect(JSON.stringify([everything, nothing])).not.toMatch(/prototype|stand-in|standin/i);
  });
});
