/**
 * What "Help you've given" says, rendered on the server from plain data (Preksha, 30 Nov;
 * ASSUMPTIONS G19, G2, G7; privacy rule 2).
 *
 * "Now" is 20 November 2026, 11:00 in Halifax. The rules are the service's and are tested against
 * the database in `tests/integration/help/help-given.test.ts`. These tests are about the wording,
 * the links and what an entry leaves out. Every person, company and text is made up.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { HelpGivenBlocker, HelpGivenEntry, HelpGivenView } from '@/features/help/types';

import { HelpGivenPanel } from '@/features/help/components/HelpGivenPanel';

const NOW = new Date('2026-11-20T15:00:00.000Z');
const TWO_DAYS_AGO = new Date('2026-11-18T15:00:00.000Z');
const BLOCKER_ID = '5c0f6a0e-0000-4000-8000-0000000000b1';
const HEADLINE = 'School board RFPs take months';

/** An element's markup with the quotes and apostrophes React escapes turned back into text. */
function render(element: ReactElement): string {
  return renderToStaticMarkup(element)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** The words of the markup alone, with every tag taken out. */
function wordsOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

function blocker(overrides: Partial<HelpGivenBlocker> = {}): HelpGivenBlocker {
  return {
    blockerId: BLOCKER_ID,
    headline: HEADLINE,
    topic: { id: 'b2b-enterprise', broadName: 'Sales', specificName: 'B2B and enterprise sales' },
    author: { kind: 'unnamed' },
    isOpen: true,
    ...overrides,
  };
}

function reply(
  overrides: Partial<Extract<HelpGivenEntry, { kind: 'reply' }>> = {},
): HelpGivenEntry {
  return {
    kind: 'reply',
    id: '5c0f6a0e-0000-4000-8000-0000000000r1',
    blocker: blocker(),
    sentAt: TWO_DAYS_AGO,
    text: { kind: 'available', text: 'Ask for the board’s meeting calendar.' },
    outcome: 'still_open',
    ...overrides,
  };
}

function callOffer(
  overrides: Partial<Extract<HelpGivenEntry, { kind: 'call_offer' }>> = {},
): HelpGivenEntry {
  return {
    kind: 'call_offer',
    id: '5c0f6a0e-0000-4000-8000-0000000000c1',
    blocker: blocker(),
    sentAt: NOW,
    content: {
      kind: 'available',
      booking: { bookingUrl: null, times: ['Tuesdays, 10:00–11:00 am', 'Thursdays, 2:00–3:00 pm'] },
      videoUrl: null,
      note: null,
    },
    outcome: 'still_open',
    ...overrides,
  };
}

function renderPanel(entries: readonly HelpGivenEntry[]): string {
  const view: HelpGivenView = { entries, now: NOW };
  return render(createElement(HelpGivenPanel, { view }));
}

describe('the "Help you\'ve given" page', () => {
  it('has its title, the line that says what it lists, and the way back to the network page', () => {
    const markup = renderPanel([reply()]);
    const words = wordsOf(markup);

    expect(words).toContain("Help you've given");
    expect(words).toContain(
      'The replies and call offers you sent to other founders, newest first.',
    );
    expect(words).toContain('Back to the Founders Circle');
    expect(markup).toContain('href="/network"');
  });

  it('says there is nothing yet when the founder has sent nothing', () => {
    const words = wordsOf(renderPanel([]));

    expect(words).toContain("You haven't sent a reply or a call offer yet.");
    expect(words).toContain(
      'When you reply to a blocker or offer a call from “How can I help?”, it shows here.',
    );
    expect(words).not.toContain('Your reply');
  });

  it('shows a reply with its blocker, its topic in bold, its words and when it was sent', () => {
    const markup = renderPanel([reply()]);
    const words = wordsOf(markup);

    expect(words).toContain(HEADLINE);
    expect(words).toContain('Sales › B2B and enterprise sales');
    expect(markup).toMatch(/class="[^"]*strong[^"]*">Sales<span/);
    expect(words).toContain('Your reply');
    expect(words).toContain('Ask for the board’s meeting calendar.');
    expect(words).toContain('Sent 2 days ago');
  });

  it('shows a call offer with its times, sent today', () => {
    const words = wordsOf(renderPanel([callOffer()]));

    expect(words).toContain('Your call offer');
    expect(words).toContain('How to book:');
    expect(words).toContain('Tuesdays, 10:00–11:00 am · Thursdays, 2:00–3:00 pm');
    expect(words).toContain('Sent today');
  });

  it('writes "a founder (name not shared)" for a blocker shared without a name', () => {
    const words = wordsOf(renderPanel([reply()]));

    expect(words).toContain('a founder (name not shared)');
  });

  it('writes the name and company only for a blocker shared with them', () => {
    const named = blocker({
      author: { kind: 'named', fullName: 'Grace Oduya', companyName: 'Pebblepath Learning' },
    });
    const words = wordsOf(renderPanel([reply({ blocker: named })]));

    expect(words).toContain('Grace Oduya, Pebblepath Learning');
    expect(words).not.toContain('name not shared');
  });

  it('says where each entry stands: "It helped", "Still open" or "Closed"', () => {
    const words = wordsOf(
      renderPanel([
        reply({ outcome: 'helped' }),
        callOffer({ outcome: 'still_open' }),
        reply({
          id: '5c0f6a0e-0000-4000-8000-0000000000r2',
          outcome: 'closed',
          blocker: blocker({ isOpen: false }),
        }),
      ]),
    );

    expect(words).toContain('It helped');
    expect(words).toContain('Still open');
    expect(words).toContain('Closed');
  });

  it('links to the blocker’s help page while it is open, and not once it has closed', () => {
    const open = renderPanel([reply()]);
    const closed = renderPanel([reply({ outcome: 'closed', blocker: blocker({ isOpen: false }) })]);

    expect(open).toContain(`href="/network/board/${BLOCKER_ID}"`);
    expect(open).toContain(`aria-label="Open “${HEADLINE}”"`);
    expect(closed).not.toContain('/network/board/');
    expect(wordsOf(closed)).not.toMatch(/\bOpen\b/);
  });

  it('shows when the words were deleted instead of the words', () => {
    const deletedAt = new Date('2026-11-19T15:00:00.000Z');
    const words = wordsOf(
      renderPanel([
        reply({ text: { kind: 'deleted', deletedAt }, outcome: 'closed' }),
        callOffer({ content: { kind: 'deleted', deletedAt }, outcome: 'closed' }),
      ]),
    );

    expect(words.split('Deleted on 19 Nov 2026.').length - 1).toBe(2);
    expect(words).not.toContain('Ask for the board’s meeting calendar.');
    expect(words).not.toContain('How to book:');
  });

  it('never says "prototype", "sample" or "stand-in"', () => {
    const words = wordsOf(renderPanel([reply(), callOffer()])).toLowerCase();

    for (const word of ['prototype', 'sample', 'stand-in']) {
      expect(words).not.toContain(word);
    }
  });
});
