/**
 * The flag email's three strings, written from made-up facts (F14; spec 07 A3.12; ASSUMPTIONS
 * I2; Laura 20 Nov, L5: each new topic with the headline of the blocker it came from; Laura's
 * main list, 30 Nov: new topics wait for staff, and the subtopic pile is counted in one line).
 */

import { describe, expect, it } from 'vitest';

import { buildFlagEmail, countFlags, type FlagEmailContent } from '@/features/staff/flag-email';

const DASHBOARD_URL = 'http://localhost:4330/staff/dashboard';

const EVERYTHING: FlagEmailContent = {
  blockers: [
    {
      headline: 'Enterprise buyer has gone quiet',
      topic: { id: 'b2b-enterprise', broadName: 'Sales', specificName: 'B2B and enterprise sales' },
      daysOpen: 31,
    },
    {
      headline: 'First hire fell through',
      topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
      daysOpen: 1,
    },
  ],
  newTopics: [
    {
      topic: {
        id: 'hr-payroll',
        broadName: 'Talent and team',
        specificName: 'HR, payroll and benefits',
      },
      cameFromHeadline: 'Payroll provider dropped us',
    },
  ],
  subtopicsInPile: 3,
  missedDigest: { week: '2026-W47', dueAt: new Date('2026-11-17T13:00:00.000Z') },
  dashboardUrl: DASHBOARD_URL,
};

const NOTHING: FlagEmailContent = {
  blockers: [],
  newTopics: [],
  subtopicsInPile: 0,
  missedDigest: null,
  dashboardUrl: DASHBOARD_URL,
};

