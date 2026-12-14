/**
 * Tests for the Founder directory switch as plain data (ASSUMPTIONS F6; spec 01 P-10; Laura 20
 * Nov, L4): the three saved states against Volta's consent list, and what a tap saves.
 */

import { describe, expect, it } from 'vitest';

import {
  DIRECTORY_CHOICES,
  directoryChoiceForTap,
  directoryListing,
  isDirectoryChoice,
  isListedByConsentListAlone,
} from '@/features/settings/directory-listing';

describe('the directory switch against the consent list (F6)', () => {
  it('lets the consent list decide while the founder has made no choice', () => {
    expect(directoryListing('none', true)).toEqual({
      choice: 'none',
      isOnConsentList: true,
      isListed: true,
    });
    expect(directoryListing('none', false)).toEqual({
      choice: 'none',
      isOnConsentList: false,
      isListed: false,
    });
  });

  it('lists a founder who switched themselves on, whatever the consent list says', () => {
    expect(directoryListing('listed', false).isListed).toBe(true);
    expect(directoryListing('listed', true).isListed).toBe(true);
  });

  it('never lists a founder who switched themselves off, whatever the consent list says', () => {
    expect(directoryListing('hidden', true).isListed).toBe(false);
    expect(directoryListing('hidden', false).isListed).toBe(false);
  });

  it('keeps the consent answer as it is, also when it does not decide', () => {
    expect(directoryListing('hidden', true).isOnConsentList).toBe(true);
    expect(directoryListing('listed', false).isOnConsentList).toBe(false);
  });
});

describe('a tap on the directory switch', () => {
  it('saves the choice "listed" for on and "hidden" for off, never "none"', () => {
    expect(directoryChoiceForTap(true)).toBe('listed');
    expect(directoryChoiceForTap(false)).toBe('hidden');
  });
});

describe('listed by the consent list alone', () => {
  it('is true only for a founder on the list who never used the switch', () => {
    expect(isListedByConsentListAlone(directoryListing('none', true))).toBe(true);
    expect(isListedByConsentListAlone(directoryListing('none', false))).toBe(false);
    expect(isListedByConsentListAlone(directoryListing('listed', true))).toBe(false);
    expect(isListedByConsentListAlone(directoryListing('hidden', true))).toBe(false);
  });
});

describe('the words the database holds', () => {
  it("knows the three words of the database's own check, and no other", () => {
    expect(DIRECTORY_CHOICES).toEqual(['none', 'listed', 'hidden']);
    for (const choice of DIRECTORY_CHOICES) expect(isDirectoryChoice(choice)).toBe(true);
    for (const other of ['', 'true', 'LISTED', 'shown']) {
      expect(isDirectoryChoice(other), other).toBe(false);
    }
  });
});
