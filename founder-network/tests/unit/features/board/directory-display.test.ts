/**
 * The directory card's display helpers (Preksha, 30 Nov): the initials drawn where no logo or
 * photo was given, and the bare host of a website link. Made-up names.
 */

import { describe, expect, it } from 'vitest';

import { initialsOf, websiteHost } from '@/features/board/directory-display';

describe('initialsOf', () => {
  it('takes the first letter of each of the first two words, in capitals', () => {
    expect(initialsOf('Brinewater Acoustics')).toBe('BA');
    expect(initialsOf('ana lund')).toBe('AL');
    expect(initialsOf('Pebblepath Learning Co')).toBe('PL');
  });

  it('takes one letter from a one-word name', () => {
    expect(initialsOf('Ferrybill')).toBe('F');
  });

  it('keeps an accented first letter, and skips what is not a letter or a digit', () => {
    expect(initialsOf('Élodie Arsenault')).toBe('ÉA');
    expect(initialsOf('(Quayside) Robotics')).toBe('QR');
  });

  it('gives nothing for a name with no letter in it', () => {
    expect(initialsOf('  -  ')).toBe('');
  });
});

describe('websiteHost', () => {
  it('shows the host alone, without the path or "www."', () => {
    expect(websiteHost('https://ferrybill.example')).toBe('ferrybill.example');
    expect(websiteHost('https://www.ebbline.example/about?ref=1')).toBe('ebbline.example');
  });
});
