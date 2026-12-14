/**
 * How the directory's rows become one entry per company, and which details are dropped as not
 * safe to show (F6; Preksha, 30 Nov: the company card). Made-up companies and names.
 */

import { describe, expect, it } from 'vitest';

import {
  groupDirectoryListings,
  toShownPictureUrl,
  toShownWebsiteUrl,
  type DirectoryListing,
} from '@/features/board/directory-entries';

const FERRYBILL = {
  companyId: '11111111-0000-4000-8000-000000000001',
  companyName: 'Ferrybill',
  companyDescription: 'Invoices for ferry operators',
  logoUrl: '/directory/logos/ferrybill.svg',
  websiteUrl: 'https://ferrybill.example',
} as const;

const PLINTHLY = {
  companyId: '11111111-0000-4000-8000-000000000002',
  companyName: 'Plinthly',
  companyDescription: null,
  logoUrl: null,
  websiteUrl: null,
} as const;

function listing(
  company: Omit<DirectoryListing, 'fullName' | 'photoUrl'>,
  fullName: string,
  photoUrl: string | null = null,
): DirectoryListing {
  return { ...company, fullName, photoUrl };
}

describe('groupDirectoryListings', () => {
  it('makes one entry per company, with its founders in the order they came, and no id', () => {
    const entries = groupDirectoryListings([
      listing(FERRYBILL, 'Leila Rahimi', '/directory/photos/leila-rahimi.svg'),
      listing(PLINTHLY, 'Ana Lund'),
      listing(PLINTHLY, 'Theo Marchand'),
    ]);

    expect(entries).toEqual([
      {
        companyName: 'Ferrybill',
        companyDescription: 'Invoices for ferry operators',
        logoUrl: '/directory/logos/ferrybill.svg',
        websiteUrl: 'https://ferrybill.example',
        founders: [{ fullName: 'Leila Rahimi', photoUrl: '/directory/photos/leila-rahimi.svg' }],
      },
      {
        companyName: 'Plinthly',
        companyDescription: null,
        logoUrl: null,
        websiteUrl: null,
        founders: [
          { fullName: 'Ana Lund', photoUrl: null },
          { fullName: 'Theo Marchand', photoUrl: null },
        ],
      },
    ]);
  });

  it('keeps two companies of the same name apart', () => {
    const twin = { ...PLINTHLY, companyId: '11111111-0000-4000-8000-000000000003' };

    const entries = groupDirectoryListings([
      listing(PLINTHLY, 'Ana Lund'),
      listing(twin, 'Mei Tanaka'),
    ]);

    expect(entries.map((entry) => entry.founders.length)).toEqual([1, 1]);
  });

  it('gives no description for one with nothing in it', () => {
    const [entry] = groupDirectoryListings([
      listing({ ...FERRYBILL, companyDescription: '   ' }, 'Leila Rahimi'),
    ]);

    expect(entry?.companyDescription).toBeNull();
  });

  it('drops a logo, website or photo address that cannot be shown safely', () => {
    const [entry] = groupDirectoryListings([
      listing(
        { ...FERRYBILL, logoUrl: 'javascript:alert(1)', websiteUrl: 'http://ferrybill.example' },
        'Leila Rahimi',
        '//elsewhere.example/leila.svg',
      ),
    ]);

    expect(entry?.logoUrl).toBeNull();
    expect(entry?.websiteUrl).toBeNull();
    expect(entry?.founders).toEqual([{ fullName: 'Leila Rahimi', photoUrl: null }]);
  });

  it('gives nothing for no rows', () => {
    expect(groupDirectoryListings([])).toEqual([]);
  });
});

describe('toShownPictureUrl', () => {
  it('shows a picture from a path on our own site or an https address', () => {
    expect(toShownPictureUrl('/directory/photos/ana-lund.svg')).toBe(
      '/directory/photos/ana-lund.svg',
    );
    expect(toShownPictureUrl('https://pictures.example/ana.png')).toBe(
      'https://pictures.example/ana.png',
    );
  });

  it.each([
    'http://pictures.example/ana.png',
    '//pictures.example/ana.png',
    'javascript:alert(1)',
    'data:image/svg+xml,<svg/>',
    'directory/ana.svg',
    `/${'a'.repeat(500)}`,
  ])('treats %s as not given', (address) => {
    expect(toShownPictureUrl(address)).toBeNull();
  });
});

describe('toShownWebsiteUrl', () => {
  it('shows an https website, and nothing else', () => {
    expect(toShownWebsiteUrl('https://ferrybill.example')).toBe('https://ferrybill.example');
    expect(toShownWebsiteUrl('http://ferrybill.example')).toBeNull();
    expect(toShownWebsiteUrl('/about')).toBeNull();
    expect(toShownWebsiteUrl(null)).toBeNull();
  });
});
