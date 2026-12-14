/**
 * What the Founder directory shows, rendered on the server from made-up data (F6; spec 01 P-10;
 * Preksha, 30 Nov: the company card and the search).
 *
 * Which companies and founders a person is given, and which details, is tested against the
 * database in `tests/integration/board/directory-profiles.test.ts`. Here: the list as it first
 * appears, a full card and a partly filled one, and the button that opens a card. Typing in the
 * search box is tested on its pure function (`src/features/board/directory-search.test.ts`): these tests render
 * markup and press nothing.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { DirectoryEntry } from '@/features/board/types';

import { DirectoryCompanyItem } from '@/features/board/components/DirectoryCompanyItem';
import { FounderDirectoryPanel } from '@/features/board/components/FounderDirectoryPanel';

/** A company that gave everything: logo, website, description, a photo of each listed founder. */
const FULL: DirectoryEntry = {
  companyName: 'Tidewrack Labs',
  companyDescription: 'Sensors for tidal turbines',
  logoUrl: '/directory/logos/tidewrack-labs.svg',
  websiteUrl: 'https://www.tidewrack.example/about',
  founders: [
    { fullName: 'Noor Haddad', photoUrl: '/directory/photos/noor-haddad.svg' },
    { fullName: 'Sam Oduya', photoUrl: 'https://pictures.example/sam-oduya.svg' },
  ],
};

/** A company that gave nothing but its name; one of its two founders gave a photo. */
const PARTIAL: DirectoryEntry = {
  companyName: 'Kelpline Systems',
  companyDescription: null,
  logoUrl: null,
  websiteUrl: null,
  founders: [
    { fullName: 'Priya Raman', photoUrl: '/directory/photos/priya-raman.svg' },
    { fullName: 'Lucas Brandt', photoUrl: null },
  ],
};

/** A company with one listed founder and no photo. */
const SINGLE: DirectoryEntry = {
  companyName: 'Lumen Health',
  companyDescription: null,
  logoUrl: '/directory/logos/lumen-health.svg',
  websiteUrl: null,
  founders: [{ fullName: 'Mei Tanaka', photoUrl: null }],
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

/** Every tag of the markup that starts with `opening`. */
function tagsOf(markup: string, opening: string): string[] {
  return markup.match(new RegExp(`<${opening}[^>]*>`, 'g')) ?? [];
}

/** One company rendered as the list renders it, open or closed. */
function renderItem(entry: DirectoryEntry, isOpen: boolean): string {
  return render(
    createElement(
      'ul',
      null,
      createElement(DirectoryCompanyItem, { entry, isOpen, onToggle: () => undefined }),
    ),
  );
}

/** The open card's markup: everything after the button's heading. */
function cardOf(markup: string): string {
  return markup.slice(markup.indexOf('</h2>'));
}

describe('FounderDirectoryPanel', () => {
  it('lists each company once, with its logo or initials, its name and its listed founders, in the order given', () => {
    const markup = render(createElement(FounderDirectoryPanel, { entries: [FULL, PARTIAL] }));
    const rows = markup.match(/<li[^>]*>.*?<\/li>/gs) ?? [];

    expect(rows).toHaveLength(2);
    expect(wordsOf(rows[0] ?? '')).toBe('Tidewrack LabsNoor Haddad, Sam Oduya');
    // No logo: the initials are drawn in its place, hidden from a screen reader.
    expect(rows[1]).toContain('aria-hidden="true">KS</span>');
    expect(wordsOf(rows[1] ?? '')).toBe('KSKelpline SystemsPriya Raman, Lucas Brandt');
    expect(tagsOf(rows[0] ?? '', 'img')).toEqual([
      expect.stringContaining('src="/directory/logos/tidewrack-labs.svg"'),
    ]);
  });

  it('opens no card until a company is pressed', () => {
    const markup = render(createElement(FounderDirectoryPanel, { entries: [FULL, PARTIAL] }));

    expect(tagsOf(markup, 'button').every((tag) => tag.includes('aria-expanded="false"'))).toBe(
      true,
    );
    expect(markup).not.toContain(FULL.companyDescription ?? '');
    expect(markup).not.toContain('href="https://');
  });

  it('puts a search box above the list, and says how many companies it holds', () => {
    const markup = render(
      createElement(FounderDirectoryPanel, { entries: [FULL, PARTIAL, SINGLE] }),
    );
    const searchBox = tagsOf(markup, 'input').find((tag) => tag.includes('type="search"'));
    const inputId = /id="([^"]+)"/.exec(searchBox ?? '')?.[1];

    expect(searchBox).toBeDefined();
    expect(markup).toContain(`<label for="${inputId}"`);
    expect(markup).toContain('Search companies and founders');
    expect(markup).toMatch(/role="status"><p[^>]*>3 companies<\/p>/);
    expect(markup.indexOf('type="search"')).toBeLessThan(markup.indexOf('<li'));
  });

  it('says where a founder adds or removes themselves: our section of Settings', () => {
    const markup = render(createElement(FounderDirectoryPanel, { entries: [SINGLE] }));

    expect(markup).toContain('href="/settings#founder-network"');
    expect(markup).toMatch(/role="status"><p[^>]*>1 company<\/p>/);
  });

  it('says so when nobody is listed yet, still links to Settings, and offers no search', () => {
    const markup = render(createElement(FounderDirectoryPanel, { entries: [] }));

    expect(markup).toContain('No founder is listed yet');
    expect(markup).toContain('href="/settings#founder-network"');
    expect(markup).not.toContain('<li');
    expect(markup).not.toContain('type="search"');
  });

  it('puts no way to contact a founder on the page', () => {
    const markup = render(createElement(FounderDirectoryPanel, { entries: [FULL, PARTIAL] }));

    expect(markup).not.toContain('mailto:');
    expect(markup).not.toContain('@');
  });
});

