/**
 * What the two emails to Volta staff share: the layout, the lines for a blocker and a new topic,
 * and the escaping (F14; spec 07 A3.12; ASSUMPTIONS I2, I7). The emails' own tests
 * (`flag-email.test.ts`, `weekly-summary-email.test.ts`) check their full wording.
 */

import { describe, expect, it } from 'vitest';

import {
  blockerLineOf,
  escapeHtml,
  layOutStaffEmail,
  newTopicLineOf,
  topicLabelOf,
  type StaffEmailLayout,
} from '@/features/staff/staff-email';

const LAYOUT: StaffEmailLayout = {
  subject: 'A made-up subject & more',
  intro: 'A made-up opening line.',
  sections: [
    { heading: 'A list', lines: ['First item', 'Second <item>'] },
    { heading: 'A list and a sentence', lines: ['Only item'], notes: ['2 more are elsewhere.'] },
    { heading: 'A sentence alone', lines: [], notes: ['Nothing to list.'] },
  ],
  dashboardLinkLabel: 'Open the dashboard',
  dashboardUrl: 'http://localhost:4330/staff/dashboard?from=a&to=b',
};

describe('layOutStaffEmail', () => {
  it('writes the opening line, each part under its heading, and the link last', () => {
    expect(layOutStaffEmail(LAYOUT).textBody).toBe(
      [
        'A made-up opening line.',
        '',
        'A list',
        '- First item',
        '- Second <item>',
        '',
        'A list and a sentence',
        '- Only item',
        '2 more are elsewhere.',
        '',
        'A sentence alone',
        'Nothing to list.',
        '',
        'Open the dashboard: http://localhost:4330/staff/dashboard?from=a&to=b',
      ].join('\n'),
    );
  });

  it('writes the same content as HTML: a list for the items, a paragraph for a sentence', () => {
    const { htmlBody } = layOutStaffEmail(LAYOUT);

    expect(htmlBody).toContain('<title>A made-up subject &amp; more</title>');
    expect(htmlBody).toContain(
      '<h2>A list</h2>\n<ul>\n<li>First item</li>\n<li>Second &lt;item&gt;</li>\n</ul>',
    );
    expect(htmlBody).toContain(
      '<h2>A list and a sentence</h2>\n<ul>\n<li>Only item</li>\n</ul>\n<p>2 more are elsewhere.</p>',
    );
    expect(htmlBody).toContain('<h2>A sentence alone</h2>\n<p>Nothing to list.</p>');
    expect(htmlBody.match(/<ul>/g)).toHaveLength(2);
  });

  it('has one link, to the dashboard, with its address escaped in the HTML', () => {
    const { htmlBody } = layOutStaffEmail(LAYOUT);

    expect(htmlBody.match(/<a /g)).toHaveLength(1);
    expect(htmlBody).toContain(
      '<p><a href="http://localhost:4330/staff/dashboard?from=a&amp;to=b">Open the dashboard</a></p>',
    );
  });

  it('hands the subject back as it was given', () => {
    expect(layOutStaffEmail(LAYOUT).subject).toBe('A made-up subject & more');
  });
});

describe('the lines the two emails share', () => {
  const topic = { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' };

  it('writes a blocker as its headline, its topic and its days open, on one line', () => {
    expect(blockerLineOf({ headline: 'First hire\nfell through', topic, daysOpen: 1 })).toBe(
      'First hire fell through (Talent and team › Hiring), open for 1 day',
    );
  });

  it('writes a new topic with the headline of the blocker it came from, or alone', () => {
    expect(newTopicLineOf({ topic, cameFromHeadline: 'Payroll\tprovider dropped us' })).toBe(
      'Talent and team › Hiring, from the blocker "Payroll provider dropped us"',
    );
    expect(newTopicLineOf({ topic, cameFromHeadline: null })).toBe('Talent and team › Hiring');
  });

  it('names a topic that is its own subtopic once', () => {
    expect(
      topicLabelOf({
        id: 't',
        broadName: 'Hospital procurement',
        specificName: ' hospital  PROCUREMENT',
      }),
    ).toBe('Hospital procurement');
  });

  it('escapes the five characters HTML reads as markup', () => {
    expect(escapeHtml(`<a href="x">Tom & Mei's</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; Mei&#39;s&lt;/a&gt;',
    );
  });
});