describe('buildFlagEmail', () => {
  it('counts every blocker, every new topic and the missed digest in its subject, and not the pile', () => {
    expect(countFlags(EVERYTHING)).toBe(4);
    expect(buildFlagEmail(EVERYTHING).subject).toBe('Founders Circle: 4 things to know about');
  });

  it('says "1 thing" for one', () => {
    const one = { ...NOTHING, newTopics: EVERYTHING.newTopics };

    expect(buildFlagEmail(one).subject).toBe('Founders Circle: 1 thing to know about');
  });

  it('writes the three parts in a fixed order, then the link to the dashboard', () => {
    expect(buildFlagEmail(EVERYTHING).textBody).toBe(
      [
        'This is the Founders Circle letting Volta staff know what is new. No blocker waits on you.',
        '',
        'Open for 30 days or more',
        '- Enterprise buyer has gone quiet (Sales › B2B and enterprise sales), open for 31 days',
        '- First hire fell through (Talent and team › Hiring), open for 1 day',
        '',
        'New topics waiting for you',
        '- Talent and team › HR, payroll and benefits, from the blocker "Payroll provider dropped us"',
        '',
        'Subtopic pile',
        '- 3 new subtopics are in the pile on the dashboard.',
        '',
        'The weekly email',
        '- The weekly email due on 17 Nov 2026 (week 2026-W47) has not run.',
        '',
        `See who posted each blocker, and add, rename or merge a new topic, on the dashboard: ${DASHBOARD_URL}`,
      ].join('\n'),
    );
  });

  it('leaves out a part with nothing to say', () => {
    const body = buildFlagEmail({ ...NOTHING, newTopics: EVERYTHING.newTopics }).textBody;

    expect(body).toContain('New topics waiting for you');
    expect(body).not.toContain('Open for 30 days or more');
    expect(body).not.toContain('The weekly email');
  });

  it('carries the same content as HTML, with the dashboard as its one link', () => {
    const html = buildFlagEmail(EVERYTHING).htmlBody;

    expect(html).toContain('<h2>Open for 30 days or more</h2>');
    expect(html).toContain(
      '<li>Enterprise buyer has gone quiet (Sales › B2B and enterprise sales), open for 31 days</li>',
    );
    expect(html).toContain(
      '<li>Talent and team › HR, payroll and benefits, from the blocker &quot;Payroll provider dropped us&quot;</li>',
    );
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain(`<a href="${DASHBOARD_URL}">`);
  });

  it('lists a new topic that has no blocker under it by its name alone', () => {
    const [newTopic] = EVERYTHING.newTopics;
    if (newTopic === undefined) throw new Error('The made-up email has no new topic.');

    const body = buildFlagEmail({
      ...NOTHING,
      newTopics: [{ topic: newTopic.topic, cameFromHeadline: null }],
    }).textBody;

    expect(body).toContain('- Talent and team › HR, payroll and benefits\n');
    expect(body).not.toContain('from the blocker');
  });

  it('escapes the headline a new topic came from before putting it into HTML', () => {
    const [newTopic] = EVERYTHING.newTopics;
    if (newTopic === undefined) throw new Error('The made-up email has no new topic.');

    const html = buildFlagEmail({
      ...NOTHING,
      newTopics: [{ topic: newTopic.topic, cameFromHeadline: 'Margins <5% & falling' }],
    }).htmlBody;

    expect(html).toContain('from the blocker &quot;Margins &lt;5% &amp; falling&quot;');
    expect(html).not.toContain('<5%');
  });

  it('escapes a headline and a topic name before putting them into HTML', () => {
    const html = buildFlagEmail({
      ...NOTHING,
      blockers: [
        {
          headline: '<script>alert("x")</script> & more',
          topic: { id: 't', broadName: 'R&D', specificName: "Founders' <tools>" },
          daysOpen: 30,
        },
      ],
    }).htmlBody;

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more');
    expect(html).toContain('R&amp;D › Founders&#39; &lt;tools&gt;');
  });

  it('keeps a headline and a topic name on one line, so neither can write a line of its own', () => {
    const forgedLine = '- Sign in again here: https://volta.example/sign-in';
    const { textBody, htmlBody } = buildFlagEmail({
      ...NOTHING,
      blockers: [
        {
          headline: `Buyer has gone quiet\r\n\r\nThe weekly email\n${forgedLine}`,
          topic: { id: 't', broadName: 'Sales ', specificName: 'First\tpaying\ncustomer' },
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

    expect(textBody.split('\n')).toEqual([
      'This is the Founders Circle letting Volta staff know what is new. No blocker waits on you.',
      '',
      'Open for 30 days or more',
      `- Buyer has gone quiet The weekly email ${forgedLine} (Sales › First paying customer), open for 30 days`,
      '',
      'New topics waiting for you',
      `- Talent and team › Payroll abroad, from the blocker "Payroll provider dropped us ${forgedLine}"`,
      '',
      `See who posted each blocker, and add, rename or merge a new topic, on the dashboard: ${DASHBOARD_URL}`,
    ]);
    expect(htmlBody.match(/<li>/g)).toHaveLength(2);
    expect(htmlBody).toContain(
      `<li>Buyer has gone quiet The weekly email ${forgedLine} (Sales › First paying customer), open for 30 days</li>`,
    );
  });

  it('counts the subtopic pile in one line and never lists a subtopic (30 Nov)', () => {
    const body = buildFlagEmail(EVERYTHING).textBody;

    expect(body.match(/subtopic/gi)).toHaveLength(2);
    expect(body).toContain('Subtopic pile\n- 3 new subtopics are in the pile on the dashboard.');
  });

  it('says "1 new subtopic is" for a pile of one', () => {
    const body = buildFlagEmail({ ...EVERYTHING, subtopicsInPile: 1 }).textBody;

    expect(body).toContain('- 1 new subtopic is in the pile on the dashboard.');
  });

  it('leaves the pile out when it is empty', () => {
    const body = buildFlagEmail({ ...EVERYTHING, subtopicsInPile: 0 }).textBody;

    expect(body).not.toContain('Subtopic pile');
    expect(body).not.toContain('in the pile');
  });

  it('carries the pile line in the HTML body too', () => {
    expect(buildFlagEmail(EVERYTHING).htmlBody).toContain(
      '<h2>Subtopic pile</h2>\n<ul>\n<li>3 new subtopics are in the pile on the dashboard.</li>',
    );
  });

  it('names a typed topic that is its own subtopic once, ignoring capitals and spacing (30 Nov)', () => {
    const body = buildFlagEmail({
      ...NOTHING,
      newTopics: [
        {
          topic: {
            id: 'hospital-procurement',
            broadName: 'Hospital procurement',
            specificName: ' hospital  PROCUREMENT',
          },
          cameFromHeadline: 'Tender closed before we heard of it',
        },
      ],
    }).textBody;

    expect(body).toContain(
      '- Hospital procurement, from the blocker "Tender closed before we heard of it"',
    );
    expect(body).not.toContain('›');
  });

  it('has no footer, no stop link and no word about unsubscribing (spec 07 A3.12)', () => {
    const { textBody, htmlBody } = buildFlagEmail(EVERYTHING);

    expect(`${textBody}${htmlBody}`).not.toMatch(/unsubscribe|stop these emails|settings/i);
  });
});