describe('DirectoryCompanyItem', () => {
  it('is a button that says it is closed, and names no card while closed', () => {
    const markup = renderItem(FULL, false);
    const [button] = tagsOf(markup, 'button');

    expect(button).toContain('type="button"');
    expect(button).toContain('aria-expanded="false"');
    expect(button).not.toContain('aria-controls');
    expect(markup).toMatch(/<h2[^>]*><button/);
    expect(markup).not.toContain('Sensors for tidal turbines');
  });

  it('says it is open, and names the card it opened in place under it', () => {
    const markup = renderItem(FULL, true);
    const [button] = tagsOf(markup, 'button');
    const cardId = /aria-controls="([^"]+)"/.exec(button ?? '')?.[1];

    expect(button).toContain('aria-expanded="true"');
    expect(cardId).toBeDefined();
    expect(cardOf(markup)).toContain(`<div id="${cardId}"`);
    expect(markup).not.toContain('role="dialog"');
  });

  it('opens a full card: logo, name, what the company does, its website and every founder’s photo', () => {
    const card = cardOf(renderItem(FULL, true));
    const images = tagsOf(card, 'img');

    expect(images).toEqual([
      expect.stringContaining('src="/directory/logos/tidewrack-labs.svg"'),
      expect.stringContaining('src="/directory/photos/noor-haddad.svg"'),
      expect.stringContaining('src="https://pictures.example/sam-oduya.svg"'),
    ]);
    // Each picture has a name written beside it, so it is decorative.
    for (const image of images) expect(image).toContain('alt=""');
    expect(wordsOf(card)).toBe(
      'Tidewrack LabsSensors for tidal turbinestidewrack.example (opens in a new tab)' +
        'FoundersNoor HaddadSam Oduya',
    );
  });

  it('sends no referrer with a logo or a photo: its host is not told which page showed it', () => {
    const images = tagsOf(cardOf(renderItem(FULL, true)), 'img');

    expect(images).toHaveLength(3);
    for (const image of images) expect(image).toMatch(/referrerpolicy="no-referrer"/i);
  });

  it('opens the website in a new tab, shows its bare host, and passes no opener or referrer', () => {
    const card = cardOf(renderItem(FULL, true));
    const [link] = tagsOf(card, 'a');

    expect(link).toContain('href="https://www.tidewrack.example/about"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(card).toContain('>tidewrack.example<');
  });

  it('opens a partly filled card with only what was given: no empty line, label or link', () => {
    const card = cardOf(renderItem(PARTIAL, true));

    expect(wordsOf(card)).toBe('KSKelpline SystemsFoundersPriya RamanLBLucas Brandt');
    expect(card).not.toContain('<a ');
    // The company's name is the card's one paragraph: no description and no website line.
    expect(countOf(card, '<p')).toBe(1);
    // One picture: the founder who gave a photo. The other two are initials.
    expect(tagsOf(card, 'img')).toEqual([
      expect.stringContaining('src="/directory/photos/priya-raman.svg"'),
    ]);
    expect(card).toContain('aria-hidden="true">LB</span>');
    expect(wordsOf(card)).not.toMatch(/null|undefined/);
  });

  it('labels a single listed founder in the singular', () => {
    const card = cardOf(renderItem(SINGLE, true));

    expect(wordsOf(card)).toContain('FounderMTMei Tanaka');
    expect(wordsOf(card)).not.toContain('Founders');
  });
});
