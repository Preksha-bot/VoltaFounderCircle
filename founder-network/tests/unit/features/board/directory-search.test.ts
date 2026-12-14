/**
 * The Founder directory's search (Preksha, 30 Nov: "search by company name, founder name"; 11 Dec:
 * also by the words of what the company does, any typed word, related forms included), as the
 * pure function the list runs at every keystroke. Made-up companies and names.
 */

import { describe, expect, it } from 'vitest';

import { buildDirectorySearchIndex, filterDirectory } from '@/features/board/directory-search';
import type { DirectoryEntry } from '@/features/board/types';

function company(
  companyName: string,
  founderNames: readonly string[],
  companyDescription: string | null = null,
): DirectoryEntry {
  return {
    companyName,
    companyDescription,
    logoUrl: null,
    websiteUrl: null,
    founders: founderNames.map((fullName) => ({ fullName, photoUrl: null })),
  };
}

const INDEX = buildDirectorySearchIndex([
  company('Brinewater Acoustics', ['Mira Kowalczyk'], 'Sensors that listen to tidal turbines'),
  company('Ferrybill', ['Léila Rahimi'], 'Invoicing for small ferry operators'),
  company('Plinthly', ['Ana Lund', 'Theo Marchand']),
  company('Søndergaard Robotics', ['Bjørn Østergaard'], 'Warehouse robots that sort parcels'),
]);

/** The company names a query finds, in the order the search gives them. */
function find(query: string): string[] {
  return filterDirectory(INDEX, query).map((item) => item.entry.companyName);
}

describe('filterDirectory', () => {
  it('finds a company by any part of its name, capitals ignored', () => {
    expect(find('ferry')).toEqual(['Ferrybill']);
    expect(find('ACOUSTIC')).toEqual(['Brinewater Acoustics']);
    expect(find('bill')).toEqual(['Ferrybill']);
  });

  it('finds a company by any part of a listed founder’s name, the second founder included', () => {
    expect(find('kowal')).toEqual(['Brinewater Acoustics']);
    expect(find('marchand')).toEqual(['Plinthly']);
    expect(find('theo m')).toEqual(['Plinthly']);
  });

  it('finds a company by a word of what it does (11 Dec)', () => {
    expect(find('turbines')).toEqual(['Brinewater Acoustics']);
    expect(find('warehouse')).toEqual(['Søndergaard Robotics']);
  });

  it('finds a company by a related form of a word in its description', () => {
    expect(find('invoices')).toEqual(['Ferrybill']);
    expect(find('sorting')).toEqual(['Søndergaard Robotics']);
    expect(find('sensor')).toEqual(['Brinewater Acoustics']);
  });

  it('brings up every company that holds any one of the typed words', () => {
    expect(find('robots sensors')).toEqual(['Brinewater Acoustics', 'Søndergaard Robotics']);
    expect(find('lund quayside')).toEqual(['Plinthly']);
  });

  it('puts the companies that hold more of the typed words first', () => {
    expect(find('sensors warehouse robots')).toEqual([
      'Søndergaard Robotics',
      'Brinewater Acoustics',
    ]);
  });

  it('leaves joining words out, so they do not bring up every company', () => {
    expect(find('robots for the warehouse')).toEqual(['Søndergaard Robotics']);
  });

  it('ignores accents both ways: typed without them, and typed with them', () => {
    expect(find('leila')).toEqual(['Ferrybill']);
    expect(find('LÉILA rahimi')).toEqual(['Ferrybill']);
    expect(find('kówalczyk')).toEqual(['Brinewater Acoustics']);
  });

  it('reads letters that carry no separate accent as their plain letter', () => {
    expect(find('sondergaard')).toEqual(['Søndergaard Robotics']);
    expect(find('bjorn ostergaard')).toEqual(['Søndergaard Robotics']);
  });

  it('ignores extra spaces around and inside what was typed', () => {
    expect(find('  ana    lund ')).toEqual(['Plinthly']);
  });

  it('matches every company, in the list’s order, when nothing but spaces is typed', () => {
    const everyCompany = ['Brinewater Acoustics', 'Ferrybill', 'Plinthly', 'Søndergaard Robotics'];

    expect(find('')).toEqual(everyCompany);
    expect(find('   ')).toEqual(everyCompany);
  });

  it('finds nothing for words that are not there', () => {
    expect(find('quayside')).toEqual([]);
  });

  it('does not search a description the company does not show', () => {
    const hidden = buildDirectorySearchIndex([company('Plinthly', ['Ana Lund'], null)]);

    expect(filterDirectory(hidden, 'plinths')).toEqual([]);
  });

  it('keeps each company’s place in the full list, for a stable key while filtered', () => {
    expect(filterDirectory(INDEX, 'plinth').map((item) => item.position)).toEqual([2]);
  });
});
