/**
 * What the network page's own parts show, rendered on the server from plain data: the three
 * tabs, the "How can I help?" board and Find help (F5, F12, F13; spec 01 P-1, P-9; spec 03 R19
 * to R27, R37, R45, B2; privacy rule 2). The Founder directory's parts are tested in
 * `src/features/board/components/directory-panel.test.ts`.
 *
 * Which cards, answers and founders a person is given is tested against the database in
 * `tests/integration/board/`. Here the data is made up and the Server Actions are replaced, so
 * nothing but this feature's own components is rendered. "This helped" on its own is tested in
 * `src/features/board/components/this-helped-button.test.ts`.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { Topic } from '@/features/topics';

import type { FindHelpAnswer, HelpBoard, HelpBoardCard } from '@/features/board/types';

import { FindHelpPanel } from '@/features/board/components/FindHelpPanel';
import { HelpBoardPanel } from '@/features/board/components/HelpBoardPanel';
import { NetworkTabs } from '@/features/board/components/NetworkTabs';

vi.mock('@/features/board/actions', () => ({
  markAnswerHelpfulAction: vi.fn(),
  removeBeenThereAction: vi.fn(),
  tapBeenThereAction: vi.fn(),
}));

const NOW = new Date('2026-11-20T15:00:00.000Z');

const NAMED_CARD: HelpBoardCard = {
  blockerId: 'aaaaaaaa-0000-4000-8000-000000000001',
  headline: 'When to add a paid tier',
  wording: 'When to add a paid tier. Free users keep asking for exports.',
  wouldHelp: 'how others chose their first price',
  topic: { id: 'pricing', broadName: 'Pricing and packaging', specificName: 'Pricing' },
  author: { kind: 'named', fullName: 'Mei Tanaka', companyName: 'Lumen Health' },
  sharedOn: '2026-11-20',
};

const UNNAMED_CARD: HelpBoardCard = {
  blockerId: 'aaaaaaaa-0000-4000-8000-000000000002',
  headline: 'Enterprise buyer has gone quiet after a pilot',
  wording: 'Enterprise buyer has gone quiet after a pilot. Procurement stopped answering.',
  wouldHelp: null,
  topic: { id: 'b2b-enterprise', broadName: 'Sales', specificName: 'B2B and enterprise sales' },
  author: { kind: 'unnamed' },
  sharedOn: '2026-11-18',
};

const OLDER_CARD: HelpBoardCard = {
  blockerId: 'aaaaaaaa-0000-4000-8000-000000000003',
  headline: 'Which grant to apply for first',
  wording: 'Which grant to apply for first. Two deadlines fall in the same week.',
  wouldHelp: null,
  topic: {
    id: 'grants',
    broadName: 'Funding and fundraising',
    specificName: 'Grants and non-dilutive funding',
  },
  author: { kind: 'unnamed' },
  sharedOn: '2026-11-10',
};

function topic(id: string, broadName: string, specificName: string): Topic {
  return {
    id,
    broadName,
    specificName,
    example: null,
    isActive: true,
    isCatchAll: false,
    isListed: true,
    origin: 'starting_list',
    addedOn: '2026-11-01',
  };
}

const PRICING = topic('pricing', 'Pricing and packaging', 'Pricing');

const ANSWERS: readonly FindHelpAnswer[] = [
  {
    answerId: 'bbbbbbbb-0000-4000-8000-000000000001',
    whatHelped: 'Offered a smaller first order to get past the freeze.',
    topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
    sharedOn: '2026-11-19',
    helpful: { kind: 'can_mark', count: 3, isMarkedByMe: false },
  },
  {
    answerId: 'bbbbbbbb-0000-4000-8000-000000000002',
    whatHelped: 'Raised the price for new customers only.',
    topic: { id: 'pricing', broadName: 'Pricing and packaging', specificName: 'Pricing' },
    sharedOn: '2026-11-06',
    helpful: { kind: 'own_company', count: 1 },
  },
];

/** An element's markup with the quotes and apostrophes React escapes turned back into text. */
function render(element: ReactElement): string {
  return renderToStaticMarkup(element)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** The words of the markup alone, with every tag taken out. */
function wordsOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, '');
}

/** How many times `part` appears in `markup`. */
function countOf(markup: string, part: string): number {
  return markup.split(part).length - 1;
}

/** The one tag of the markup that starts with `opening` and contains `mark`. */
function tagWith(markup: string, opening: string, mark: string): string {
  const tags = markup.match(new RegExp(`<${opening}[^>]*>`, 'g')) ?? [];
  const tag = tags.find((candidate) => candidate.includes(mark));
  if (tag === undefined) throw new Error(`No <${opening}> with ${mark} was rendered.`);
  return tag;
}

function renderBoard(board: HelpBoard): string {
  return render(createElement(HelpBoardPanel, { board, now: NOW }));
}

