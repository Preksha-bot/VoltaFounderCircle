/**
 * Who posted a shared blocker, as the help feature writes it (privacy rule 2; spec 03 B2).
 */

import { describe, expect, it } from 'vitest';

import { authorLine } from '@/features/help/author-line';

describe('authorLine', () => {
  it('writes the fixed without-name wording for a blocker shared without a name', () => {
    expect(authorLine({ kind: 'unnamed' })).toBe('a founder (name not shared)');
  });

  it('writes the name and company for a blocker shared with them', () => {
    expect(authorLine({ kind: 'named', fullName: 'Mei Tanaka', companyName: 'Lumen Health' })).toBe(
      'Mei Tanaka, Lumen Health',
    );
  });
});
