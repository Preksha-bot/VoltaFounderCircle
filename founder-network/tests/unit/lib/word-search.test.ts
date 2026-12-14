/**
 * The word rules every search of the app shares (Preksha, 11 Dec; ASSUMPTIONS I6): what a typed
 * word finds, which typed words are left out, how the forms of a word meet, and the order of
 * what is found.
 */

import { describe, expect, it } from 'vitest';

import {
  bestMatchesFirst,
  matchCountOf,
  normaliseForSearch,
  searchTermsOf,
  searchTextOf,
  stemOf,
} from '@/lib/word-search';

/** How many of the typed words a text holds. */
function count(text: string, typed: string): number {
  return matchCountOf(searchTextOf(text), searchTermsOf(typed));
}

describe('normaliseForSearch', () => {
  it('writes text in lower case, without accents, with single spaces and none at the ends', () => {
    expect(normaliseForSearch('  Léa   MORIN ')).toBe('lea morin');
    expect(normaliseForSearch('Straße Æble Łódź')).toBe('strasse aeble lodz');
  });
});

describe('searchTermsOf', () => {
  it('splits what was typed into words, ignoring capitals, accents and punctuation', () => {
    expect(searchTermsOf('  CAFÉ,  hire! ').map((term) => term.word)).toEqual(['cafe', 'hire']);
  });

  it('gives no terms for nothing but spaces or punctuation', () => {
    expect(searchTermsOf('   ')).toEqual([]);
    expect(searchTermsOf(' ?! ')).toEqual([]);
  });

  it('leaves out joining words and single letters when anything else was typed', () => {
    expect(searchTermsOf('how do I find a first customer').map((term) => term.word)).toEqual([
      'find',
      'first',
      'customer',
    ]);
  });

  it('keeps joining words when nothing else was typed, so typing still narrows', () => {
    expect(searchTermsOf('the').map((term) => term.word)).toEqual(['the']);
  });

  it('looks for a word once, however often it was typed', () => {
    expect(searchTermsOf('grant Grant grant')).toHaveLength(1);
  });
});

describe('stemOf', () => {
  it.each([
    [['price', 'prices', 'priced', 'pricing'], 'pric'],
    [['hire', 'hires', 'hired', 'hiring'], 'hir'],
    [['plan', 'plans', 'planned', 'planning'], 'plan'],
    [['invest', 'invests', 'invested', 'investing', 'investment', 'investments'], 'invest'],
    [['company', 'companies'], 'company'],
    [['pitch', 'pitches', 'pitched', 'pitching'], 'pitch'],
  ])('gives the forms %j one stem', (forms, stem) => {
    expect(forms.map(stemOf)).toEqual(forms.map(() => stem));
  });

  it('leaves alone a word that only looks like a form of another', () => {
    expect(stemOf('business')).toBe('business');
    expect(stemOf('status')).toBe('status');
    expect(stemOf('need')).toBe('need');
    expect(stemOf('thing')).toBe('thing');
    expect(stemOf('b2b')).toBe('b2b');
    expect(stemOf('ads')).toBe('ads');
  });

  it('keeps a doer apart from a deed', () => {
    expect(stemOf('founder')).not.toBe(stemOf('found'));
    expect(stemOf('customer')).not.toBe(stemOf('custom'));
  });
});

describe('what a typed word finds', () => {
  it('finds a word it is part of, at the start or inside', () => {
    expect(count('Found the procurement lead', 'procure')).toBe(1);
    expect(count('Claimsmith AI', 'smith')).toBe(1);
  });

  it('finds another form of the same word', () => {
    expect(count('We changed our price twice', 'pricing')).toBe(1);
    expect(count('Hiring a first engineer', 'hired')).toBe(1);
    expect(count('Two enterprise customers', 'customer')).toBe(1);
  });

  it('lets a word of one or two letters only start a word', () => {
    expect(count('An AI tool for claims', 'ai')).toBe(1);
    expect(count('We paid for a recruiter', 'ai')).toBe(0);
  });

  it('never finds a word across two words of the text', () => {
    expect(count('first order', 'storder')).toBe(0);
  });

  it('counts each typed word the text holds', () => {
    expect(count('Enterprise buyer has gone quiet after a pilot', 'pilot buyer grant')).toBe(2);
  });

  it('skips a part the item does not have', () => {
    expect(matchCountOf(searchTextOf('Ferrybill', null), searchTermsOf('ferry'))).toBe(1);
    expect(matchCountOf(searchTextOf(null), searchTermsOf('ferry'))).toBe(0);
  });

  it('does not know synonyms', () => {
    expect(count('Our seed funding round', 'money')).toBe(0);
  });
});

describe('bestMatchesFirst', () => {
  const TEXTS = ['grant deadline', 'pricing page', 'grant and pricing', 'hiring'];

  function best(typed: string): string[] {
    return bestMatchesFirst(TEXTS, (text) => searchTextOf(text), searchTermsOf(typed));
  }

  it('gives every entry, in the order given, when nothing was typed', () => {
    expect(best('')).toEqual(TEXTS);
  });

  it('keeps the entries that hold any typed word, the fullest matches first', () => {
    expect(best('grant pricing')).toEqual(['grant and pricing', 'grant deadline', 'pricing page']);
  });

  it('keeps the order given among entries that hold equally many', () => {
    expect(best('grant')).toEqual(['grant deadline', 'grant and pricing']);
  });
});
