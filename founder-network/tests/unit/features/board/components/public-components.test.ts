/**
 * What the board's two PUBLIC components show, rendered on the server from plain data: the
 * been-there list the settings feature places (spec 03 R4; ASSUMPTIONS E5, F3) and the inside of
 * the "Founders Circle" menu row the shell places (C4; ASSUMPTIONS F2; CONTRACTS section 4).
 *
 * Other owners render these two, and their own tests replace this feature with a marker, so
 * this is the one place the two are rendered for real. The Server Actions are replaced: nothing
 * is saved here.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { BeenThereTopic } from '@/features/board/types';

import { MyBeenThereList } from '@/features/board/components/MyBeenThereList';
import { NetworkMenuItem } from '@/features/board/components/NetworkMenuItem';

vi.mock('@/features/board/actions', () => ({
  removeBeenThereAction: vi.fn(),
  tapBeenThereAction: vi.fn(),
}));

const HIRING: BeenThereTopic = {
  topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
  sources: ['solved', 'replied', 'tapped'],
  since: new Date('2026-03-03T15:00:00.000Z'),
};

const GRANTS: BeenThereTopic = {
  topic: {
    id: 'grants',
    broadName: 'Funding and fundraising',
    specificName: 'Grants and non-dilutive funding',
  },
  sources: ['tapped'],
  since: new Date('2026-11-18T15:00:00.000Z'),
};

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

function renderList(topics: readonly BeenThereTopic[]): string {
  return render(createElement(MyBeenThereList, { topics }));
}

function renderMenuItem(beenThereCount: number): string {
  // The shell wraps the item in its own link; a `span` stands in for it here.
  return render(
    createElement(
      'span',
      null,
      createElement(NetworkMenuItem, { item: { href: '/network', beenThereCount } }),
    ),
  );
}

describe('MyBeenThereList', () => {
  it('shows one row per topic, written "Broad › Specific", in the order given', () => {
    const markup = renderList([HIRING, GRANTS]);
    const words = wordsOf(markup);

    expect(countOf(markup, '<li')).toBe(2);
    expect(words).toContain('Talent and team › Hiring');
    expect(words).toContain('Funding and fundraising › Grants and non-dilutive funding');
    expect(words.indexOf('Hiring')).toBeLessThan(words.indexOf('Grants and non-dilutive funding'));
  });

  it('says how the founder came to each topic, strongest first, and since when', () => {
    const words = wordsOf(renderList([HIRING, GRANTS]));

    expect(words).toContain(
      'You solved a blocker on this · You helped a founder with this · ' +
        "You tapped “I've been through this” · Since 3 Mar 2026",
    );
    expect(words).toContain("You tapped “I've been through this” · Since 18 Nov 2026");
  });

  it('gives each row one "Remove" control, a button named for its own topic', () => {
    const markup = renderList([HIRING, GRANTS]);

    expect(countOf(markup, '<button')).toBe(2);
    expect(countOf(markup, 'type="button"')).toBe(2);
    expect(markup).toContain('aria-label="Remove Hiring from your list"');
    expect(markup).toContain('aria-label="Remove Grants and non-dilutive funding from your list"');
    expect(countOf(wordsOf(markup), 'Remove')).toBe(2);
  });

  it('has no way to add a topic: the list is worked out, never filled in', () => {
    const markup = renderList([HIRING]);

    expect(markup).not.toContain('<input');
    expect(markup).not.toContain('<select');
    expect(markup).not.toContain('<form');
  });

  it('shows one plain line, and no control, while the list is empty', () => {
    const markup = renderList([]);

    expect(wordsOf(markup)).toBe(
      'Nothing here yet. A topic is added when you solve a blocker, help a founder, or tap ' +
        "“I've been through this” on a blocker.",
    );
    expect(markup).not.toContain('<button');
    expect(markup).not.toContain('<li');
  });
});

describe('NetworkMenuItem', () => {
  it('shows the label alone, with no badge, for a count of 0', () => {
    expect(renderMenuItem(0)).toBe('<span>Founders Circle</span>');
  });

  it('shows the size of the "You\'ve been there" group beside the label', () => {
    const markup = renderMenuItem(2);

    expect(markup).toContain('Founders Circle');
    expect(markup).toContain('<span aria-hidden="true">2</span>');
  });

  it('says what the number counts to a screen reader', () => {
    expect(wordsOf(renderMenuItem(2))).toContain(
      "2 founders are stuck on something you've been through",
    );
  });

  it('says it in the singular for one founder', () => {
    expect(wordsOf(renderMenuItem(1))).toContain(
      "1 founder is stuck on something you've been through",
    );
  });

  it('renders no link of its own: the host wraps it in its menu link', () => {
    expect(renderMenuItem(2)).not.toContain('<a');
    expect(renderMenuItem(2)).not.toContain('href');
  });
});
