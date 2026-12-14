/**
 * The search above the pilot list (F14; ASSUMPTIONS I3, I6): a founder is found by their name or
 * their company. The word rules themselves are tested in `src/lib/word-search.test.ts`. Made-up
 * founders only.
 */

import { describe, expect, it } from 'vitest';

import { filterPilotFounders, isPilotSearchNarrowed } from '@/features/staff/pilot-search';

const MEI = { personId: 'mei', fullName: 'Mei Tanaka', companyName: 'Brightwater AI' };
const SAM = { personId: 'sam', fullName: 'Sam Oduya', companyName: 'Tidewrack Labs' };
const PRIYA = { personId: 'priya', fullName: 'Priya Raman', companyName: 'Kelpline Systems' };
const LEA = { personId: 'lea', fullName: 'Léa Morin', companyName: 'Tidewrack Labs' };

const FOUNDERS = [MEI, SAM, PRIYA, LEA];

/** The ids of the founders the search shows, in the order shown. */
function shown(typed: string): string[] {
  return filterPilotFounders(FOUNDERS, typed).map((founder) => founder.personId);
}

describe('the search above the pilot list (I6)', () => {
  it('shows every founder, in the order given, with nothing typed', () => {
    expect(shown('')).toEqual(['mei', 'sam', 'priya', 'lea']);
    expect(shown('   ')).toEqual(['mei', 'sam', 'priya', 'lea']);
  });

  it('matches a founder’s name, whatever the capitals and accents', () => {
    expect(shown('TANAKA')).toEqual(['mei']);
    expect(shown('lea')).toEqual(['lea']);
  });

  it('matches part of a name', () => {
    expect(shown('pri')).toEqual(['priya']);
  });

  it('matches a company, and shows every founder of it', () => {
    expect(shown('tidewrack')).toEqual(['sam', 'lea']);
  });

  it('shows a founder who holds any one of the typed words, the fullest matches first', () => {
    expect(shown('kelpline labs morin')).toEqual(['lea', 'sam', 'priya']);
  });

  it('shows nobody when no name and no company holds a typed word', () => {
    expect(shown('zebra')).toEqual([]);
  });

  it('keeps everything else a founder carries', () => {
    const withDetail = { ...MEI, detail: 'Brightwater AI · On since 1 Nov 2026' };

    expect(filterPilotFounders([withDetail], 'mei')).toEqual([withDetail]);
  });
});

describe('isPilotSearchNarrowed (I6)', () => {
  it('is false until a word is typed', () => {
    expect(isPilotSearchNarrowed('')).toBe(false);
    expect(isPilotSearchNarrowed('  ')).toBe(false);
    expect(isPilotSearchNarrowed('-')).toBe(false);
  });

  it('is true once a word is typed', () => {
    expect(isPilotSearchNarrowed('mei')).toBe(true);
  });
});