function renderFindHelp(search: {
  readonly answers?: readonly FindHelpAnswer[];
  readonly topic?: Topic | null;
  readonly query?: string | null;
}): string {
  return render(
    createElement(FindHelpPanel, {
      search: { answers: search.answers ?? ANSWERS, topic: search.topic ?? null },
      query: search.query ?? null,
      now: NOW,
    }),
  );
}

describe('NetworkTabs', () => {
  it('shows the three tabs in order, each a link to its own address', () => {
    const markup = render(createElement(NetworkTabs, { currentTab: 'help', beenThereCount: 0 }));

    const help = markup.indexOf('href="/network?tab=help"');
    const find = markup.indexOf('href="/network?tab=find"');
    const directory = markup.indexOf('href="/network?tab=directory"');
    expect(help).toBeGreaterThan(-1);
    expect(find).toBeGreaterThan(help);
    expect(directory).toBeGreaterThan(find);
    expect(markup).toContain('How can I help?');
    expect(markup).toContain('Find help');
    expect(markup).toContain('Founder directory');
  });

  it('marks the open tab, and only that one', () => {
    const markup = render(createElement(NetworkTabs, { currentTab: 'find', beenThereCount: 0 }));

    expect(countOf(markup, 'aria-current="page"')).toBe(1);
    expect(tagWith(markup, 'a', 'tab=find')).toContain('aria-current="page"');
  });

  it('shows the size of the "You\'ve been there" group after "How can I help?", on any tab', () => {
    const markup = render(
      createElement(NetworkTabs, { currentTab: 'directory', beenThereCount: 2 }),
    );

    expect(markup).toMatch(/How can I help\?<span[^>]*><span aria-hidden="true">2<\/span>/);
    // The number is for the eye; a screen reader gets the sentence the menu item uses.
    expect(markup).toContain('2 founders are stuck on something you');
    expect(countOf(markup, 'aria-hidden="true"')).toBe(1);
  });

  it('shows no number for a count of 0', () => {
    const markup = render(createElement(NetworkTabs, { currentTab: 'help', beenThereCount: 0 }));

    expect(markup).not.toContain('<span');
  });
});

describe('HelpBoardPanel', () => {
  const BOARD: HelpBoard = { beenThere: [NAMED_CARD], rest: [UNNAMED_CARD, OLDER_CARD] };

  it('shows the "You\'ve been there" group first, then the rest under "Newest first"', () => {
    const markup = renderBoard(BOARD);

    const order = [
      "You've been there",
      NAMED_CARD.headline,
      'Newest first',
      UNNAMED_CARD.headline,
      OLDER_CARD.headline,
    ].map((text) => markup.indexOf(text));
    expect(order.every((position) => position > -1)).toBe(true);
    expect(order).toEqual([...order].sort((left, right) => left - right));
  });

  it('gives every card "I can help", a link to that blocker\'s help page', () => {
    const markup = renderBoard(BOARD);

    expect(countOf(markup, 'I can help')).toBe(3);
    for (const card of [NAMED_CARD, UNNAMED_CARD, OLDER_CARD]) {
      expect(markup).toContain(`href="/network/board/${card.blockerId}"`);
    }
  });

  it('gives "I\'ve been through this" to the cards outside the top group only', () => {
    expect(countOf(renderBoard(BOARD), "I've been through this")).toBe(2);
    expect(countOf(renderBoard({ beenThere: [NAMED_CARD], rest: [] }), 'been through this')).toBe(
      0,
    );
  });

  it('shows the headline of a card, not the whole wording its search reads (11 Dec)', () => {
    expect(renderBoard(BOARD)).not.toContain('Free users keep asking for exports');
  });

  it('writes name and company on a card shared with a name', () => {
    expect(renderBoard(BOARD)).toContain('>Mei Tanaka, Lumen Health</p>');
  });

  it('writes the without-name wording, and no name, on a card shared without one', () => {
    const markup = renderBoard({ beenThere: [], rest: [UNNAMED_CARD] });

    expect(markup).toContain('>a founder (name not shared)</p>');
    expect(markup).not.toContain('Mei Tanaka');
    expect(markup).not.toContain('Lumen Health');
  });

  it('gives the topic and subtopic a line of their own, bigger and bold, under the headline (30 Nov)', () => {
    const markup = renderBoard({ beenThere: [], rest: [UNNAMED_CARD] });

    expect(markup).toMatch(
      /<h3[^>]*>[^<]*<\/h3>.*?<span class="[^"]*strong[^"]*">Sales<span[^>]*> › <\/span>B2B and enterprise sales<\/span>/,
    );
  });

  it('shows the "Would help" line when the blocker has one, and nothing in its place when not', () => {
    const markup = renderBoard(BOARD);

    expect(markup).toContain('Would help: how others chose their first price');
    expect(countOf(markup, 'Would help')).toBe(1);
  });

  it('says how long ago each card was shared, counted in days', () => {
    const markup = renderBoard(BOARD);

    expect(markup).toContain('Shared today');
    expect(markup).toContain('Shared 2 days ago');
    expect(markup).toContain('Shared 1 week ago');
  });

  it('lists by date alone, with no "You\'ve been there" label, while that group is empty', () => {
    const markup = renderBoard({ beenThere: [], rest: [UNNAMED_CARD] });

    expect(markup).not.toContain("You've been there");
    expect(markup).toContain('Newest first');
  });

  it('has a search with topic and subtopic lists, and shows every card while nothing is typed or picked (30 Nov)', () => {
    const markup = renderBoard(BOARD);

    expect(tagWith(markup, 'form', 'role="search"')).not.toContain('action=');
    expect(wordsOf(markup)).toContain('Search blockers');
    expect(markup).toContain('<option value="" selected="">All topics</option>');
    expect(markup).toContain(
      '<option value="Funding and fundraising">Funding and fundraising</option>',
    );
    expect(tagWith(markup, 'select', 'disabled')).toBeDefined();
    expect(markup).not.toMatch(/<button[^>]*>Search<\/button>/);
    expect(countOf(markup, 'I can help')).toBe(3);
    expect(wordsOf(markup)).not.toContain('Showing');
  });

  it('says so when the board holds no other founder’s open blocker', () => {
    const markup = renderBoard({ beenThere: [], rest: [] });

    expect(markup).toContain('No open blockers from other founders right now');
    expect(markup).not.toContain('Newest first');
  });
});

