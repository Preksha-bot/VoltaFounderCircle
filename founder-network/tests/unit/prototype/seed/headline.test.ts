/**
 * PROTOTYPE ONLY. Tests for the seeded blocker's headline (`src/prototype/seed/headline.ts`).
 */

import { describe, expect, it } from 'vitest';

import { MAX_HEADLINE_LENGTH } from '@/lib/limits';

import { headlineFrom } from '@/prototype/seed/headline';

describe('headlineFrom', () => {
  it('takes the first sentence and drops its closing full stop', () => {
    expect(headlineFrom('Hiring our first salesperson. I do not know who to look for.')).toBe(
      'Hiring our first salesperson',
    );
  });

  it('keeps a question mark, because the question is the headline', () => {
    expect(headlineFrom('When should we add a paid tier? Worried about losing free users.')).toBe(
      'When should we add a paid tier?',
    );
  });

  it('does not stop at a full stop inside a number or an address', () => {
    expect(headlineFrom('Reviews are up to 4.6 this month. Now what?')).toBe(
      'Reviews are up to 4.6 this month',
    );
  });

  it('uses the whole text when it has no end mark', () => {
    expect(headlineFrom('  everything is   slow ')).toBe('everything is slow');
  });

  it('shortens a long first sentence at a word boundary, within the limit of 120', () => {
    const longSentence = `${'word '.repeat(40)}end.`;

    const headline = headlineFrom(longSentence);

    expect(headline.length).toBeLessThanOrEqual(MAX_HEADLINE_LENGTH);
    expect(headline.endsWith('word…')).toBe(true);
  });

  it('cuts a single very long word where the room ends', () => {
    const headline = headlineFrom('x'.repeat(300));

    expect(headline).toHaveLength(MAX_HEADLINE_LENGTH);
    expect(headline.endsWith('…')).toBe(true);
  });
});