describe('FindHelpPanel', () => {
  it('has a search box and Topic and Subtopic lists that filter as you type: no button, no page load (30 Nov)', () => {
    const markup = renderFindHelp({});

    expect(tagWith(markup, 'form', 'role="search"')).not.toContain('action=');
    expect(markup).not.toContain('type="hidden"');
    expect(markup).not.toMatch(/<button[^>]*>Search<\/button>/);
    expect(tagWith(markup, 'input', 'type="search"')).toBeDefined();
    expect(markup).toContain('<option value="" selected="">All topics</option>');
    expect(markup).toContain(
      '<option value="Pricing and packaging">Pricing and packaging</option>',
    );
    expect(markup).toContain('<option value="" selected="">All subtopics</option>');
    expect(tagWith(markup, 'select', 'disabled')).toBeDefined();
  });

  it('opens with an empty box and every topic when nothing was pre-set', () => {
    const markup = renderFindHelp({});

    expect(tagWith(markup, 'input', 'type="search"')).toContain('value=""');
    expect(countOf(markup, 'selected=""')).toBe(2);
    expect(countOf(markup, '<li')).toBe(2);
  });

  it('opens with the topic and subtopic picked, and only their answers, when a topic was pre-set', () => {
    const markup = renderFindHelp({ topic: PRICING });

    expect(markup).toContain(
      '<option value="Pricing and packaging" selected="">Pricing and packaging</option>',
    );
    expect(markup).toContain('<option value="pricing" selected="">Pricing</option>');
    expect(tagWith(markup, 'input', 'type="search"')).toContain('value=""');
    expect(countOf(markup, '<li')).toBe(1);
    expect(wordsOf(markup)).toContain('Showing 1 of 2 answers');
  });

  it('opens with the words that were searched for, and only the answers they match', () => {
    const markup = renderFindHelp({ query: 'FREEZE' });

    expect(tagWith(markup, 'input', 'type="search"')).toContain('value="FREEZE"');
    expect(countOf(markup, '<li')).toBe(1);
    expect(markup).toContain('Offered a smaller first order to get past the freeze.');
  });

  it('lists the answers in the order given, each with its line, its topic and its age', () => {
    const markup = renderFindHelp({});

    const first = markup.indexOf('Offered a smaller first order to get past the freeze.');
    const second = markup.indexOf('Raised the price for new customers only.');
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(wordsOf(markup)).toContain('Sales › First paying customer');
    expect(markup).toMatch(/class="[^"]*strong[^"]*">Sales<span/);
    expect(markup).toContain('Shared yesterday');
    expect(markup).toContain('Shared 2 weeks ago');
    expect(countOf(markup, '<li')).toBe(2);
  });

  it('says that no answer matches after a search or under a topic', () => {
    const afterWords = renderFindHelp({ answers: [], query: 'zebra' });
    const underTopic = renderFindHelp({ answers: [], topic: PRICING });

    for (const markup of [afterWords, underTopic]) {
      expect(markup).toContain('No answers match');
      expect(markup).not.toContain('No answers yet');
      expect(markup).toContain('<form');
    }
  });

  it('says that there are no answers yet when nothing was searched for', () => {
    const markup = renderFindHelp({ answers: [] });

    expect(markup).toContain('No answers yet');
    expect(markup).not.toContain('No answers match');
  });

  it('gives another company’s answer "This helped" with its count, and the own company’s answer the count alone (F7)', () => {
    const markup = renderFindHelp({});

    expect(countOf(markup, 'aria-pressed="false"')).toBe(1);
    expect(countOf(markup, 'This helped')).toBe(1);
    expect(wordsOf(markup)).toContain(', 3 founders found this helpful');
    expect(wordsOf(markup)).toContain('1 founder found this helpful');
  });
});
